<p align="center">
  <img src="./public/icon.png" width="96" alt="ReadEx">
</p>

<h1 align="center">ReadEx</h1>

<p align="center">
  English | <a href="./README.zh-CN.md">中文</a>
</p>

<p align="center">
  <strong>A clean, local-first academic PDF reader and research workbench.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.1.26-275780?style=flat-square" alt="Version v0.1.26">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-4b5563?style=flat-square" alt="Windows macOS Linux">
  <img src="https://img.shields.io/badge/built%20with-Electron%20%2B%20React%20%2B%20TS-3b5f8a?style=flat-square" alt="Electron React TypeScript">
  <img src="https://img.shields.io/badge/license-AGPL--3.0--only-b91c1c?style=flat-square" alt="AGPL-3.0-only">
</p>

---

## Features

### Literature Library
- **Flexible Organization**: Nested folders with drag-and-drop sorting, multi-select (`Shift+Click`, `Ctrl/Cmd+A`, `Esc`), whole-folder PDF import, Zotero import, and automatic cleanup of orphaned empty folders.
- **Venue, Rank & Citations**: Built-in **CCF A/B/C** matching (with `CORE A*` markers shown as `B*`), automatic venue resolution via Crossref / OpenReview / arXiv (including ACM proceedings splitting such as `PACMSE` → `FSE`/`ISSTA` and `PACMPL` → `POPL`/`PLDI`/`OOPSLA`/`ICFP`), **14-day cached citation counts**, and validated DOI / external links.
- **Multi-Select Filter Panel**: Filter by CCF tier, venue, year range, read/favorite/overview status, tags, and custom fields.
- **Custom Columns**: Create `text`, `number`, `select`, `tags`, and `checkbox` columns, drag to reorder them in Settings, edit values inline or in the inspector, and resize adjacent columns independently.
- **Bilingual Titles**: Toggle between `Original` and `Bilingual` display modes.

### Inline `/hey` Library Spotlight
- Type `/hey` in the library search bar to open a floating, draggable **Buddy** window without leaving the library.
- Scans your library catalog, automatically pulls candidate PDF text when deeper context is needed, supports multi-turn follow-up, and lets you **Locate** or **Open** papers directly.

### PDF Reader & Reading Buddy
- **Focused PDF Reading**: Auto-adapting `Fit Width` / `Fit Page` scaling, interactive zoom percentage popover, slide-over thumbnail drawer, **Dark Mode PDF inversion** toggle, and quick selection translation.
- **Reading Buddy**: Attach removable quote and paper chips directly from the PDF; switch Reading Lenses (`Reviewer`, `Repro`, `Related Work`, `Plain`, `Symbols`); run **In-Library Diff** (TF-IDF Top 3) and **Ref Scout** (lookup `[N]` references locally and via Crossref/CCF/DOI); click `p.X` anchors to jump straight to pages.
- **Persistent Margin Annotations**: Distill questions and takeaways from Buddy responses into compact margin pins with draggable **Markdown + KaTeX** popovers anchored beside the passage.
- **Unified Reading Notes**: Append highlights and Buddy takeaways directly into a single living reading note per paper.

### Notes & Knowledge Graph
- **Markdown + LaTeX Notes**: Switch between `MD`, `Split`, `Preview`, and `Rich` editor modes, link notes and papers bidirectionally, and jump straight to linked notes from the library list.
- **Knowledge Graph**: Color nodes by `Folder`, `CCF`, or `Year`; keep rest edges calm and reveal colored 1-hop neighborhoods on hover/select; discover connections via TF-IDF `topic_similarity`, co-authors, citations, and notes.

### Buddy Workspace & Desktop Experience
- **Buddy Workspace**: Filter target papers by folder and tag, organize papers into clean folder structures, tag papers, and generate Markdown + LaTeX reading notes in one place.
- **Clean Split-Pane Shell**: Switch between **Top** and **Left** navigation layouts, choose from **6 Light/Dark themes** (*Default*, *Mono*, *Warm*, *Green*, *Slate*, *Amber*) with smooth View Transition cross-fades.
- **Searchable Settings**: Manage AI model presets per role (including a dedicated fast model for `/hey`), system fonts, HTTP proxy, and interface animations.

## Development

Requires **Node.js `>= 18`**.

```bash
npm install
npm run dev            # Start Vite + Electron dev window
npm run build          # Type-check & build frontend (tsc && vite build)
npm run electron:build # Package desktop installer into release/
```

Windows packaging:

```bash
node electron/build.cjs --win
```

*(macOS `.dmg` builds must run on a macOS host or via GitHub Actions.)*

## License & Attribution

Licensed under **`AGPL-3.0-only`**. See [`LICENSE`](./LICENSE) and [`TRADEMARKS.md`](./TRADEMARKS.md).

ReadEx is an independent fork based on [PaperQuay](https://github.com/WangQrkkk/PaperQuay) `v0.1.26` and is not affiliated with or endorsed by the PaperQuay project.
