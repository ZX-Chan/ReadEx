import { LOCAL_CLI_KINDS } from '../../types/reader.ts';
import type { PreferencesSectionKey } from './readerShared.ts';

type Setting = { section: PreferencesSectionKey; target: string; zh: string; en: string; terms: string };

function group(section: PreferencesSectionKey, rows: [string, string, string, string][]): Setting[] {
  return rows.map(([id, zh, en, terms]) => ({ section, target: 'pref-' + id, zh, en, terms }));
}

const index = [
  ...group('general', [
    ['appearance', '主题与风景', 'Theme and scenes', '通用与外观 风格 主题画廊 配色 轮换 深色 浅色 跟随系统 动态 壁纸 主题切换 general appearance dark light system gallery style'],
    ['palette', '纯色外观', 'Classic palettes', '默认 黑白 暖纸 墨绿 雾蓝 琥珀 theme colors'],
    ['daynight', '昼夜搭配与问候', 'Scene pairs and greeting', '主题 定时 昵称 问候语 昼夜切换 schedule nickname'],
    ['companion', '陪读伙伴', 'Reading companion', '小猫 宠物 伙伴 名字 cat pet mascot'],
    ['navigation', '导航位置', 'Navigation layout', '侧边栏 顶部 左侧 布局 sidebar'],
    ['font-family', '界面字体', 'Font family', '系统字体 typeface'],
    ['font-size', '界面字号', 'Font size', '字体大小 缩放'],
    ['ui-language', '界面语言', 'Interface language', '中英文 中文 英文 English'],
    ['enable-animations', '界面动画', 'Interface animations', '动效 motion'],
  ]),
  ...group('translation', [
    ['pdf-shadow', 'PDF 页面阴影', 'PDF page shadow', '阅读与划词 阅读器'],
    ['pdf-dark-invert', '深色模式反色 PDF', 'Invert PDF in dark mode', '黑夜 反转 夜间 黑白'],
    ['paper-light', '阅读灯', 'Reading light', '亮度 纸色 暖纸 随景 护眼 brightness paper tint lamp'],
    ['reading-guide', '阅读尺', 'Reading guide', '指读 高度 遮光 遮罩 固定 跟随 ruler shade height Alt R'],
    ['selection', '划词工具栏', 'Selection toolbar', '划词翻译 浮窗 选区 提问 溯源'],
    ['auto-select', '选中即自动翻译', 'Auto-translate on select', '自动翻译 划词'],
    ['selection-engine', '划词翻译引擎', 'Selection translation engine', '翻译 微软 免费 Microsoft'],
    ['translation-language', '翻译语言', 'Translation languages', '源语言 目标语言 source target'],
  ]),
  ...group('summaryQa', [
    ['prompts', 'Buddy 提示词', 'Buddy prompts', '系统提示词 问答习惯 角色 审稿人 复现 追问 hey system prompt lens persona'],
    ['agent-reasoning-display', 'Buddy 思考过程', 'Buddy reasoning display', '推理 显示 折叠 thinking'],
    ['summary-language', '概览输出语言', 'Overview language', '概览语言 论文摘要 summary language'],
    ['auto-overview', '自动生成概览', 'Automatic overview', 'Buddy 与概览 生成摘要 自动概览 用量 额度 auto generate summary'],
    ['concurrency', '概览并发数', 'Overview concurrency', '并发上限 批量生成概览 batch'],
  ]),
  ...group('models', [
    ['local-cli', '本地 CLI', 'Local CLI', '命令行 本地模型 路径 connection ' + LOCAL_CLI_KINDS.join(' ')],
    ['prewarm-reader-cli', '本地问答预热', 'Warm up local chat', '提前启动 Codex agy 加速 prewarm warmup'],
    ['providers', 'API 平台与模型', 'API providers and models', '模型与连接 AI模型 预设 厂商 连接测试 密钥 baseurl api key openai deepseek glm gemini claude preset'],
    ['bindings', '功能绑定', 'Role bindings', '模型绑定 问答模型 标题翻译模型 划词翻译模型 文库 Buddy 阅读器问答 论文问答 概览模型 思考强度 温度 参数 reasoning effort temperature'],
  ]),
  ...group('library', [
    ['columns', '自定义列与显示项', 'Custom columns', '文库与导入 文库 文献列表 字段 排序 筛选 列顺序 fields library'],
    ['lib-hscroll', '列表横向滚动', 'Horizontal scrolling', '文库 列宽'],
    ['storage', '文献存储目录', 'Storage folder', '文库 路径 本地 文件夹 保存位置 path directory'],
    ['import', '导入方式', 'Import mode', '复制 原路径 移动 文件管理'],
    ['title-translate', '导入时翻译标题', 'Translate titles on import', '标题翻译 标题翻译引擎 译题 自动翻译 标题 文库 引擎 provider'],
    ['zotero', 'Zotero 导入', 'Zotero import', '本地数据目录 同步'],
    ['openalex', 'OpenAlex 元数据源', 'OpenAlex metadata', '引用数 元数据 文库 收录 DOI'],
    ['index', 'PDF 正文离线索引', 'Offline PDF full-text index', '正文索引 全文搜索 检索 重建 fulltext'],
  ]),
  ...group('sync', [
    ['gh-sync-enabled', 'GitHub 云同步', 'GitHub sync', '同步与备份 多机 冲突 重试 暂停 上次成功 下次计划 备注 cloud'],
    ['gh-sync-repo', '连接私有仓库', 'Private repository', '同步地址 github 连接测试 测试连接 分支 release repo'],
    ['gh-sync-token', 'GitHub 令牌', 'GitHub token', 'PAT 访问令牌'],
    ['gh-sync-startup', '启动时同步', 'Sync on startup', '启动同步 自动同步 开机'],
    ['gh-sync-interval', '定时自动同步', 'Periodic sync', '定时同步 自动同步 后台 间隔 interval'],
    ['gh-sync-pdfs', '同步内容', 'Sync scope', '同步范围 PDF 原文 缓存 翻译 备份 同步设置'],
    ['backup', '本地 JSON 备份', 'Portable backup', '备份 导入导出 扩展字段 视图 引用数 数据恢复 restore backup'],
  ]),
  ...group('updates', [
    ['update-prompts', '发现新版本时弹窗', 'Show a dialog for new versions', '自动提示 提醒 更新弹窗 不再提示 update dialog notification reminder'],
    ['update', '软件更新', 'Software updates', '网络与更新 版本 检查更新 安装包 重启 下载 发布页 升级 version release installer'],
    ['http-proxy', '网络代理', 'HTTP proxy', '代理设置 全局代理 端口 socks5 network'],
  ]),
];

function normalize(text: string) {
  return text.normalize('NFKC').trim().toLowerCase().replace(/[-_·/与&]+/g, ' ').replace(/\s+/g, ' ');
}

export function findPreferences(query: string): Setting[] {
  const q = normalize(query);
  if (!q.trim()) return [];
  const words = q.split(' ').filter(Boolean);
  return index.flatMap(item => {
    const name = normalize(item.zh + ' ' + item.en);
    const tags = normalize(item.terms);
    const text = ' ' + name + ' ' + tags;
    if (!words.every(w => /^[a-z]+$/.test(w) ? text.includes(' ' + w) : text.includes(w))) return [];
    const score = normalize(item.zh) === q || normalize(item.en) === q ? 0 :
      name.includes(q) ? 1 : tags.split(' ').includes(q) ? 2 : 3;
    return [{ item, score }];
  }).sort((a, b) => a.score - b.score).map(row => row.item);
}
