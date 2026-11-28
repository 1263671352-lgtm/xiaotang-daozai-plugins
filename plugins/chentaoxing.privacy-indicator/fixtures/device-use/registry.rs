//! Windows 注册表只读访问（advapi32 直调，不引入第三方依赖）。
//!
//! 只做三件事：打开键、枚举子键、读一个整数型值。
//! 不含任何业务判断，业务判断在 `device_use.rs`。必须区分"键不存在"和"键存在但读取失败"，
//! 调用方不能把访问失败伪装成"没有程序正在使用"。

/// 注册表分支状态。`Missing` 只表示目标分支不存在，其他错误均不能降级成空结果。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RegistryError {
    Missing,
    AccessDenied,
    Failed,
}

/// 一条原始记录：子键名 + 两个时间戳。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawEntry {
    /// 子键名（打包应用是 `<PFN>_<PublisherId>`，非打包应用是编码后的路径）。
    pub key: String,
    /// `LastUsedTimeStart`，缺失时为 `None`。
    pub start: Option<u64>,
    /// `LastUsedTimeStop`，缺失时为 `None`。
    pub stop: Option<u64>,
}

#[cfg(windows)]
mod imp {
    use super::{RawEntry, RegistryError};
    use std::ffi::c_void;

    type Hkey = *mut c_void;

    const HKEY_CURRENT_USER: Hkey = 0x8000_0001usize as Hkey;
    const KEY_READ: u32 = 0x0002_0019;
    const REG_DWORD: u32 = 4;
    const REG_QWORD: u32 = 11;
    const ERROR_SUCCESS: i32 = 0;
    const ERROR_FILE_NOT_FOUND: i32 = 2;
    const ERROR_PATH_NOT_FOUND: i32 = 3;
    const ERROR_ACCESS_DENIED: i32 = 5;
    const ERROR_NO_MORE_ITEMS: i32 = 259;

    #[link(name = "advapi32")]
    extern "system" {
        fn RegOpenKeyExW(
            hkey: Hkey,
            subkey: *const u16,
            options: u32,
            access: u32,
            result: *mut Hkey,
        ) -> i32;
        fn RegEnumKeyExW(
            hkey: Hkey,
            index: u32,
            name: *mut u16,
            name_len: *mut u32,
            reserved: *mut u32,
            class: *mut u16,
            class_len: *mut u32,
            last_write: *mut i64,
        ) -> i32;
        fn RegQueryValueExW(
            hkey: Hkey,
            value_name: *const u16,
            reserved: *mut u32,
            value_type: *mut u32,
            data: *mut u8,
            data_len: *mut u32,
        ) -> i32;
        fn RegCloseKey(hkey: Hkey) -> i32;
    }

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn map_open_status(status: i32) -> RegistryError {
        match status {
            ERROR_FILE_NOT_FOUND | ERROR_PATH_NOT_FOUND => RegistryError::Missing,
            ERROR_ACCESS_DENIED => RegistryError::AccessDenied,
            _ => RegistryError::Failed,
        }
    }

    fn map_enum_status(status: i32) -> RegistryError {
        if status == ERROR_ACCESS_DENIED {
            RegistryError::AccessDenied
        } else {
            RegistryError::Failed
        }
    }

    /// 打开 `HKCU` 下的多级路径，返回已打开的键（调用方负责关闭）。
    fn open_path(path: &str) -> Result<Hkey, RegistryError> {
        let mut key = HKEY_CURRENT_USER;
        let mut owned = false;
        for part in path.split('\\').filter(|part| !part.is_empty()) {
            let name = wide(part);
            let mut next: Hkey = std::ptr::null_mut();
            let status = unsafe {
                RegOpenKeyExW(key, name.as_ptr(), 0, KEY_READ, &mut next)
            };
            if status != ERROR_SUCCESS {
                if owned {
                    unsafe { RegCloseKey(key) };
                }
                return Err(map_open_status(status));
            }
            if owned {
                unsafe { RegCloseKey(key) };
            }
            key = next;
            owned = true;
        }
        if owned {
            Ok(key)
        } else {
            Err(RegistryError::Failed)
        }
    }

    /// 枚举第 `index` 个子键名。`Ok(None)` 表示已到列表末尾。
    fn enum_subkey(key: Hkey, index: u32) -> Result<Option<String>, RegistryError> {
        let mut buffer = [0u16; 1024];
        let mut length = buffer.len() as u32;
        let status = unsafe {
            RegEnumKeyExW(
                key,
                index,
                buffer.as_mut_ptr(),
                &mut length,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if status == ERROR_NO_MORE_ITEMS {
            return Ok(None);
        }
        if status != ERROR_SUCCESS {
            return Err(map_enum_status(status));
        }
        let end = (length as usize).min(buffer.len());
        Ok(Some(String::from_utf16_lossy(&buffer[..end])))
    }

    /// 读一个整数型值；类型不符或不存在时返回 `None`。
    fn query_u64(key: Hkey, value: &str) -> Option<u64> {
        let name = wide(value);
        let mut value_type: u32 = 0;
        let mut size: u32 = 8;
        let mut data: u64 = 0;
        let status = unsafe {
            RegQueryValueExW(
                key,
                name.as_ptr(),
                std::ptr::null_mut(),
                &mut value_type,
                (&mut data as *mut u64).cast::<u8>(),
                &mut size,
            )
        };
        if status != ERROR_SUCCESS {
            return None;
        }
        match value_type {
            REG_QWORD => Some(data),
            REG_DWORD => Some(data & 0xffff_ffff),
            _ => None,
        }
    }

    /// 列出指定路径下的全部子键及其两个时间戳。
    pub fn read_subkeys(path: &str) -> Result<Vec<RawEntry>, RegistryError> {
        let mut out = Vec::new();
        let root = open_path(path)?;
        let mut index: u32 = 0;
        loop {
            let name = match enum_subkey(root, index) {
                Ok(Some(name)) => name,
                Ok(None) => break,
                Err(error) => {
                    unsafe { RegCloseKey(root) };
                    return Err(error);
                }
            };
            index += 1;
            let child_path = format!("{}\\{}", path, name);
            let child = match open_path(&child_path) {
                Ok(key) => key,
                Err(error) => {
                    unsafe { RegCloseKey(root) };
                    return Err(error);
                }
            };
            let start = query_u64(child, "LastUsedTimeStart");
            let stop = query_u64(child, "LastUsedTimeStop");
            unsafe { RegCloseKey(child) };
            out.push(RawEntry { key: name, start, stop });
        }
        unsafe { RegCloseKey(root) };
        Ok(out)
    }
}

#[cfg(not(windows))]
mod imp {
    use super::{RawEntry, RegistryError};

    /// 非 Windows 平台没有这份占用账本。返回失败，不能当成设备空闲。
    pub fn read_subkeys(_path: &str) -> Result<Vec<RawEntry>, RegistryError> {
        Err(RegistryError::Failed)
    }
}

pub use imp::read_subkeys;
