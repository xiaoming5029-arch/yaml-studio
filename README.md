# YAML Studio

[![Windows build](https://github.com/xiaoming5029-arch/yaml-studio/actions/workflows/windows.yml/badge.svg)](https://github.com/xiaoming5029-arch/yaml-studio/actions/workflows/windows.yml)
[![License](https://img.shields.io/badge/license-MIT-087d66)](LICENSE)

一款本地运行的中文 YAML 编辑器。左侧编辑源码，右侧通过树形视图查找、定位和修改配置。文件内容仅在本机处理。

**[下载 Windows x64 版](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest/download/YamlStudio.exe)** · [离线 HTML 版](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest/download/YamlStudio.html) · [版本和校验值](https://github.com/xiaoming5029-arch/yaml-studio/releases/latest)

![源码和树形视图联动](preview.png)

## 打开和保存

1. 把 `YamlStudio.exe` 放在固定目录后运行。需要 Windows 10/11 x64、.NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。
2. 点击左上角文件名，选择「设置文件关联」，在系统设置中将 `.yaml` 和 `.yml` 都指定给 YAML Studio。也可以右键文件，选择「打开方式」并设为「始终」。
3. 双击 YAML 文件，或将它拖入窗口。按 **Ctrl+S** 保存到原路径，新文件和内置示例会先弹出另存为窗口。

支持 UTF-8 文件，保留 UTF-8 BOM 和 LF 或 CRLF 换行风格。请避免在多个窗口同时编辑同一个文件，最后保存的内容会覆盖之前的修改。浏览器版只下载副本。

## 编辑

| 操作 | 用法 |
| --- | --- |
| 搜索键或值 | 右侧搜索框，点结果跳到源码 |
| 快速改值 | 双击树中的单行值，或点铅笔图标。文本按 YAML 语法填写 |
| 缩进 | 打开时推断 2 或 4 空格，点击底栏切换。竖线提示层级，缩进中的 Tab 会标红 |
| 增加或减少缩进 | Tab / Shift+Tab，支持多行选择 |
| 格式化整份文件 | Shift+Alt+F，使用当前缩进宽度，可能调整引号和空白。Ctrl+Z 可撤销 |
| 定位语法错误 | 点击底部提示，跳转到出错位置 |
| 查找替换 | Ctrl+F |
| 打开 / 另存为 | Ctrl+O / Ctrl+Shift+S |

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

GitHub Actions 在推送分支、提交 PR 和手动运行时构建并测试 Windows 版本。推送 `v*` 标签时，工作流还会发布包含 EXE、HTML 和 SHA256SUMS.txt 的 GitHub Release。

## 许可

源码使用 [MIT 许可证](LICENSE)。前端依赖的许可随 HTML 打包。EXE 内嵌 WebView2 SDK 的 LICENSE 和 NOTICE 资源。
