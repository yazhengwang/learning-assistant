import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { normalize, judge, displayAnswer } from '../src/judge.js';
import { findScope, getQuestion, candidates } from '../src/bank.js';
import { drawQuestions } from '../src/draw.js';
import { generateHints } from '../src/hints.js';

// 单元测试固定使用关键词匹配，不调用真实的大模型接口
process.env.LLM_DISABLED = '1';

const book = findScope({ grade: '四年级', subject: '数学', book: '北师大版' });

test('题库：题目完整，每道题的标准答案都能判对', () => {
  assert.ok(book, '应能找到北师大版四年级上册的题库');
  assert.ok(book.questions.length >= 30, '至少 30 道题');
  for (const q of book.questions) {
    assert.ok(q.stem && q.analysis, `${q.id} 缺少题干或解析`);
    assert.ok(q.difficulty >= 1 && q.difficulty <= 5, `${q.id} 难度不合法`);
    assert.ok(q.points.length > 0, `${q.id} 缺少知识点`);
    if (q.type === 'choice') assert.ok(q.options.some((o) => o.key === q.answers[0]), `${q.id} 答案不在选项中`);
    assert.equal(judge(q, q.answers[0]), true, `${q.id} 标准答案应判对`);
    if (q.answers.length > 1) {
      assert.equal(judge(q, q.answers[q.answers.length - 1]), true, `${q.id} 可接受的答案应判对`);
    }
  }
});

test('题库：三种题型都有', () => {
  const types = new Set(book.questions.map((q) => q.type));
  for (const type of ['choice', 'judge', 'fill']) assert.ok(types.has(type), `缺少 ${type}`);
});

test('填空题判分：忽略空格、全角半角、千分位逗号', () => {
  assert.equal(normalize(' ７０８ 万 '), '708万');
  assert.equal(normalize('60,500,080'), '60500080');
  const q = getQuestion('bsd-4a-u1-003');
  assert.equal(judge(q, '６０５０００８０'), true);
  assert.equal(judge(q, '6050,0080'), true);
  assert.equal(judge(q, '60500081'), false);
  assert.equal(judge(q, ''), false);
  assert.equal(judge(q, null), false);
});

test('判断题与选择题判分', () => {
  assert.equal(judge(getQuestion('bsd-4a-u1-006'), false), true);
  assert.equal(judge(getQuestion('bsd-4a-u1-006'), true), false);
  assert.equal(judge(getQuestion('bsd-4a-u1-006'), '错误'), false, '判断题只接受 true 或 false');
  assert.equal(judge(getQuestion('bsd-4a-u1-002'), 'b'), true, '选项不区分大小写');
  assert.equal(judge(getQuestion('bsd-4a-u1-002'), 'Ｂ'), true, '选项全角半角视为相同');
  assert.equal(judge(getQuestion('bsd-4a-u1-002'), 'A'), false);
});

test('标准答案的展示文字', () => {
  assert.equal(displayAnswer(getQuestion('bsd-4a-u1-006')), '错误');
  assert.equal(displayAnswer(getQuestion('bsd-4a-u1-007')), '正确');
  assert.equal(displayAnswer(getQuestion('bsd-4a-u1-002')), 'B. 5603000');
  assert.equal(displayAnswer(getQuestion('bsd-4a-u1-004')), '708万');
});

test('抽题：按单元、知识点、题型筛选', () => {
  const ids = (cond) => candidates(book, cond).map((q) => q.id);
  assert.ok(ids({ unit: 1 }).length >= 8);
  assert.ok(ids({ points: ['乘法分配律'] }).length >= 3);
  assert.ok(ids({ types: ['judge'], unit: 8 }).every((id) => id.startsWith('bsd-4a-u8-')));
  assert.equal(candidates(book, { difficulty: [1, 2] }).every((q) => q.difficulty <= 2), true);
});

test('抽题：返回的题目不含答案和解析', () => {
  const { questions } = drawQuestions(book, { cond: { unit: 3 }, count: 3 });
  assert.equal(questions.length, 3);
  for (const q of questions) {
    assert.equal('answers' in q, false);
    assert.equal('analysis' in q, false, '解析中含有答案，不能随题下发');
    assert.equal(q.unit, 3);
  }
});

