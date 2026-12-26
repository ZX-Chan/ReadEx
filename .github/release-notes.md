# ReadEx v{{VERSION}} 更新日志

## 本版更新
- **修复 GitHub 同步上传 PDF 失败**：移除 Electron 网络栈中禁用的 `Content-Length` 请求头，解决 PDF 上传时出现 `net::ERR_INVALID_ARGUMENT` 的问题。

## 下载说明
请在下方 **Assets** 区域下载 Windows 安装包（`.exe` 或 `.msi`）。

---

# ReadEx v{{VERSION}} Changelog

## What's New
- **Fixed GitHub Sync PDF Upload Failure**: Removed the forbidden `Content-Length` header in Electron `net.fetch` requests that caused `net::ERR_INVALID_ARGUMENT` when uploading PDFs to GitHub Release Assets.
