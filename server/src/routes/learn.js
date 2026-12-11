// 答题相关接口：学习范围、提示文案、抽题、提交答案、换题反馈
import { Router } from 'express';
import { findScope, getQuestion, publicMeta } from '../bank.js';
import { drawQuestions } from '../draw.js';
import { generateHints } from '../hints.js';
import { judge, displayAnswer } from '../judge.js';
import { db, now } from '../db.js';
import { attachUser } from '../auth.js';

const router = Router();
router.use(attachUser);

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((err) => {
  console.error(err);
  res.status(500).json({ error: 'server', message: '服务暂时出错，请稍后重试' });
});

function scopeOf(body) {
  const source = body.scope && typeof body.scope === 'object' ? body.scope : body;
  return findScope({ grade: source.grade, subject: source.subject, book: source.book });
}

router.get('/meta', (_req, res) => {
  res.json(publicMeta());
});

// 输入考察要求，返回 3 到 5 条提示
router.post('/hints', wrap(async (req, res) => {
  const book = scopeOf(req.body || {});
  const text = String(req.body?.text || '').trim();
  if (!book) return res.status(400).json({ error: 'badScope', message: '请先选择年级、学科和教材版本' });
  if (text.length < 1 || text.length > 200) return res.status(400).json({ error: 'badText', message: '请输入 1 到 200 字的考察要求' });
  const result = await generateHints(book, text);
  res.json(result);
}));

// 抽题：返回的题目不含答案
router.post('/questions/draw', wrap(async (req, res) => {
  const body = req.body || {};
  const book = scopeOf(body);
  if (!book) return res.status(400).json({ error: 'badScope', message: '请先选择年级、学科和教材版本' });
  const count = Math.min(Math.max(Number(body.count) || 1, 1), 20);
  const exclude = Array.isArray(body.exclude) ? body.exclude.map(String).slice(0, 500) : [];
  const done = req.user
    ? db.prepare('SELECT question_id FROM answer_records WHERE user_id = ?').all(req.user.id).map((r) => r.question_id)
    : [];
  const result = drawQuestions(book, { cond: body.cond || {}, count, exclude, done });
  if (result.error) return res.status(404).json({ error: 'noQuestion', message: '暂无符合这个条件的题目，换一个单元、知识点或难度试试' });
  res.json(result);
}));

// 提交答案：判分后返回答案和解析；已登录时保存记录并更新错题本
router.post('/answers', wrap(async (req, res) => {
  const body = req.body || {};
  const question = getQuestion(String(body.questionId || ''));
  if (!question) return res.status(404).json({ error: 'noQuestion', message: '题目不存在' });
  const correct = judge(question, body.answer);
  const fromWrongbook = Boolean(body.fromWrongbook);

  if (req.user) {
    const answerText = String(body.answer ?? '');
    const difficulty = Number.isInteger(body.difficulty) ? body.difficulty : question.difficulty;
    db.prepare(`INSERT INTO answer_records (user_id, question_id, mode, difficulty, user_answer, is_correct, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(req.user.id, question.id, String(body.mode || 'unit'), difficulty, answerText, correct ? 1 : 0, now());

    if (!correct) {
      // 答错：加入错题本，已在错题本中的错误次数加 1，并回到未掌握
      db.prepare(`INSERT INTO wrong_items (user_id, question_id, wrong_count, status, created_at, updated_at)
        VALUES (?, ?, 1, 'learning', ?, ?)
        ON CONFLICT(user_id, question_id) DO UPDATE SET
          wrong_count = wrong_items.wrong_count + 1, status = 'learning', updated_at = excluded.updated_at`)
        .run(req.user.id, question.id, now(), now());
    } else if (fromWrongbook) {
      // 在错题本中重做并答对：标记为已掌握
      db.prepare(`UPDATE wrong_items SET status = 'mastered', updated_at = ? WHERE user_id = ? AND question_id = ?`)
        .run(now(), req.user.id, question.id);
    }
  }

  res.json({
    correct,
    answer: displayAnswer(question),
    analysis: question.analysis,
    difficulty: question.difficulty,
  });
}));

// 换题反馈：用于校对题库
router.post('/question-feedback', (req, res) => {
  const questionId = String(req.body?.questionId || '');
  const reason = String(req.body?.reason || '换题').slice(0, 200);
  if (!getQuestion(questionId)) return res.status(404).json({ error: 'noQuestion', message: '题目不存在' });
  db.prepare('INSERT INTO question_feedback (question_id, reason, created_at) VALUES (?, ?, ?)').run(questionId, reason, now());
  res.json({ ok: true });
});

export default router;
