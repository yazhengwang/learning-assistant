// 提示文案：根据用户输入的考察要求，生成 3 到 5 条可选的出题提示
// 优先调用大模型；未配置、调用失败或有效提示不足 3 条时，改用关键词匹配
import { LLM, llmEnabled } from './config.js';
import { candidates } from './bank.js';

const TYPE_WORDS = [
  ['选择题', 'choice'], ['选择', 'choice'],
  ['判断题', 'judge'], ['判断', 'judge'],
  ['填空题', 'fill'], ['填空', 'fill'], ['计算', 'fill'],
];
const DIFFICULTY_WORDS = [
  ['简单', 1], ['基础', 1], ['入门', 1],
  ['中等', 3], ['一般', 3],
  ['较难', 4], ['提高', 4], ['拓展', 4], ['难', 4],
  ['挑战', 5],
];
const GENERIC_HINTS = [
  { text: '基础巩固题', cond: { difficulty: [1, 2] } },
  { text: '中等难度综合题', cond: { difficulty: [3] } },
  { text: '难度较大的题', cond: { difficulty: [4, 5] } },
  { text: '判断题专练', cond: { types: ['judge'] } },
  { text: '填空题专练', cond: { types: ['fill'] } },
  { text: '选择题专练', cond: { types: ['choice'] } },
];

const MIN_HINTS = 3;
const MAX_HINTS = 5;

/** 从输入的文字中找出题型、难度、知识点和单元 */
function parseText(book, text) {
  let types = TYPE_WORDS.filter(([word]) => text.includes(word)).map(([, type]) => type);
  types = [...new Set(types)];
  let difficulty;
  for (const [word, level] of DIFFICULTY_WORDS) if (text.includes(word)) difficulty = level;
  if (text.includes('易错')) difficulty = 4;

  // 匹配到的词越长越准确：按命中最长关键词的长度排序
  const matchLength = (item) => Math.max(0, ...[item.name, ...(item.keywords || [])]
    .filter((word) => word && text.includes(word)).map((word) => word.length));
  const matches = (item) => matchLength(item) > 0;
  const units = book.scope.units.filter(matches).sort((a, b) => matchLength(b) - matchLength(a));
  const points = book.scope.units.flatMap((u) => u.points).filter(matches)
    .sort((a, b) => matchLength(b) - matchLength(a));
  return { types, difficulty, units, points };
}

function hasQuestion(book, cond) {
  return candidates(book, cond).length > 0;
}

/** 条件太窄抽不到题时，依次放宽难度和题型；仍抽不到返回 null */
function relax(book, cond) {
  if (hasQuestion(book, cond)) return cond;
  for (const key of ['difficulty', 'types']) {
    if (!(key in cond)) continue;
    const rest = Object.fromEntries(Object.entries(cond).filter(([k]) => k !== key));
    if (hasQuestion(book, rest)) return rest;
  }
  return null;
}

/** 关键词匹配：不依赖大模型，总能给出提示 */
function keywordHints(book, text) {
  const { types, difficulty, units, points } = parseText(book, text);
  const extra = { ...(types.length ? { types } : {}), ...(difficulty ? { difficulty } : {}) };
  const hints = [];
  const push = (hint) => {
    if (hints.length >= MAX_HINTS) return;
    const cond = relax(book, hint.cond);
    if (cond) hints.push({ text: hint.text, cond });
  };

  for (const p of points.slice(0, 3)) {
    push({ text: `考察「${p.name}」`, cond: { points: [p.name], ...extra } });
  }
  for (const u of units.slice(0, 2)) {
    push({ text: `第 ${u.id} 单元《${u.name}》综合练习`, cond: { unit: u.id, ...extra } });
  }
  for (const generic of GENERIC_HINTS) {
    if (hints.length >= MIN_HINTS) break;
    // 用户已经指定了难度或题型时，不再推荐与之冲突的固定提示
    if ((generic.cond.difficulty && extra.difficulty) || (generic.cond.types && extra.types)) continue;
    push({ text: generic.text, cond: { ...extra, ...generic.cond } });
  }
  // 以上条件都抽不到题时，放宽条件
  push({ text: '综合练习题', cond: extra });
  push({ text: '综合练习题（全部题型）', cond: {} });
  return hints.slice(0, MAX_HINTS);
}

