# DOI、会议与期刊分级

[中文首页](../README.zh-CN.md) · [English](#english)

## 核对一篇论文

在文库选中论文，点「核对元数据」。先比标题和作者，再看发表年份、会议全称和 DOI。对照「当前值」与「来源值」，只勾选需要替换的字段。确认前可以关闭窗口，不会修改该条记录。

「刷新」会在后台检查需要补全的记录。可靠匹配会补缺，或把已确认的预印本升级为正式版本。若出现多个同名候选、正式 DOI 冲突、会议不一致或只有弱匹配，自动补全会跳过。通过「筛选 → 待核对」查看本轮发现的冲突。查询失败、未找到匹配和待核对分别计数。

查询会按需向 [Crossref](https://www.crossref.org/)、[OpenAlex](https://openalex.org/)、[DataCite](https://datacite.org/)、[arXiv](https://arxiv.org/)、[DBLP](https://dblp.org/) 和 [OpenReview](https://openreview.net/) 发送题名或标识符。作者和年份用于本机比对。目录查询不需要把 PDF 发给模型。

如果同一 DOI 在两个来源下对应不同论文、不同会议或不同分轨，ReadEx 会分别保留候选。核对时优先查看出版社登记的论文集、卷期和会议官网。来源冲突时不会自动合并字段。

## ACL 的长文、短文和 Findings

[CCF 将 ACL 列入人工智能 A 类会议](https://www.ccf.org.cn/Academic_Evaluation/AI/zgjsjxhtjgjxshy/al/)。[第七版说明](https://www.ccf.org.cn/Academic_Evaluation/By_category/2026-03-31/870181.shtml)将会议论文范围限定在正式长文或常规论文。会议等级本身不能证明一篇论文的发表类型。

| 论文集或卷名 | 文库显示 |
| --- | --- |
| [ACL Long Papers](https://aclanthology.org/volumes/2026.acl-long/) | ACL，CCF A 和 ICORE A* |
| [ACL Short Papers](https://aclanthology.org/volumes/2025.acl-short/) | ACL · 短文，不继承主会等级 |
| [Findings of ACL](https://aclanthology.org/volumes/2025.findings-acl/) | Findings · ACL，不继承主会等级 |

Crossref 登记的论文集标题一般包含分轨。OpenAlex 的来源名有时只写会议名，长短文可能完全相同。ReadEx 会核对完整的 ACL Anthology 卷号和论文集标题。两者冲突时先留空等级，列入「待核对」。单独的出版社名或 DOI 前缀不能证明是 ACL 主会。

在「通过 DOI 或论文链接添加」粘贴带有现代卷号的 ACL Anthology 论文页或 PDF 链接即可查询。应用只保存登记处返回的匹配 DOI。详情的「收录依据」列出本地识别到的卷号，点击可打开论文原始页面。旧版链接或不支持的卷号可以使用原始 DOI 查找。

## 为什么两个 FSE 可以分开

ReadEx 保留出版物原名，先根据全称、会议系列或可靠的卷期信息识别会议，再生成列表里的短名称。两种 FSE 可以分别筛选。

| 列表显示 | 对应的会议 | CCF | ICORE 2026 |
| --- | --- | --- | --- |
| FSE · 软件工程 | ACM International Conference on the Foundations of Software Engineering，含 ESEC/FSE | [A](https://www.ccf.org.cn/Academic_Evaluation/TCSE_SS_PDL/) | [A*](https://portal.core.edu.au/conf-ranks/52/) |
| FSE · 密码学 | International Workshop on Fast Software Encryption | [B](https://www.ccf.org.cn/Academic_Evaluation/NIS/) | [B](https://portal.core.edu.au/conf-ranks/1475/) |

- 旧记录只写了 `FSE` 时，DBLP 系列链接可以区分两者。有 DOI 时，文库会自动查 Crossref 的登记详情，必要时再查已启用的 OpenAlex。只用 DOI 查询，核实题名、已有作者和会议全称或卷期后显示对应分级。光凭出版商不能确定是哪一场会议。
- 同名期刊和会议还会对照出版类型。例如 `Computational Visual Media` 分为 CVM 会议与 CVMJ 期刊。只有 `Intelligent Data Analysis` 这个名字时，也需要确认是会议还是期刊。
- 在论文详情里展开「收录依据」，可以查看自动核实的会议全称、登记刊名、期号和匹配项。展开时直接读取本机缓存。
- 成功核实的结果在本机缓存最多 180 天。修改题名、DOI、作者或年份后重新核实。列表核实只影响显示和筛选，不改写原记录。断网且没有缓存时，保留原名，可稍后点「核对元数据」。
- ACM 的 `Proceedings of the ACM on Software Engineering` 需要结合期号识别具体会议。同一刊名下的其他会议不会因为刊名相同而算作 FSE。
- 只见 `ICCA` 不会补成 `ICCAD`。先查这篇论文的作者、全称和 DOI。预印本 DOI 不能证明正式录用。
- 主会的附属活动、演示与行业分轨不自动继承主会级别。个别名称中带 Workshop 的会议本身有独立目录条目，例如上表的 Fast Software Encryption。

## 分级怎么读

- [CCF 第七版目录](https://www.ccf.org.cn/Academic_Evaluation/By_category/2026-03-31/870181.shtml)覆盖会议和期刊。ReadEx 使用 2026 版 A、B、C 三档并处理部分别名和出版系列。
- [ICORE 2026 会议目录](https://portal.core.edu.au/conf-ranks/?source=ICORE2026)包含 987 条记录，其中 800 条带 A*、A、B 或 C。保留其他原始分类，不把它们换算为等级。CCF B 和 ICORE A* 会显示为两个独立标签。
- [挪威科研出版渠道名录](https://kanalregister.hkdir.no/en/informasjonsartikler/levels-and-changes-in-levels)按 2026 年期刊等级展示 1 或 2。用规范化后的原刊名、国际刊名或已识别的 CCF 期刊全称精确匹配。重名时不硬选。该体系与 JCR 分区无直接换算关系。

所有等级都来自本地目录快照，说明该出版渠道在所用版本中的分类。它们不能衡量单篇论文的质量，也不代表发表当年的历史等级。空缺可能源于目录未覆盖、名称差异或来源不足。下面列出了数据署名和重建方式。

## English

Open **Review metadata** for a paper. Compare titles and authors before choosing fields to apply. **Refresh** fills missing fields and can upgrade confirmed preprints. Ambiguous candidates and conflicting DOIs or venues are skipped. Use **Filter → To review** to inspect conflicts found in this session.

Catalog lookups may send titles or identifiers to Crossref, OpenAlex, DataCite, arXiv, DBLP and OpenReview. ReadEx compares authors and years locally. Ranking lookup runs offline.

**ACL long papers.** [ACL is a CCF A conference](https://www.ccf.org.cn/Academic_Evaluation/AI/zgjsjxhtjgjxshy/al/). A general source name in OpenAlex can cover both long and short papers. ReadEx checks the registered proceedings title and the volume in the ACL Anthology ID. Short papers, Findings and demos do not inherit the main conference grade. If sources disagree on a DOI, track or paper, compare the alternatives in **Review metadata** before applying any fields.

Paste a modern ACL Anthology paper or PDF link into **Add by DOI or paper link**. Only a matching registry response can supply the DOI. **Venue evidence** links back to the original record. Use the DOI for older identifiers.

ReadEx identifies a venue before shortening its name. [FSE · SE](https://portal.core.edu.au/conf-ranks/52/) and [FSE · Crypto](https://portal.core.edu.au/conf-ranks/1475/) have distinct entries and filters. For ambiguous records, the library can automatically query Crossref with the DOI alone. OpenAlex provides a fallback if enabled. The title, existing authors, venue or issue and publication type help distinguish the series. A publisher prefix alone is insufficient. Successful checks are cached locally for up to 180 days without changing the stored record. Expand **Venue evidence** in the paper details to see the registered title, issue and matched fields. Separate tracks do not inherit the main conference grade. A preprint DOI does not establish conference acceptance.

CCF grades cover journals and conferences. ICORE grades apply to conferences. The Norwegian Register provides journal levels. These independent snapshots describe the venue in a specific edition. They do not rate an individual paper or reconstruct its historical grade. An empty badge can also mean the name is ambiguous or the venue is outside that directory.

## Directory data and attribution

| Source | Local preparation |
| --- | --- |
| [China Computer Federation, 7th edition](https://www.ccf.org.cn/Academic_Evaluation/By_category/2026-03-31/870181.shtml) | [2026 venue table](../src/utils/ccf2026Data.ts) with 677 distinct entries from 681 rows. Download the official PDF, install Python’s `pdfplumber` and run `python scripts/check_ccf.py path/to/ccf.pdf` to [compare titles, acronyms, publication types and grades](../scripts/check_ccf.py). |
| [ICORE Conference Portal, 2026 export](https://portal.core.edu.au/conf-ranks/?search=&by=all&source=ICORE2026&sort=atitle&page=1&do=Export) | [Importer](../scripts/import_icore.py) retains 987 IDs, acronyms, names and classifications, including 800 graded entries. |
| [Norwegian Register for Scientific Journals, Series and Publishers, HK-dir](https://kanalregister.hkdir.no/en/informasjonsartikler/download-current-list) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | ReadEx filtered the [journal CSV](https://kanalregister.hkdir.no/publiseringskanaler/csvliste/tidsskrift?request_locale=en) to 25,521 journals at levels 1 and 2 for 2026, excluding series and conference proceedings. The [importer](../scripts/import_norwegian_journals.py) retains IDs, levels and distinct original and international titles, normalizes whitespace and converts the result to TSV. |

To regenerate the two imported snapshots, save the linked exports as `icore.csv` and `journals.csv` and run from the repository root with Python 3.10 or newer. Check the edition and resulting diff before adopting a newer export.

```sh
python scripts/import_icore.py icore.csv
python scripts/import_norwegian_journals.py journals.csv
node --test tests/venueRankings.test.ts tests/venueVerification.test.ts tests/journalRank.test.ts tests/ccfRank.test.ts
```
