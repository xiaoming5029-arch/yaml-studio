<img src="avatar.png" width="64" alt="">

# foolish

[![Windows build](https://github.com/xiaoming5029-arch/yaml-studio/actions/workflows/windows.yml/badge.svg)](https://github.com/xiaoming5029-arch/yaml-studio/actions/workflows/windows.yml)
[![License](https://img.shields.io/badge/license-MIT-087d66)](LICENSE)

foolish 是一款本地运行的中文多标签编辑器，原名 YAML Studio。可以在同一窗口编辑 YAML、JSON 和 TXT 文件。编辑区采用单栏布局，顶部的字段路径可以直接跳转到对应位置。

**[Windows 安装版](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest/download/foolish-Setup.exe)** · [Windows 便携版](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest/download/foolish.exe) · [离线 HTML 版](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest/download/foolish.html) · [历史版本和校验值](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest)

## 使用

- 在「文件」菜单选择新建 YAML、JSON 或 TXT。标签栏的加号默认新建 YAML。打开时可多选文件，也可以将文件拖入窗口。
- 每个标签独立保留光标、滚动位置、撤销记录和缩进。橙色圆点表示修改尚未保存。文件过多时可在标签栏滚动。再次打开同一路径会切回已有标签。
- YAML 和 JSON 提供语法高亮、折叠、缩进辅助线、错误定位和格式化。JSON 格式化保留原始数字字面量及键顺序。纯文本不会触发结构校验。
- Windows 版将文件保存至原路径。新文件首次保存时选择文件名和位置。支持 UTF-8 文件，保留 BOM 和 LF 或 CRLF 换行风格。浏览器版下载副本。
- 按住 Ctrl 滚动鼠标滚轮可缩放 Consolas 字号。重新打开时自动恢复。可点击右上角月亮切换深色主题。

| 快捷键 | 操作 |
| --- | --- |
| Ctrl+O / Ctrl+N | 打开文件 / 新建 YAML |
| Ctrl+S / Ctrl+Shift+S | 保存当前文件 / 另存为 |
| Ctrl+Tab / Ctrl+Shift+Tab | 下一个 / 上一个标签 |
| Ctrl+W / 鼠标中键 | 关闭当前标签 / 关闭指定标签 |
| Ctrl+F | 查找和替换，支持正则表达式 |
| Shift+Alt+F | 格式化 YAML 或 JSON |
| Tab / Shift+Tab | 增加 / 减少缩进，点击底部缩进宽度切换 2 或 4 空格 |
| Ctrl+Z / Ctrl+Shift+Z | 撤销 / 重做 |
| Ctrl+0 | 恢复默认字号 15 px |

## 安装与升级

Windows 版需要 Windows 10/11 x64、.NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。

- **安装版** 运行 `foolish-Setup.exe`，可选安装目录和桌面快捷方式。升级原安装版时请保存并退出应用，沿用原安装目录。可从控制面板或「已安装的应用」卸载。
- **便携版** 将 `foolish.exe` 放在固定目录后直接运行。不会创建卸载项。Windows 版沿用旧的字号设置和 `%LOCALAPPDATA%\YamlStudio` 运行数据目录。
- **双击打开** 在「工具 → 设置文件关联」中进入 Windows 默认应用设置，自行选择要关联的 `.yaml`、`.yml`、`.json` 或 `.txt`。程序不会强制改变默认打开方式。

## 开发

使用 Node.js 24。在项目目录中运行以下命令。

```powershell
npm ci
npm test
npm run build
```

构建产物 `foolish.html` 包含编辑器、字体、头像和图标，可离线打开。Windows 构建还需要 .NET Framework 编译器，制作安装版需要 NSIS 3。

```powershell
./windows/build.ps1 -Test -Installer
```

GitHub Actions 在 Windows 上构建并检查多标签编辑、保存、安装与卸载。推送与 package.json 版本匹配的 `v*` 标签后发布安装包、便携版、离线网页和 SHA-256 校验文件。

## 许可

项目代码使用 [MIT](LICENSE) 许可。头像插画由项目维护者提供，原作者保留其权利。依赖的许可声明包含在构建后的 HTML 中。