/** 从大模型返回的内容中取出 JSON，兼容带 ``` 代码块的情况 */
function parseJson(text) {
  const trimmed = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** 调用大模型，返回 { text, points, unit, type, difficulty } 形式的提示 */
async function callLlm(book, text) {
  const unitList = book.scope.units
    .map((u) => `第 ${u.id} 单元《${u.name}》：${u.points.map((p) => p.name).join('、')}`)
    .join('\n');
  const messages = [
    {
      role: 'system',
      content: '你是小学数学出题助手。用户会输入一段考察要求，你根据要求写出 3 到 5 条简短的出题提示，供用户选择。'
        + '每条提示包含：text（提示文字，20 字以内）、points（知识点名称数组，必须从下面的知识点列表中原样选取，每条提示只选 1 个知识点）、'
        + 'unit（单元编号，数字或 null，没有把握时填 null）、type（choice、judge、fill 或 null，用户没有明确要求题型时填 null）、'
        + 'difficulty（1 到 5 的整数或 null，用户没有明确要求难度时填 null）。'
        + '题库只能按知识点、题型和难度抽题，所以提示只能描述到知识点、题型和难度，'
        + '不要描述更具体的题目情节或细节（例如不要写「相遇时距中点多远」这类具体题目），以免选了提示后抽不到对应的题。'
        + '几条提示要侧重不同的知识点或不同的难度，不要只改换说法。'
        + '只输出 JSON，格式：{"hints":[{"text":"","points":[],"unit":null,"type":null,"difficulty":null}]}。不要输出其他内容。',
    },
    {
      role: 'user',
      content: `可选择的单元和知识点：\n${unitList}\n\n用户的考察要求：${text}`,
    },
  ];
  const res = await fetch(`${LLM.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LLM.apiKey}` },
    body: JSON.stringify({ model: LLM.model, messages, temperature: 0.5 }),
    signal: AbortSignal.timeout(LLM.timeoutMs),
  });
  if (!res.ok) throw new Error(`大模型接口返回 ${res.status}`);
  const data = await res.json();
  return parseJson(data.choices?.[0]?.message?.content)?.hints;
}

/** 把大模型返回的一条提示转换成抽题条件，不合法的返回 null */
function fromLlmItem(book, item) {  if (!item || typeof item.text !== 'string' || !item.text.trim()) return null;
  const validPoints = new Set(book.scope.units.flatMap((u) => u.points.map((p) => p.name)));
  const validUnits = new Set(book.scope.units.map((u) => u.id));
  const points = (Array.isArray(item.points) ? item.points : [])
    .map((p) => String(p).trim()).filter((p) => validPoints.has(p));
  const cond = {};
  if (points.length) cond.points = points;
  if (validUnits.has(item.unit)) cond.unit = item.unit;
  if (['choice', 'judge', 'fill'].includes(item.type)) cond.types = [item.type];
  if (Number.isInteger(item.difficulty) && item.difficulty >= 1 && item.difficulty <= 5) cond.difficulty = item.difficulty;
  // 条件太窄抽不到题时，依次放宽难度和题型
  const usable = relax(book, cond);
  if (!usable) return null;
  return { text: item.text.trim().slice(0, 40), cond: usable };
}

export async function generateHints(book, text) {
  let llmHints = [];
  if (llmEnabled()) {
    try {
      llmHints = ((await callLlm(book, text)) || []).map((i) => fromLlmItem(book, i)).filter(Boolean).slice(0, MAX_HINTS);
    } catch {
      llmHints = []; // 调用失败，交给关键词匹配
    }
  }
  if (llmHints.length >= MIN_HINTS) return { hints: llmHints, source: 'llm' };

  // 有效提示不足 3 条：用关键词匹配的结果补足
  const seen = new Set(llmHints.map((h) => h.text));
  const hints = [...llmHints];
  for (const h of keywordHints(book, text)) {
    if (hints.length >= MIN_HINTS) break;
    if (!seen.has(h.text)) {
      seen.add(h.text);
      hints.push(h);
    }
  }
  return { hints, source: hints.some((h) => llmHints.includes(h)) ? 'mixed' : 'keyword' };
}
