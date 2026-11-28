//! Windows 摄像头／麦克风占用读数层（独立实现）。
//!
//! 数据源：Windows 自己写的占用账本
//! `HKCU\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\{webcam|microphone}`。
//!
//! 本文件为独立编写，只依据公开的 Windows 行为说明与本机实测，
//! 未复制任何第三方（AGPL-3.0）项目的代码。
//!
//! 分层：
//!   - 本文件：纯逻辑（名称解析、在用判定、排序去重、JSON 结果）＋ 注册表读取调度，可单测；
//!   - `registry.rs`：advapi32 只读访问，不含业务判断。

use crate::registry::{self, RawEntry, RegistryError};

/// ConsentStore 在 HKCU 下的相对路径。
pub const CONSENT_STORE: &str =
    r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore";

/// 非打包应用子键名。
pub const NON_PACKAGED: &str = "NonPackaged";

/// 摄像头设备键名。
pub const DEVICE_CAMERA: &str = "webcam";

/// 麦克风设备键名。
pub const DEVICE_MICROPHONE: &str = "microphone";

/// 可读的错误代码，供插件和排障日志共同使用。
pub type ReadError = &'static str;

pub const CAMERA_READ_ERROR: ReadError = "camera_registry_unavailable";
pub const MICROPHONE_READ_ERROR: ReadError = "microphone_registry_unavailable";

/// 单个设备的读取结果。失败不能降级成空列表，否则插件会把"读不到"误报成"空闲"。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DeviceOutcome {
    Success(Vec<String>),
    Failure(ReadError),
}

impl DeviceOutcome {
    pub fn success(names: Vec<String>) -> Self {
        Self::Success(names)
    }

    pub fn failure(error: ReadError) -> Self {
        Self::Failure(error)
    }

    fn error(&self) -> Option<ReadError> {
        match self {
            Self::Success(_) => None,
            Self::Failure(error) => Some(*error),
        }
    }
}

/// 一次完整读数，形状包含成功／失败状态和实际读取时间。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeviceUseReport {
    pub camera: DeviceOutcome,
    pub microphone: DeviceOutcome,
}

/// 在用判定：`LastUsedTimeStart` 存在且大于 0，同时 `LastUsedTimeStop` 等于 0。
///
/// 取值缺失一律按"不占用"处理：宁可少报一次，也不能把读不到当成正在使用。
/// Windows 只在设备释放时写 `Stop`，`Stop` 为 0 表示这一次占用还没结束。
pub fn in_use(start: Option<u64>, stop: Option<u64>) -> bool {
    matches!(start, Some(value) if value > 0) && stop == Some(0)
}

/// 打包应用的显示名：`<PackageFamilyName>_<PublisherId>` → 取家族名中第一个 `.` 之后的半段。
///
/// `OpenAI.Codex_2p2nqsd0c76g0` → `Codex`
/// `Microsoft.WindowsCamera_8wekyb3d8bbwe` → `WindowsCamera`
/// 家族名本身不带点时整段使用（真机存在 `Claude_pzs8sxrjxfjjc` 这种写法）。
pub fn packaged_label(key: &str) -> Option<String> {
    let (family, _publisher) = key.rsplit_once('_')?;
    let tail = match family.split_once('.') {
        Some((_prefix, tail)) => tail,
        None => family,
    };
    clean_label(tail)
}

/// 非打包应用的显示名：编码路径取末段，去掉扩展名。
///
/// `C:#Program Files#Zoom#bin#Zoom.exe` → `Zoom`
/// `C:\app\Thing.exe` → `Thing`
pub fn non_packaged_label(key: &str) -> Option<String> {
    let tail = key
        .rsplit(|c| c == '#' || c == '\\' || c == '/')
        .find(|part| !part.is_empty())?;
    let stem = match tail.rsplit_once('.') {
        Some((head, ext)) if !head.is_empty() && ext.chars().all(|c| c.is_ascii_alphanumeric()) => head,
        // 只有扩展名（`.exe`）或扩展名异常 → 取不到名字
        Some(_) => "",
        None => tail,
    };
    clean_label(stem.trim_start_matches('.'))
}

/// 清理显示名：去掉首尾空白，丢弃空名与含控制字符的乱码名。
fn clean_label(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c.is_control()) {
        return None;
    }
    Some(trimmed.to_string())
}

/// 按类型取名并过滤掉无法解析的键。
fn label_for(key: &str, packaged: bool) -> Option<String> {
    if packaged {
        packaged_label(key)
    } else {
        non_packaged_label(key)
    }
}

/// 从一组原始记录里挑出正在占用的程序名，按小写排序并按小写去重。
pub fn collect_names(entries: &[RawEntry], packaged: bool) -> Vec<String> {
    let mut names: Vec<String> = entries
        .iter()
        .filter(|entry| in_use(entry.start, entry.stop))
        .filter_map(|entry| label_for(&entry.key, packaged))
        .collect();
    sort_unique_names(&mut names);
    names
}

fn sort_unique_names(names: &mut Vec<String>) {
    names.sort_by_key(|name| name.to_lowercase());
    let mut index = 1;
    while index < names.len() {
        if names[index].to_lowercase() == names[index - 1].to_lowercase() {
            names.remove(index);
        } else {
            index += 1;
        }
    }
}

