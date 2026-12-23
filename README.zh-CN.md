<p align="center">
  <img src="./public/icon.png" width="96" alt="ReadEx">
</p>

<h1 align="center">ReadEx</h1>

<p align="center">
  中文 | <a href="./README.md">English</a>
</p>

<p align="center">
  <strong>清爽、本地优先的学术 PDF 阅读与文献工作台。</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.1.26-275780?style=flat-square" alt="Version v0.1.26">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-4b5563?style=flat-square" alt="Windows macOS Linux">
  <img src="https://img.shields.io/badge/built%20with-Electron%20%2B%20React%20%2B%20TS-3b5f8a?style=flat-square" alt="Electron React TypeScript">
  <img src="https://img.shields.io/badge/license-AGPL--3.0--only-b91c1c?style=flat-square" alt="AGPL-3.0-only">
</p>

---

## 核心特色

### 文献库管理
- **高效归类与导入**：多级文件夹拖拽排序、完整桌面多选（`Shift+点击`、`Ctrl/Cmd+A`、`Esc`）、整个文件夹批量导入 PDF、支持 Zotero 导入，删除文献时自动清理孤立空分类。
- **收录等级与引用数**：离线精准匹配 **CCF A/B/C**（对 `CORE A*` 会议补充 `B*` 标记），通过 Crossref / OpenReview / arXiv 自动补全收录信息（自动拆分 ACM 期刊式会议，如 `PACMSE` → `FSE`/`ISSTA`、`PACMPL` → `POPL`/`PLDI`/`OOPSLA`/`ICFP`），内置 **14 天缓存引用数** 与校验后的 DOI / 外部链接直达。
- **统一多选筛选面板**：支持按 CCF 等级、会议、年份范围、阅读/收藏/概览状态、标签及自定义字段组合筛选。
- **自定义字段（Custom Columns）**：自由新建 `文本 / 数字 / 单选 / 多选标签 / 勾选` 5 种字段，设置内拖拽调序，支持列表行内与详情栏编辑、相邻双列独立调宽（默认贴齐右缘无横滚动条，也可开启横向滚动）。
- **双语标题切换**：支持 `原标题 | 双语` 一键切换。

### 搜索栏 `/hey` 原地检索 Buddy
- 在文库搜索栏直接输入 `/hey` 即可弹出可拖动悬浮窗，无需离开文献库。
- Buddy 会先扫描全库索引，需要核查正文细节时自动提取候选 PDF 内容，支持原地 **定位**、**打开阅读** 以及多轮追问。

### PDF 阅读与伴读 Buddy
- **纯粹流畅的阅读体验**：`适应宽度` / `适应整页` 随窗口与侧栏自适应缩放、可编辑缩放比例弹层、丝滑叠层缩略图抽屉、**黑夜模式 PDF 反色**开关与快捷按钮、紧凑划词翻译浮层。
- **伴读工具箱**：划词引文与关联论文以可移除芯片挂载；支持切换阅读视角（审稿人 / 复现党 / Related Work / 通俗讲解 / 符号词典）、**对比文库**（本地 TF-IDF Top 3）、**查引用**（提取参考文献并查本地库与 Crossref/CCF/DOI），回答中的 `p.X` 页码可直接点击跳转。
- **持久化 PDF 批注**：一键从 Buddy 回复提炼「疑惑 + 要点」挂到原文旁，贴近徽章弹出可拖动窗口，默认渲染 **Markdown + KaTeX 数学公式**。
- **统一活笔记**：划词「记笔记」与 Buddy「追加笔记」共用同一篇主精读笔记，避免碎片化。

### 笔记与知识图谱
- **Markdown + LaTeX 笔记**：支持 `MD | 分栏 | 预览 | 富文本` 切换，手动/自动双向关联文献，文献列表旁带图标一键直跳对应笔记。
- **知识图谱**：支持按 `文件夹 / CCF / 年份` 着色，默认冷静灰线、悬停/选中点亮一跳关系网，内置基于 TF-IDF 的 `topic_similarity` 主题相似关联。

### Buddy 工作区与桌面体验
- **Buddy 工作区**：支持按文件夹与标签筛选目标文献，统一完成归类整理、打标签与精读笔记生成，思考过程三档可配。
- **清爽桌面壳**：支持 **`顶部 | 左侧`** 导航布局切换、**6 套浅/深色预设**（`默认` / `黑白` / `暖纸` / `墨绿` / `雾蓝` / `琥珀`），明暗切换自带柔和渐变过渡。
- **可搜索设置中心**：按功能独立绑定 AI 模型（支持给 `/hey` 单独指定快速模型），内置本机真实字体选择器、HTTP 代理配置与动画总开关。

## 本地开发与打包

需要 **Node.js `>= 18`**。

```bash
npm install
npm run dev            # 启动 Vite + Electron 开发窗口
npm run build          # 类型检查与前端构建 (tsc && vite build)
npm run electron:build # 打包桌面安装包到 release/
```

Windows 打包命令：

```bash
node electron/build.cjs --win
```

*(macOS `.dmg` 需在 macOS 构建机或 GitHub Actions 上执行打包。)*

## 许可证与来源声明

遵循 **`AGPL-3.0-only`**，详见 [`LICENSE`](./LICENSE) 与 [`TRADEMARKS.md`](./TRADEMARKS.md)。

ReadEx 是基于 [PaperQuay](https://github.com/WangQrkkk/PaperQuay) `v0.1.26` 二次开发的独立分支，与 PaperQuay 原项目无官方隶属或背书关系。