test('抽题：优先抽没做过的题，做完后返回 repeated', () => {
  const all = candidates(book, { unit: 8 }).map((q) => q.id);
  const { questions, repeated } = drawQuestions(book, { cond: { unit: 8 }, exclude: all });
  assert.equal(repeated, true);
  assert.equal(questions.length, 1);
  const first = drawQuestions(book, { cond: { unit: 1 }, exclude: [], done: ['bsd-4a-u1-001'] });
  assert.notEqual(first.questions[0].id, 'bsd-4a-u1-001');
  assert.equal(first.repeated, false);
});

test('抽题：每个单元都有题目，单元与知识点数量一致', () => {
  const units = book.scope.units.map((u) => u.id);
  for (const unit of units) {
    assert.ok(candidates(book, { unit }).length > 0, `第 ${unit} 单元没有题目`);
  }
  const usedPoints = new Set(book.questions.flatMap((q) => q.points));
  for (const unit of book.scope.units) {
    for (const p of unit.points) assert.ok(usedPoints.has(p.name), `知识点「${p.name}」没有题目`);
  }
});

test('抽题：没有题目的单元返回 noQuestion', () => {
  assert.deepEqual(drawQuestions(book, { cond: { unit: 99 } }), { error: 'noQuestion' });
  assert.deepEqual(drawQuestions(book, { cond: { unit: 1, points: ['乘法分配律'] } }), { error: 'noQuestion' });
});

test('抽题：指定难度没有题时取最接近的难度', () => {
  const result = drawQuestions(book, { cond: { unit: 2, difficulty: 5 } });
  assert.equal(result.adjusted, true);
  assert.ok(result.questions[0].difficulty < 5);
});

test('抽题：学期测试一次抽出的题目不重复', () => {
  const { questions } = drawQuestions(book, { count: 10 });
  assert.equal(questions.length, 10);
  assert.equal(new Set(questions.map((q) => q.id)).size, 10);
});

test('提示文案：关键词匹配到知识点和题型', async () => {
  const { hints, source } = await generateHints(book, '出几道亿以内数读写的选择题，简单一点');
  assert.ok(hints.length >= 3 && hints.length <= 5);
  assert.equal(source, 'keyword');
  const reading = hints.find((h) => h.text.includes('大数的读法和写法'));
  assert.ok(reading, '应包含读写相关的提示');
  assert.deepEqual(reading.cond.types, ['choice']);
  // 每条提示都必须能抽到题
  for (const h of hints) assert.ok(candidates(book, h.cond).length > 0, h.text);
});

test('提示文案：匹配到单元和难度', async () => {
  const { hints } = await generateHints(book, '来点乘法的填空题，难一点的');
  assert.match(hints[0].text, /第 3 单元/);
  assert.deepEqual(hints[0].cond.types, ['fill']);
  // 用户指定的难度下没有题时，放宽难度而不是给出抽不到题的提示
  for (const h of hints) assert.ok(candidates(book, h.cond).length > 0, h.text);
});

test('提示文案：无法识别的文字也能给出提示', async () => {
  const { hints } = await generateHints(book, '随便出点题');
  assert.ok(hints.length >= 3);
});

test('提示文案：大模型不可用时改为关键词匹配', () => {
  // 大模型配置在服务启动时读取，这里用子进程模拟配置了无法连接的大模型接口
  const script = `
    const { findScope } = await import('./server/src/bank.js');
    const { generateHints } = await import('./server/src/hints.js');
    const book = findScope({ grade: '四年级', subject: '数学', book: '北师大版' });
    const result = await generateHints(book, '来点乘法的填空题');
    console.log(JSON.stringify(result));
  `;
  const output = execFileSync(process.execPath, ['--no-warnings=ExperimentalWarning', '--input-type=module', '-e', script], {
    cwd: path.resolve(import.meta.dirname, '../..'),
    env: { ...process.env, LLM_BASE_URL: 'http://127.0.0.1:9', LLM_API_KEY: 'test', LLM_MODEL: 'test' },
    encoding: 'utf8',
  });
  const result = JSON.parse(output);
  assert.equal(result.source, 'keyword');
  assert.ok(result.hints.length >= 3);
});
