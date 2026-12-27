import { separateTrack } from './proceedings.mjs';

// Crosswalk for collisions in the CCF and ICORE 2026 directories. Store
// directory identities, never grades. A title or record type selects a series
// before the UI constructs the short name and localized filter label.
function conference(code, icoreId, en, zh, ccfName, ...titles) {
  return { code, kind: 'conference', icoreId, en, zh, ccfName, titles };
}
function journal(code, en, zh, ccfName) {
  return { code, kind: 'journal', icoreId: null, en, zh, ccfName, titles: [] };
}

export const series = [
  journal("AI", "Journal", "期刊", "Artificial Intelligence"),
  conference("AI", 224, "Australasia", "澳大拉西亚", null, "Australasian Joint Conference on Artificial Intelligence"),
  conference("ATC", 1838, "SIGOPS", "系统", "ACM SIGOPS Annual Technical Conference", "ACM SIGOPS ATC", "USENIX ATC", "USENIX Annual Technical Conference"),
  conference("ATC", 921, "Trusted", "可信计算", null, "International Conference on Advanced and Trusted Computing", "International Conference on Autonomic and Trusted Computing"),
  journal("DC", "Journal", "期刊", "Distributed Computing"),
  conference("DC", 1004, "Dublin Core", "元数据", null, "International Conference on Dublin Core and Metadata Applications"),
  journal("HCI", "Journal", "期刊", "Human-Computer Interaction"),
  conference("HCI", 294, "BCS", "英国计算机学会", null, "British Computer Society Conference on Human-Computer Interaction"),
  journal("NCA", "Journal", "期刊", "Neural Computing and Applications"),
  conference("NCA", 702, "Networks", "网络计算", null, "IEEE International Symposium on Network Computing and Applications"),
  journal("SCN", "Journal", "期刊", "Security and Communication Networks"),
  conference("SCN", 378, "Networks", "网络安全", null, "Conference on Security and Cryptography for Networks"),
  journal("TAP", "Journal", "期刊", "ACM Transactions on Applied Perception"),
  conference("TAP", 1236, "Tests", "测试与证明", null, "International Conference on Tests and Proofs"),
  journal("WI", "Journal", "期刊", "Web Intelligence"),
  conference("WI", 794, "Conf.", "会议", null, "IEEE/WIC/ACM International Conference on Web Intelligence"),
  journal("AAMAS", "Journal", "期刊", "Autonomous Agents and Multi-Agent Systems"),
  conference("AAMAS", 922, "Conf.", "会议", "International Joint Conference on Autonomous Agents and Multi-agent Systems", "International Joint Conference on Autonomous Agents and Multiagent Systems"),
  conference("ACE", 23, "Entertainment", "娱乐技术", null, "ACM International Conference on Advances in Computer Entertainment"),
  conference("ACE", 211, "Education", "计算机教育", null, "Australasian Computing Education Conference"),
  journal("ASE", "Journal", "期刊", "Automated Software Engineering"),
  conference("ASE", 279, "Conf.", "会议", "International Conference on Automated Software Engineering", "Automated Software Engineering Conference", "IEEE/ACM International Conference on Automated Software Engineering"),
  journal("CC", "Comms", "计算机通信", "Computer Communications"),
  journal("CC", "Complexity", "计算复杂性", "Computational Complexity"),
  conference("CC", 936, "Compiler", "编译器", "International Conference on Compiler Construction"),
  conference("CIS", 641, "Cybernetics", "控制论", null, "IEEE International Conference on Cybernetics and Intelligent Systems"),
  conference("CIS", 945, "Security", "计算智能与安全", null, "International Conference on Computational Intelligence and Security"),
  conference("CISIS", 327, "Security", "信息安全", null, "Computational Intelligence in Security for Information Systems"),
  conference("CISIS", 939, "Systems", "复杂系统", null, "International Conference on Complex, Intelligent and Software Intensive Systems"),
  journal("CSCW", "Journal", "期刊", "Computer Supported Cooperative Work"),
  conference("CSCW", 13, "Conf.", "会议", "ACM Conference On Computer-Supported Cooperative Work And Social Computing", "ACM Conference on Computer Supported Cooperative Work", "ACM Conference on Computer Supported Cooperative Work and Social Computing"),
  conference("CVM", null, "Conf.", "会议", "Computational Visual Media"),
  journal("CVMJ", "Journal", "期刊", "Computational Visual Media"),
  conference("FSE", 52, "SE", "软件工程", "ACM International Conference on the Foundations of Software Engineering", "ACM Foundations of Software Engineering", "Foundations of Software Engineering", "ESEC/FSE", "ACM FSE"),
  conference("FSE", 1475, "Crypto", "密码学", "Fast Software Encryption", "International Workshop on Fast Software Encryption", "IACR FSE"),
  conference("GI", 573, "Graphics", "图形界面", "Graphics Interface"),
  conference("GI", 620, "Internet", "互联网", null, "IEEE Global Internet Symposium"),
  conference("IAS", 1388, "Security", "信息安全", null, "International Symposium on Information Assurance and Security"),
  conference("IAS", 2037, "Industry", "工业应用", null, "IEEE Industry Applications Society Annual Conference"),
  conference("ICCP", 660, "Comms", "通信处理", null, "IEEE International Conference on Intelligent Computer Communication and Processing"),
  conference("ICCP", 2343, "Photography", "计算摄影", null, "IEEE International Conference on Computational Photography"),
  conference("ICCSA", 953, "Computing", "计算科学", null, "International Conference on Computational Science and its Applications"),
  conference("ICCSA", 2046, "Comms", "通信系统", null, "International Conference on Communication Systems and Applications"),
  conference("ICEC", 1006, "Commerce", "电子商务", null, "International Conference on Electronic Commerce"),
  conference("ICEC", 1019, "Entertainment", "娱乐计算", null, "International Conference on Entertainment Computing"),
  journal("IDA", "Journal", "期刊", "Intelligent Data Analysis"),
  conference("IDA", 845, "Conf.", "会议", null, "Intelligent Data Analysis"),
  conference("IDC", 851, "Children", "儿童交互", "ACM Interaction Design and Children", "Interaction Design and Children"),
  conference("IDC", 2203, "Distributed", "分布式计算", null, "Intelligent Distributed Computing"),
  conference("IE", 852, "Entertainment", "交互娱乐", null, "Interactive Entertainment"),
  conference("IE", 2179, "Environments", "智能环境", null, "The International Conference on Intelligent Environments"),
  conference("ISC", 820, "Simulation", "工业仿真", null, "Industrial Simulation Conference"),
  conference("ISC", 827, "Security", "信息安全", "Information Security Conference"),
  conference("ISC", 1340, "HPC", "高性能计算", null, "ISC High Performance"),
  conference("ISWC", 708, "Wearables", "可穿戴", null, "IEEE International Symposium on Wearable Computers"),
  conference("ISWC", 1338, "Semantic Web", "语义网", "IEEE International Semantic Web Conference", "International Semantic Web Conference"),
  conference("ITC", 710, "Test", "测试", "International Test Conference", "IEEE International Test Conference"),
  conference("ITC", 2214, "Teletraffic", "通信流量", null, "International Teletraffic Congress"),
  journal("RE", "Journal", "期刊", "Requirements Engineering"),
  conference("RE", 690, "Conf.", "会议", "IEEE International Requirements Engineering Conference"),
  conference("SAC", 59, "Computing", "应用计算", null, "ACM Symposium on Applied Computing"),
  conference("SAC", 138, "Crypto", "密码学", "Selected Areas in Cryptography"),
  conference("SEC", 2246, "Edge", "边缘计算", "ACM/IEEE Symposium on Edge Computing"),
  conference("SEC", null, "IFIP", "信息安全", "IFIP International Information Security Conference"),
  journal("TCC", "Journal", "期刊", "IEEE Transactions on Cloud Computing"),
  conference("TCC", 1815, "Conf.", "会议", "Theory of Cryptography Conference"),
  journal("WWW", "Journal", "期刊", "World Wide Web"),
  conference("WWW", 1548, "Conf.", "会议", "The Web Conference", "International World Wide Web Conference", "The ACM Web Conference"),
];