/// 读取一个设备键下的全部记录。设备根键无法打开时返回失败，而非空记录。
fn read_device_entries_with<F>(device: ReadError, device_key: &str, read_branch: F) -> Result<Vec<(RawEntry, bool)>, ReadError>
where
    F: Fn(&str) -> Result<Vec<RawEntry>, RegistryError>,
{
    let device_path = format!("{}\\{}", CONSENT_STORE, device_key);
    let entries = read_branch(&device_path).map_err(|_| device)?;
    let mut out: Vec<(RawEntry, bool)> = entries
        .into_iter()
        .filter(|entry| entry.key != NON_PACKAGED)
        .map(|entry| (entry, true))
        .collect();

    // NonPackaged 分支在从未有桌面应用使用该设备时可能不存在；只有"不存在"可按空处理。
    // 分支存在但访问失败、枚举失败或竞争删除都必须返回设备错误，不能伪装成空闲。
    let loose_path = format!("{}\\{}\\{}", CONSENT_STORE, device_key, NON_PACKAGED);
    match read_branch(&loose_path) {
        Ok(loose) => out.extend(loose.into_iter().map(|entry| (entry, false))),
        Err(RegistryError::Missing) => {}
        Err(_) => return Err(device),
    }
    Ok(out)
}

fn read_device_entries(device: ReadError, device_key: &str) -> Result<Vec<(RawEntry, bool)>, ReadError> {
    read_device_entries_with(device, device_key, registry::read_subkeys)
}

/// 读取某个设备当前正在使用的程序名（已排序去重）；任一子键无法读取时返回失败。
pub fn apps_using(device: ReadError, device_key: &str) -> Result<Vec<String>, ReadError> {
    let entries = read_device_entries(device, device_key)?;
    // 打包与非打包分开解析再合并，避免同名程序被当成两条。
    let mut packed: Vec<RawEntry> = Vec::new();
    let mut loose: Vec<RawEntry> = Vec::new();
    for (entry, packaged) in entries {
        if packaged {
            packed.push(entry);
        } else {
            loose.push(entry);
        }
    }
    let mut names = collect_names(&packed, true);
    names.extend(collect_names(&loose, false));
    sort_unique_names(&mut names);
    Ok(names)
}

/// 读取全部设备的占用情况。两个设备分别记录结果，一个失败不会伪装成另一个已确认空闲。
pub fn read_all() -> DeviceUseReport {
    let camera = apps_using(CAMERA_READ_ERROR, DEVICE_CAMERA)
        .map_or_else(DeviceOutcome::failure, DeviceOutcome::success);
    let microphone = apps_using(MICROPHONE_READ_ERROR, DEVICE_MICROPHONE)
        .map_or_else(DeviceOutcome::failure, DeviceOutcome::success);
    DeviceUseReport { camera, microphone }
}

/// 原始记录明细，用于核对与排障。
pub fn read_raw(device: ReadError, device_key: &str) -> Result<Vec<(String, bool, Option<u64>, Option<u64>)>, ReadError> {
    Ok(read_device_entries(device, device_key)?
        .into_iter()
        .map(|(entry, packaged)| (entry.key, packaged, entry.start, entry.stop))
        .collect())
}

