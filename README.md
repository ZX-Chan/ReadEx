<p align="center">
  <img src="./public/icon.png" width="88" alt="ReadEx">
</p>

<h1 align="center">ReadEx</h1>

<p align="center">
  A clean academic PDF reader and research workbench with built-in GitHub sync.
</p>

<p align="center">
  English · <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-4b5563?style=flat-square" alt="Windows macOS Linux">
  <img src="https://img.shields.io/badge/built%20with-Electron%20%2B%20React%20%2B%20TS-3b5f8a?style=flat-square" alt="Electron React TypeScript">
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/license-AGPL--3.0--only-b91c1c?style=flat-square" alt="AGPL-3.0-only">
  </a>
</p>

---

ReadEx brings paper management, PDF reading, Markdown + LaTeX notes, a knowledge graph, an AI reading companion, and multi-device GitHub sync into one desktop app.

## Features

- **Paper Library** — Organize PDFs with nested folders, Zotero import, DOI/arXiv quick-add, automatic venue & CCF rank matching, citation counts, and custom columns.
- **PDF Reader & AI Buddy** — Focused reading view with dark-mode PDF inversion, inline translation, persistent margin annotations, and an AI assistant for paper Q&A, citation lookup, and library search (`/hey`).
- **Markdown + LaTeX Notes** — Write reading notes with live preview and bidirectional links to papers.
- **Knowledge Graph** — Visualize connections across papers, authors, citations, topics, and notes.
- **GitHub Private Repo Sync** — Sync library metadata, notes, and deduplicated PDFs across devices via your own private GitHub repository, with no third-party server required.
- **Customizable Workspace** — Light/Dark themes, top or sidebar navigation, per-task AI model presets, proxy support, and in-app updates.

## Install

- **Windows**: Download the latest `.exe` or `.msi` installer from the **Releases** page on GitHub. Subsequent updates can be installed directly inside the app.
- **macOS / Linux**: Prebuilt installers are not published for every release; build locally from source below.

## Development

Requires **Node.js >= 18**.

```bash
git clone https://github.com/ZX-Chan/ReadEx.git
cd ReadEx
npm install
npm run dev            # Run in development mode
npm run electron:build # Package desktop installer into release/
```

## License & Credits

Licensed under [AGPL-3.0-only](./LICENSE). See [TRADEMARKS.md](./TRADEMARKS.md) for naming guidelines.

ReadEx is an independent fork of [PaperQuay](https://github.com/WangQrkkk/PaperQuay) (`v0.1.26`) and is not affiliated with or endorsed by the upstream project.
