<p align="center">
  <img src="./public/icon.png" width="96" alt="ReadEx">
</p>

<h1 align="center">ReadEx</h1>

<p align="center">
  English | <a href="./README.zh-CN.md">中文</a>
</p>

<p align="center">
  <strong>A clean, local-first academic PDF reader and research workbench with custom columns, CCF/CORE badges, Markdown+LaTeX notes, Knowledge Graph, and built-in Buddy workflows.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.1.26-275780?style=flat-square" alt="Version v0.1.26">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-4b5563?style=flat-square" alt="Windows macOS Linux">
  <img src="https://img.shields.io/badge/built%20with-Electron%20%2B%20React%20%2B%20TS-3b5f8a?style=flat-square" alt="Electron React TypeScript">
  <img src="https://img.shields.io/badge/license-AGPL--3.0--only-b91c1c?style=flat-square" alt="AGPL-3.0-only">
</p>

---

## Attribution & License

**ReadEx** is an independent, modified fork based on **[PaperQuay](https://github.com/WangQrkkk/PaperQuay) `v0.1.26`**, licensed under **`AGPL-3.0-only`**.

- The original `LICENSE` (`AGPL-3.0-only`) and `TRADEMARKS.md` are preserved.
- ReadEx is not affiliated with or endorsed by the PaperQuay project.
- Upstream auto-updates have been disconnected so customized builds are never overwritten.

## Key Features & Modifications from PaperQuay

- **Pure PDF-First Workflow (MinerU hidden)**: All reading, summaries, QA, and Buddy workflows default cleanly to native PDF.js text extraction without requiring MinerU or structured JSON setup.
- **Redesigned Desktop Workbench**:
  - Unified edge-to-edge split-pane shell with switchable **Top / Left** navigation layout.
  - **6 Built-in Themes** (Light & Dark with smooth View Transition cross-fade): *Default*, *Mono*, *Warm*, *Green*, *Slate*, and *Amber*.
  - **VS Code-style Settings** with live search, uniform toggle switches, system font picker, configurable HTTP proxy, and animation toggle.
- **Enhanced Literature Library**:
  - Multi-select button **Filter panel** (CCF tier incl. `CORE A*` `B*` markers, venue, year range, read/favorite/overview status, tags, and custom fields).
  - Offline **CCF A/B/C** matching with prefix-guard accuracy, ACM journal-proceedings splitting (`PACMSE` → `FSE`/`ISSTA`, `PACMPL` → `POPL`/`PLDI`/`OOPSLA`/`ICFP`), and Crossref / OpenReview / arXiv metadata resolution.
  - **14-day cached citation counts** and validated external DOI/URL links.
  - **User-defined Custom Columns** (`text`, `number`, `select`, `tags`, `checkbox`) with drag-to-reorder settings, inline row editing, adjacent-pair column resizing, and optional horizontal scrolling.
  - Full desktop multi-select (`Shift+Click`, `Ctrl/Cmd+A`, `Esc`), folder import, and automatic orphan empty-folder pruning on delete.
- **Inline `/hey` Library Spotlight Buddy**: Type `/hey` in the library search bar to open a floating, draggable assistant that scans your entire library catalog, autonomously pulls candidate PDF full texts when needed, lets you locate or open papers, and supports multi-turn follow-up without leaving the library.
- **Refined PDF Reader & Reader Buddy**:
  - Smooth `Fit Width` / `Fit Page` auto-adaptation when resizing the window or Buddy sidebar, interactive zoom percentage popover, GPU-accelerated overlay thumbnail drawer, and **Dark Mode PDF inversion** toggle.
  - Compact selection-translation popover, Codex-style removable **quote & paper context chips**, Reading Lenses (`Reviewer`, `Repro`, `Related Work`, `Plain`, `Symbols`), **In-Library Diff** (TF-IDF Top 3), **Ref Scout** (lookup `[N]` in References → local check → Crossref/CCF/DOI), clickable `p.X` page jumps, and **Living Reading Note** append.
  - **Persistent PDF Margin Annotations**: Distill user doubts and takeaways into compact margin pins supporting **Markdown + KaTeX LaTeX** in draggable popovers anchored beside the passage.
- **Markdown + LaTeX Notes & Paper Linking**: Switchable `MD | Split | Preview | Rich` editor modes, manual/auto paper linking, and LLM-generated indicators.
- **Redesigned Knowledge Graph**: Obsidian / Connected Papers–inspired calm neutral network with hover ego-network highlighting, semantic coloring (`Folder` / `CCF` / `Year`), and TF-IDF `topic_similarity` edges.
- **Slimmed Down**: Removed Reading Heatmap UI, upstream auto-updater (`electron-updater`), Review workspace, WebDAV backup UI, and Local RAG UI.

## Development

Requires **Node.js `>= 18`**.

```bash
npm install
npm run dev            # Start Vite + Electron dev window
npm run build          # Type-check & build frontend (tsc && vite build)
npm run electron:build # Package desktop installer into release/
```

Windows installers are built with:

```bash
node electron/build.cjs --win
```

*(macOS `.dmg` builds must be run on a macOS host.)*

## License

Licensed under **AGPL-3.0-only**. See [`LICENSE`](./LICENSE) and [`TRADEMARKS.md`](./TRADEMARKS.md).