fn json_string(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for ch in text.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn users_json(names: &[String]) -> String {
    let items: Vec<String> = names
        .iter()
        .map(|name| format!("{{\"name\":{}}}", json_string(name)))
        .collect();
    format!("[{}]", items.join(","))
}

/// 把完整读数序列化为插件约定 JSON。只有两个设备均成功读取才写 `status:"ok"`。
pub fn report_json(report: &DeviceUseReport, updated_at: u64) -> String {
    let camera = match &report.camera {
        DeviceOutcome::Success(names) => users_json(names),
        DeviceOutcome::Failure(_) => "null".to_string(),
    };
    let microphone = match &report.microphone {
        DeviceOutcome::Success(names) => users_json(names),
        DeviceOutcome::Failure(_) => "null".to_string(),
    };
    let errors: Vec<String> = [report.camera.error(), report.microphone.error()]
        .into_iter()
        .flatten()
        .map(json_string)
        .collect();
    let status = if errors.is_empty() { "ok" } else { "error" };
    format!(
        "{{\"status\":\"{status}\",\"camera\":{camera},\"microphone\":{microphone},\"errors\":[{errors}],\"updated_at\":{updated_at}}}\n",
        errors = errors.join(",")
    )
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;

    fn entry(key: &str, start: Option<u64>, stop: Option<u64>) -> RawEntry {
        RawEntry {
            key: key.to_string(),
            start,
            stop,
        }
    }

    #[test]
    fn 打包应用名取家族名后半段() {
        assert_eq!(
            packaged_label("OpenAI.Codex_2p2nqsd0c76g0").as_deref(),
            Some("Codex")
        );
        assert_eq!(
            packaged_label("Microsoft.WindowsCamera_8wekyb3d8bbwe").as_deref(),
            Some("WindowsCamera")
        );
        assert_eq!(packaged_label("NoUnderscore").as_deref(), None);
        assert_eq!(packaged_label("NoDot_abc").as_deref(), Some("NoDot"));
        assert_eq!(
            packaged_label("Claude_pzs8sxrjxfjjc").as_deref(),
            Some("Claude")
        );
        assert_eq!(
            packaged_label("windows.immersivecontrolpanel_cw5n1h2txyewy").as_deref(),
            Some("immersivecontrolpanel")
        );
    }

    #[test]
    fn 非打包路径取末段并去扩展名() {
        assert_eq!(
            non_packaged_label("C:#Program Files#Zoom#bin#Zoom.exe").as_deref(),
            Some("Zoom")
        );
        assert_eq!(non_packaged_label("C:\\app\\Thing.exe").as_deref(), Some("Thing"));
        assert_eq!(non_packaged_label("D:/tools/App.exe").as_deref(), Some("App"));
        assert_eq!(non_packaged_label("plain").as_deref(), Some("plain"));
    }

    #[test]
    fn 在用判定要求开始时间有效且结束时间为零() {
        assert!(in_use(Some(1), Some(0)));
        assert!(!in_use(Some(1), Some(2)));
        assert!(!in_use(Some(0), Some(0)));
        assert!(!in_use(None, Some(0)));
        assert!(!in_use(Some(1), None));
        assert!(!in_use(None, None));
    }

    #[test]
    fn 同名程序只保留一条并按小写排序() {
        let entries = vec![
            entry("Zoom.exe", Some(1), Some(0)),
            entry("zoom.exe", Some(1), Some(0)),
            entry("Alpha.exe", Some(1), Some(0)),
            entry("Beta.exe", Some(1), Some(2)),
        ];
        let names = collect_names(&entries, false);
        assert_eq!(names, vec!["Alpha".to_string(), "Zoom".to_string()]);
    }

    #[test]
    fn 空目录得到空列表() {
        assert!(collect_names(&[], true).is_empty());
        assert!(collect_names(&[], false).is_empty());
    }

    #[test]
    fn 空名与乱码名被过滤() {
        let entries = vec![
            entry("C:#x#.exe", Some(1), Some(0)),
            entry("C:#a#bad\x00name.exe", Some(1), Some(0)),
        ];
        assert!(collect_names(&entries, false).is_empty());
    }

    #[test]
    fn 打包与非打包同名时合并去重() {
        let packed = vec![entry("OpenAI.Codex_2p2nqsd0c76g0", Some(1), Some(0))];
        let loose = vec![entry("C:#Codex.exe", Some(1), Some(0))];
        assert_eq!(collect_names(&packed, true), vec!["Codex".to_string()]);
        assert_eq!(collect_names(&loose, false), vec!["Codex".to_string()]);
    }

    #[test]
    fn 两个设备读取成功时报告状态为ok() {
        let report = DeviceUseReport {
            camera: DeviceOutcome::success(vec![]),
            microphone: DeviceOutcome::success(vec![]),
        };
        let json = report_json(&report, 1764150000);
        assert!(json.contains("\"status\":\"ok\""), "{json}");
        assert!(json.contains("\"camera\":[]"), "{json}");
        assert!(json.contains("\"microphone\":[]"), "{json}");
        assert!(json.contains("\"updated_at\":1764150000"), "{json}");
    }

    #[test]
    fn 任一设备读取失败时报告状态为error且保留错误原因() {
        let report = DeviceUseReport {
            camera: DeviceOutcome::failure("camera_registry_unavailable"),
            microphone: DeviceOutcome::success(vec!["Chrome".to_string()]),
        };
        let json = report_json(&report, 1764150000);
        assert!(json.contains("\"status\":\"error\""), "{json}");
        assert!(json.contains("camera_registry_unavailable"), "{json}");
        assert!(json.contains("\"camera\":null"), "{json}");
    }

    #[test]
    fn NonPackaged不存在时按空分支成功读取() {
        let result = read_device_entries_with(CAMERA_READ_ERROR, DEVICE_CAMERA, |path| {
            if path.ends_with(NON_PACKAGED) {
                Err(registry::RegistryError::Missing)
            } else {
                Ok(vec![])
            }
        });
        assert_eq!(result, Ok(vec![]));
    }

    #[test]
    fn NonPackaged存在但读取失败时设备结果必须是错误() {
        let result = read_device_entries_with(CAMERA_READ_ERROR, DEVICE_CAMERA, |path| {
            if path.ends_with(NON_PACKAGED) {
                Err(registry::RegistryError::AccessDenied)
            } else {
                Ok(vec![])
            }
        });
        assert_eq!(result, Err(CAMERA_READ_ERROR));
    }

    #[test]
    fn 设备根键不存在时不能误报空闲() {
        let result = read_device_entries_with(CAMERA_READ_ERROR, DEVICE_CAMERA, |path| {
            if path.ends_with(NON_PACKAGED) {
                Ok(vec![])
            } else {
                Err(registry::RegistryError::Missing)
            }
        });
        assert_eq!(result, Err(CAMERA_READ_ERROR));
    }
}
