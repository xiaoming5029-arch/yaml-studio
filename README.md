# YAML Studio

[![Windows build](https://github.com/xiaoming5029-arch/yaml-studio/actions/workflows/windows.yml/badge.svg)](https://github.com/xiaoming5029-arch/yaml-studio/actions/workflows/windows.yml)
[![License](https://img.shields.io/badge/license-MIT-087d66)](LICENSE)

一款本地运行的中文 YAML 编辑器。启动时默认显示源码。点击顶部的「分栏」可对照源码和树形结构，选择「树形」可单独查看和修改配置。文件内容仅在本机处理。

**[下载 Windows 安装版](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest/download/YamlStudio-Setup.exe)** · [Windows 便携版](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest/download/YamlStudio.exe) · [离线 HTML 版](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest/download/YamlStudio.html) · [版本和校验值](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest)

![源码和树形视图联动](preview.png)

## 安装与卸载

Windows 版需要 Windows 10/11 x64、.NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。

- **安装版** 运行 `YamlStudio-Setup.exe`，可选择安装目录和桌面快捷方式。默认安装到当前用户的 `%LOCALAPPDATA%\Programs\YamlStudio`，并创建开始菜单快捷方式。升级前请先保存并关闭应用，沿用原目录安装。
- **便携版** 把 `YamlStudio.exe` 放在固定目录后直接运行。它不会创建卸载项。两个 Windows 版本都将 WebView2 运行数据存放在 `%LOCALAPPDATA%\YamlStudio`。
- **卸载** 从控制面板的「程序和功能」或 Windows「已安装的应用」中卸载 YAML Studio。卸载程序移除程序文件、快捷方式和本安装注册的打开方式，保留用户文件和共享运行数据。

## 打开和保存

1. 如需双击打开文件，点击左上角文件名，选择「设置文件关联」，在系统设置中将 `.yaml` 和 `.yml` 都指定给 YAML Studio。也可以右键文件，选择「打开方式」并设为「始终」。
2. 双击 YAML 文件，或将它拖入窗口。按 **Ctrl+S** 保存到原路径，新文件和内置示例会先弹出另存为窗口。

支持 UTF-8 文件，保留 UTF-8 BOM 和 LF 或 CRLF 换行风格。请避免在多个窗口同时编辑同一个文件，最后保存的内容会覆盖之前的修改。浏览器版只下载副本。

## 编辑

| 操作 | 用法 |
| --- | --- |
| 选取源码 | 按住鼠标左键拖选，双击选词，三击选行。按住 Shift 点击可扩展选区 |
| 复制源码 | 选中后按 Ctrl+C、右键复制或点工具栏的复制按钮。没有选区时，工具栏按钮复制全文 |
| 调整字号 | Ctrl + 鼠标滚轮同步调整源码和树形视图，Ctrl+0 恢复默认的 15 px |
| 搜索键或值 | 右侧搜索框，点结果跳到源码 |
| 快速改值 | 双击树中的单行值，或点铅笔图标。文本按 YAML 语法填写 |
| 缩进 | 打开时推断 2 或 4 空格，点击底栏切换。竖线提示层级，缩进中的 Tab 会标红 |
| 增加或减少缩进 | Tab / Shift+Tab，支持多行选择 |
| 格式化整份文件 | Shift+Alt+F，使用当前缩进宽度，可能调整引号和空白。Ctrl+Z 可撤销 |
| 定位语法错误 | 点击底部提示，跳转到出错位置 |
| 查找替换 | Ctrl+F |
| 打开 / 另存为 | Ctrl+O / Ctrl+Shift+S |

点击行号旁的箭头可折叠或展开源码。分栏时，点击树中的字段可以定位到源码，移动光标也会高亮对应节点。树中蓝色大括号表示对象，紫色方括号表示数组，绿色和橙色分别表示字符串和数字。折叠后的数字表示直接子项数量。

含有 `apiVersion` 和 `kind` 的 Kubernetes 文档以资源类型和 `metadata.name` 作为树形标题，例如 `Service demo-api`。标题不影响复制的路径和文件内容。

源码和树中的值优先使用 Consolas，缺少时回退到内嵌的 JetBrains Mono。Windows 安装版和便携版共用当前用户的字号设置，重新打开文件时自动恢复。离线 HTML 版使用浏览器的本地存储单独记忆字号。

<details>
<summary>深色模式预览</summary>

![深色模式](dark.png)
</details>

## 构建和测试

使用 Node.js 24 和 npm。在 Windows 上用 PowerShell 7 执行以下命令。

```powershell
npm ci
npm test
./windows/build.ps1 -Test
```

构建脚本从 NuGet 下载固定版本的 WebView2 SDK 并校验 SHA-256，使用系统 .NET Framework 编译器生成 `dist/YamlStudio.exe`。桌面测试使用临时文件，覆盖打开、树形编辑、格式化和原路径保存。单独运行 `npm run build` 生成离线版 `YAML Studio.html`。

如需生成安装包，请先将 NSIS 3 安装到默认目录，再执行 `./windows/build.ps1 -Installer`，输出文件为 `dist/YamlStudio-Setup.exe` 和 `dist/YamlStudio.exe`。

GitHub Actions 在推送分支、提交 PR 和手动运行时构建并测试两个 Windows 版本。安装和卸载测试仅在 GitHub 托管的 Windows 运行器上执行。发布新版本时先更新 `package.json` 和锁文件，再推送与版本号一致的标签，例如 `v1.1.0`。测试通过后，工作流自动发布安装版、便携版、离线 HTML 和 SHA256SUMS.txt。

## 许可

源码使用 [MIT 许可证](LICENSE)。前端依赖的许可随 HTML 打包。EXE 内嵌 WebView2 SDK 的 LICENSE 和 NOTICE 资源。
