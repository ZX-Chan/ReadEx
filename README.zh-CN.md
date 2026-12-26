<p align="center">
  <img src="./public/icon.png" width="88" alt="ReadEx">
</p>

<h1 align="center">ReadEx</h1>

<p align="center">
  清爽、支持多机云同步的学术 PDF 阅读与文献工作台。
</p>

<p align="center">
  简体中文 · <a href="./README.md">English</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-4b5563?style=flat-square" alt="Windows macOS Linux">
  <img src="https://img.shields.io/badge/built%20with-Electron%20%2B%20React%20%2B%20TS-3b5f8a?style=flat-square" alt="Electron React TypeScript">
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/license-AGPL--3.0--only-b91c1c?style=flat-square" alt="AGPL-3.0-only">
  </a>
</p>

---

ReadEx 将文献库管理、PDF 精读、Markdown + LaTeX 笔记、知识图谱、AI 伴读与多机 GitHub 同步整合进一个桌面应用中。

## 主要功能

- **文献库管理** — 支持多级文件夹、Zotero 导入、DOI/arXiv 快速添加、自动匹配会议与 CCF 等级、引用数查询以及自定义字段。
- **PDF 阅读与 AI 伴读** — 支持暗色反色阅读、划词翻译、持久化页边批注，内置 AI 伴读助手与 `/hey` 全库检索，可做论文问答、查引用与跨文献对比。
- **Markdown + LaTeX 笔记** — 支持实时预览、富文本编辑与文献双向关联。
- **知识图谱** — 可视化展示文献之间的作者、引用、主题与笔记关联。
- **GitHub 私有仓库多机同步** — 通过你自己的 GitHub 私有仓库跨设备同步文献、笔记与去重后的 PDF 原文，无需第三方服务器。
- **高度可定制** — 内置多套明暗主题、顶部/侧栏布局切换、按功能独立配置 AI 模型，支持代理与软件内检查更新。

## 安装

- **Windows**：前往 GitHub 仓库右侧 **Releases** 页面下载最新安装包（`.exe` 或 `.msi`），安装后支持在软件内直接检查并一键更新。
- **macOS / Linux**：常规版本默认只发布 Windows 安装包，可按下方步骤本地自行打包。

## 本地开发与构建

需要 **Node.js >= 18**。

```bash
git clone https://github.com/ZX-Chan/ReadEx.git
cd ReadEx
npm install
npm run dev            # 启动开发模式
npm run electron:build # 打包桌面安装包到 release/
```

## 许可证与来源

遵循 [AGPL-3.0-only](./LICENSE) 开源协议，品牌说明见 [TRADEMARKS.md](./TRADEMARKS.md)。

ReadEx 是基于 [PaperQuay](https://github.com/WangQrkkk/PaperQuay)（`v0.1.26`）二次开发的独立分支，与原项目无官方隶属关系。
