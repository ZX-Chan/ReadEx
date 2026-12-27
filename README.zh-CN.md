<p align="center"><img src="./public/icon.png" width="72" alt=""></p>
<h1 align="center">ReadEx</h1>
<p align="center"><strong>在 PDF 里提问，回到原文核对，把证据留在笔记里。</strong></p>
<p align="center">
  简体中文 · <a href="./README.md">English</a> ·
  <a href="https://github.com/ZX-Chan/ReadEx/releases">下载</a> ·
  <a href="./docs/reader-guide.zh-CN.md">精读指南</a> ·
  <a href="./docs/metadata.md">收录与分级</a>
</p>

![ReadEx 阅读器。左侧查看图 1，右侧 Buddy 总结表 2，下一问已定位到第 2、3 页。](./docs/assets/readex-reader-zh.png)

*演示论文与模拟回答。图 1 在第 2 页，表 2 在第 3 页。提问前就能看到 Buddy 选中了哪两处原文。*

## 试着读懂一张表

假设你在读一篇检索论文。作者说加入位置先验有效，你想知道效果有多大。

1. **打开论文。** 把 PDF 拖进文库，双击打开。若是第一次使用 Buddy，在「设置 → AI 模型」添加模型，在「功能绑定」里为「论文问答」选择预设。可以用兼容 OpenAI 的接口，也可以用已在本机登录的 Codex 或 agy。
2. **问一个能核对的问题。** 在「智能」下输入「表 2 中，位置先验对哪个数据集帮助最大？」。输入框会显示找到的表号和页码。点击预计用量，查看准备发送的文字。
3. **核对数字。** 示例中 News 提高了 12.0 个百分点，Articles 提高了 11.9 个百分点。两者只差 0.1 个百分点。点回答下的「核对原文」查看表格，再追问「论文报告了置信区间吗？」。按 `Alt+←` 返回刚才的位置。
4. **记下判断。** 点「笔记」保存回答，或用「带出处复制」带走原句和页码。原文匹配能帮你找到证据，统计结论仍要自己判断。

想对比两节方法、检查公式或控制上下文大小，可看[精读指南](./docs/reader-guide.zh-CN.md)。

## 让 Buddy 跟上阅读位置

| 你在做什么 | 怎么操作 |
| --- | --- |
| 读到一半，想问「这里为什么成立」 | 选择「当前段」，滚动时看摘录如何变化。点图钉固定，再翻页也能接着问。 |
| 正文提到了别页的图表 | 悬停已识别的编号查看预览，点击跳到原页。直接问「对比图 1 和表 2」会选入相关文字。 |
| 看不清公式上下标，或者需要读曲线 | 按住 `Alt` 拖框，检查截图，用支持图片的模型发送。框选后默认用「仅附件」。 |
| 想比较方法和消融实验 | 按 `Ctrl+Shift+O` 打开目录，点「选节提问」，勾选两节。回答后可复用这组选节。 |
| 只记得某篇论文做过一个实验 | 在文库按一次 `/`，输入 `hey` 并回车。在找文窗口输入线索，先看本机匹配。再按回车可让 Buddy 筛选。 |

定位依赖 PDF 文本层。扫描件、多栏排版、跨页表格都可能影响识别。遇到错位，先看预览，再选原文或截局部图。**输入图表编号只带文字，图片需要手动添加。**

## 整理文库，查清发表在哪

![ReadEx 文库中按会议、作者和年份浏览论文，两种 FSE 各有自己的分级。](./docs/assets/readex-library-zh.png)

*示例文库使用虚构的论文、DOI 和查询结果。右侧展开「收录依据」后，可以看到登记刊名、期号和匹配项。*

可以导入本地 PDF 和 Zotero 文献，也可以粘贴 DOI、arXiv 编号或 ACL Anthology 论文链接添加。用分类、标签和已保存的筛选条件组织文库，在图谱里查看共同作者、相近主题和笔记关联。

- **刷新文库**会检查缺失的 DOI、作者、预印本和部分旧缩写。信息冲突时，在「筛选 → 待核对」中选中论文，点「核对元数据」，比较来源并逐项决定写入什么。
- **ACL 是 CCF A。** 长文、短文和 Findings 可能共用会议名。ReadEx 结合卷名和 ACL Anthology 标识符区分分轨。展开「收录依据」可直达论文原始页面。
- **全称先于缩写。** `Foundations of Software Engineering` 显示为「FSE · 软件工程」，`Fast Software Encryption` 显示为「FSE · 密码学」。旧记录只有缩写时，ReadEx 会用已有 DOI 核实，证据不足就不分级。
- **分级分别展示。** 会议可以同时显示 CCF 和 ICORE，期刊可参考 CCF 和挪威科研出版渠道等级。没匹配到目录时保留空缺。[匹配规则、目录年份与来源](./docs/metadata.md)

## 哪些操作会联网、用掉模型额度

| 操作 | 数据去向 |
| --- | --- |
| 翻页、选段、查目录、预览引用、核对原句、普通笔记和分级匹配 | 在本机完成，不调用模型。 |
| 发送问题、重新生成、生成概览、AI 提炼、提交 `hey` 找文、测试模型连接 | 由所选服务处理。请求可能包含问题、所选材料、近期对话或附件。选「全文」时会提供可提取的整篇正文。 |
| 文库出现同名会议或期刊 | 有 DOI 时会自动向 Crossref 查询该 DOI，必要时使用已启用的 OpenAlex。仅在本机比对题名和作者，核实结果保存在本机。 |
| 导入和刷新元数据、查询引用数、翻译 | 可能向对应服务发送标题、DOI 或待译文字。元数据查询不用模型。开启 AI 标题自动翻译后，导入也会消耗模型额度。 |
| 云同步 | 可选。启用后按设置将文献、笔记、图谱和 PDF 同步到自己的 GitHub 私有仓库。 |

「设置 → 概览与问答」可调整 Buddy 提示词和本地问答预启动。预启动只提前准备客户端，不提交论文或问题。本机 CLI 仍可能访问远程模型并消耗额度。输入量为估算，图片、服务附加上下文和输出另计。[查看 Codex 与 agy 实测](./docs/cli-latency.zh-CN.md)

## 安装与开发

Windows 安装包见 [Releases](https://github.com/ZX-Chan/ReadEx/releases)。本页介绍当前源码，已发布版本的界面和功能可能不同。

本地开发推荐 Node.js 24 和 npm。桌面端使用 Electron、React、TypeScript、PDF.js 和 SQLite。

```sh
git clone https://github.com/ZX-Chan/ReadEx.git
cd ReadEx
npm ci
npm run dev
```

| 命令 | 用途 |
| --- | --- |
| `npm run build` | 运行 TypeScript 检查并构建到 `dist/` |
| `node --test "tests/*.test.ts" "tests/*.test.mjs"` | 运行单元测试与集成测试 |
| `npm run test:reader` | 构建后在桌面环境运行隔离的 Electron 阅读回归，用模拟回答，不需要 API Key |
| `npm run electron:build` | 本地打包，输出到 `release/` |

## 来源与许可

ReadEx 是基于 [PaperQuay v0.1.26](https://github.com/WangQrkkk/PaperQuay) 独立开发的分支，与上游无官方隶属关系。代码遵循 [AGPL-3.0-only](./LICENSE)。另见[商标说明](./TRADEMARKS.md)和[目录数据来源及署名](./docs/metadata.md)。
