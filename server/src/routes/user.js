// 用户相关接口：登录、退出、注销、学习记录、错题本
import { Router } from 'express';
import { db, now } from '../db.js';
import {
  attachUser, requireUser, isValidPhone, loginOrRegister, logout, deleteAccount, loginRateLimit,
} from '../auth.js';
import { getQuestion } from '../bank.js';
import { displayAnswer, displayUserAnswer } from '../judge.js';

const router = Router();

router.get('/auth/me', attachUser, (req, res) => {
  res.json({ user: req.user ? { id: req.user.id, phoneMasked: req.user.phoneMasked } : null });
});

router.post('/auth/login', loginRateLimit, (req, res) => {
  const phone = String(req.body?.phone || '').replace(/\D/g, '');
  if (!isValidPhone(phone)) return res.status(400).json({ error: 'badPhone', message: '请输入正确的 11 位手机号' });
  const result = loginOrRegister(phone, Boolean(req.body?.guardianConfirmed));
  if (result.needGuardianConfirm) {
    return res.status(409).json({ error: 'needGuardianConfirm', message: '首次使用需要监护人确认' });
  }
  res.json({ token: result.user.token, user: { id: result.user.id, phoneMasked: result.user.phoneMasked } });
});

router.post('/auth/logout', attachUser, (req, res) => {
  logout(req);
  res.json({ ok: true });
});

router.delete('/account', attachUser, requireUser, (req, res) => {
  deleteAccount(req.user.id);
  res.json({ ok: true });
});

// 学习记录：最新的在前面
router.get('/records', attachUser, requireUser, (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = 20;
  const offset = (page - 1) * pageSize;
  const total = db.prepare('SELECT COUNT(*) AS n FROM answer_records WHERE user_id = ?').get(req.user.id).n;
  const rows = db.prepare(`SELECT question_id, user_answer, is_correct, mode, difficulty, created_at
    FROM answer_records WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?`).all(req.user.id, pageSize, offset);
  res.json({
    total,
    items: rows.map((r) => {
      const q = getQuestion(r.question_id);
      return {
        questionId: r.question_id,
        stem: q?.stem || '',
        correct: Boolean(r.is_correct),
        userAnswer: q ? displayUserAnswer(q, r.user_answer === 'true' || r.user_answer === 'false' ? r.user_answer === 'true' : r.user_answer) : r.user_answer,
        answer: q ? displayAnswer(q) : '',
        mode: r.mode,
        difficulty: r.difficulty,
        createdAt: r.created_at,
      };
    }),
  });
});

// 错题本：可按单元、知识点筛选
router.get('/wrongbook', attachUser, requireUser, (req, res) => {
  const unit = Number(req.query.unit) || undefined;
  const point = req.query.point ? String(req.query.point) : undefined;
  const rows = db.prepare(`SELECT question_id, wrong_count, status, updated_at FROM wrong_items
    WHERE user_id = ? ORDER BY updated_at DESC`).all(req.user.id);
  const items = rows
    .map((r) => {
      const q = getQuestion(r.question_id);
      if (!q) return null;
      return {
        question: q,
        wrongCount: r.wrong_count,
        status: r.status,
        updatedAt: r.updated_at,
      };
    })
    .filter((item) => item && (!unit || item.question.unit === unit)
      && (!point || item.question.points.includes(point)));
  res.json({ items });
});

// 移出错题本
router.delete('/wrongbook/:questionId', attachUser, requireUser, (req, res) => {
  db.prepare('DELETE FROM wrong_items WHERE user_id = ? AND question_id = ?').run(req.user.id, req.params.questionId);
  res.json({ ok: true });
});

export default router;