function normalize(value) {
  return String(value || '').trim().toLowerCase()
    .replace(/\s*\((?:was|previously|formerly|merged with|prior to|renamed|previous name)\b.*$/, '')
    .replace(/\b(?:19|20)\d{2}\b|['’]\d{2}\b|\b\d+(?:st|nd|rd|th)\b/g, ' ')
    .replace(/^\s*proceedings of (?:the )?/i, '')
    .replace(/&(?:amp;)?/g, ' and ').replace(/[-–—]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

const names = new Map();
const labels = new Map();
for (const row of series) {
  for (const title of [row.code, row.ccfName, ...row.titles].filter(Boolean)) {
    const key = normalize(title);
    if (!names.has(key)) names.set(key, new Set());
    names.get(key).add(row);
  }
  const en = row.code + ' · ' + row.en;
  labels.set(en, row.code + ' · ' + row.zh);
}

export function localizedVenue(name, locale) {
  return locale === 'zh-CN' ? labels.get(name) || name : name;
}

// undefined means the name is outside this crosswalk. null means the name
// is known but incomplete or inconsistent. Neither justifies picking a tier.
export function venueSeries(value, kind) {
  const raw = String(value || '').trim();
  if (!raw) return undefined;
  let matches = names.get(normalize(raw));
  // Never erase an explicit track while removing a trailing acronym.
  if (!matches && !separateTrack(raw)) {
    const stem = raw.replace(/\s*\([a-z0-9.\/ &'’-]{2,38}\)\s*$/i, '');
    if (stem !== raw) matches = names.get(normalize(stem));
  }
  if (!matches) return undefined;
  const candidates = kind ? [...matches].filter(r => r.kind === kind) : [...matches];
  return candidates.length === 1 ? candidates[0] : null;
}

export function sameVenueSeries(short, full, kind) {
  const name = venueSeries(full, kind);
  if (!name) return false;
  const possible = names.get(normalize(short));
  return Boolean(possible?.has(name));
}
