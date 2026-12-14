# 方块三界（岛仔外观材质包）

把整座岛仔换装成方块游戏质地的外观材质插件。三种世界风格各配一只原创像素吉祥物：
在岛上散步、发呆，鼠标靠近时会转向你并冒出爱心，末影龙还会飞。

> **命名与灵感来源声明**：本插件视觉风格受 Minecraft 启发（灵感来源），插件名「方块三界」
> 为独立名称。本插件与 Mojang Studios / Microsoft **无关联、未经其认可**，不是 Minecraft
> 官方产品或衍生服务。Minecraft 相关使用规范见[官方使用指南](https://www.minecraft.net/usage-guidelines)。
>
> **原创美术声明**：三只吉祥物为本插件**原创手绘的像素头颅**（苦力怕 8×8、猪灵头颅 16×16、
> 末影龙 8×8）；封面为本插件材质的离线渲染图（与实机绘制数据一致）。封面与像素图均未
> 复制、未使用游戏的原图、纹理、材质贴图、标志或音频。

## 效果

| 风格 | 岛身 | 吉祥物 |
| --- | --- | --- |
| 1 主世界 | 蓝天 + 条状像素云 + 草方块（锯齿草皮）+ 泥土马赛克 | 苦力怕（沿草皮表面散步） |
| 2 下界 | 暗红天空 + 下界岩马赛克 + 右侧贯穿到岛底的岩浆池 | 猪灵头颅（不涉足岩浆） |
| 3 末地 | 稀疏星空 + 台阶状末地石岛 | 末影龙（飞行 + 扑翼微颤） |

按钮与控件画成略亮的圆角块，浮在方块纹理之上，天空和地面上都清晰可读。

## 设置

- 世界风格：1 主世界 · 苦力怕 / 2 下界 · 猪灵头颅 / 3 末地 · 末影龙
- 吉祥物像素大小：1–3
- 散步速度：0.2–3
- 互动距离：30–200 px

## 使用要求与权限说明

- 需要支持外观材质（appearance.material）的岛仔版本，并开启「兼容渲染（Direct3D 12）」
- **着色器本身**只读取宿主提供的岛身几何（body / shape / 控件列表）与设置项，**不读取屏幕像素**，
  也不含网络、数据源或文件访问，不保存任何数据
- 但外观材质 SDK 要求声明 `screen.backdrop` 权限（首次启用时由岛仔弹窗询问）。需要说明的是：
  **当前正式版岛仔在启用材质时仍会启动系统层面的背景捕获**，因此部分 Windows 环境中可能出现
  黄色隐私边框提示，常规截图 / 录屏会隐藏岛仔；这是宿主的系统行为，停用插件即恢复。本插件
  不会为规避此提示删除 SDK 要求的权限或重写材质。

## 致谢与许可

- 控件几何读法改编自 @cayww「液态玻璃」官方样例 pick_control；散步状态机与爱心互动改编自
  @黃丞唯「島仔小柴」官方样例 dog_state。两份样例均为 MIT 许可，源文件见
  [cayww.liquid-glass/material.wgsl](https://github.com/Renly1994/xiaotang-daozai-plugins/blob/main/plugins/cayww.liquid-glass/material.wgsl)
  与 [vitohuang.shiba-pet/material.wgsl](https://github.com/Renly1994/xiaotang-daozai-plugins/blob/main/plugins/vitohuang.shiba-pet/material.wgsl)；
  包内 [LICENSE](LICENSE) 已保留其原版权与许可声明，material.wgsl 头部亦有注明
- 本插件代码与封面遵循仓内模板的 MIT 许可
