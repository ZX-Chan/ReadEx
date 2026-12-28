// Keep the key of each pen stable. Custom names are display preferences,
// never paper metadata or context for the assistant.
export const HIGHLIGHT_PENS = [
  { key: '#eab308', zh: '琥珀黄', en: 'Yellow', sample: ['结论', 'Findings'] },
  { key: '#22c55e', zh: '松叶绿', en: 'Green', sample: ['方法', 'Methods'] },
  { key: '#3b82f6', zh: '钢蓝色', en: 'Blue', sample: ['证据', 'Evidence'] },
  { key: '#ef4444', zh: '陶红色', en: 'Red', sample: ['疑问', 'Questions'] },
] as const;

export const PENS = [...HIGHLIGHT_PENS,
  { key: 'underline', zh: '下划线', en: 'Underline', sample: ['回头再读', 'Revisit'] },
] as const;

export type PenNames = Record<string, string>;
const storageKey = 'readex-pen-names-v1';

export function penName(key: string, english: boolean) {
  const pen = PENS.find(item => item.key === key);
  return pen ? (english ? pen.en : pen.zh) : key;
}

export function normalizePenNames(value: unknown): PenNames {
  const labels: PenNames = {};
  if (!value || typeof value !== 'object') return labels;
  for (const { key } of PENS) {
    const text = (value as PenNames)[key];
    if (typeof text !== 'string') continue;
    const name = Array.from(text.replace(/\s+/g, ' ').trim()).slice(0, 16).join('').trim();
    if (name) labels[key] = name;
  }
  return labels;
}

export function readPenNames(): PenNames {
  try {
    return normalizePenNames(JSON.parse(localStorage.getItem(storageKey) || '{}'));
  } catch { return {}; }
}

export function savePenNames(value: PenNames) {
  const next = normalizePenNames(value);
  localStorage.setItem(storageKey, JSON.stringify(next));
  return next;
}
