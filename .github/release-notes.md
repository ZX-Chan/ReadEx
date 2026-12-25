# ReadEx v{{VERSION}} 更新日志

## 本版更新
- **独立「版本与更新」设置分栏**：在「设置 → 关于与更新 → 版本与更新」中可检查 GitHub Releases 新版本、查看更新日志并一键更新；应用启动后静默检查（12 小时冷却），有新版本时顶部栏轻提示且点击直达更新页签。
- **Windows 一键静默更新并自动重启**：点击「一键下载并更新」后，应用内流式下载 `.exe` 安装包、自动关闭旧版进程、静默覆盖安装到原目录并自动重启新版（macOS 端自动匹配 Apple Silicon / Intel 下载 `.dmg` 并挂载打开）。
- **检查状态清晰区分与代理支持**：更新请求与下载改用 Electron `net.fetch`，自动继承系统与应用内代理配置；明确区分「已是最新（附远端版本号与检查时间）」「检查失败（区分超时、网络/代理异常、403 限流、404 等具体原因）」与「未检查」，修复失败时误显示「已是最新」的问题。
- **构建产物精简**：仅保留 Windows（x64）与 macOS（Apple Silicon / Intel）安装包。

## 下载说明
请在下方 **Assets** 区域选择对应系统的安装包：
- **Windows**：`.exe` 安装包或 `.msi` 安装包
- **macOS**：Apple Silicon (`arm64`) / Intel (`x64`) 对应的 `.dmg`

---

# ReadEx v{{VERSION}} Changelog

## What's New
- **Dedicated Version & Updates Settings Tab**: Added a standalone **Version & Updates** section in Settings to check GitHub Releases, preview changelogs, and update in-app, plus silent startup checks (12-hour cooldown) with a clickable top-bar badge.
- **One-Click Silent Upgrade on Windows**: Downloading a `.exe` update now cleanly exits ReadEx, runs a silent in-place upgrade, and automatically relaunches the new version (macOS automatically downloads the matching `arm64`/`x64` `.dmg` and mounts it).
- **Proxy-Aware Checks & Clear Status Reporting**: Switched update requests and downloads to Electron `net.fetch` to honor system/in-app proxies, and clearly separated **Up to date** (with remote version & timestamp), **Check failed** (with exact timeout/network/HTTP reason), and **Not checked**.
- **Streamlined Release Builds**: Release workflow now builds Windows x64 and macOS (`arm64` / `x64`) installers.
