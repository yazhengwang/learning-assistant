// 服务入口
import fs from 'node:fs';
import express from 'express';
import { PORT, WEB_DIST, LLM } from './config.js';
import { publicMeta } from './bank.js';
import learnRoutes from './routes/learn.js';
import userRoutes from './routes/user.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api', learnRoutes);
app.use('/api', userRoutes);

// 接口出错时的统一处理
app.use('/api', (req, res) => res.status(404).json({ error: 'notFound', message: '接口不存在' }));

// 已构建前端时，同时托管页面
if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    return res.sendFile(`${WEB_DIST}/index.html`);
  });
}

app.listen(PORT, () => {
  const scopes = publicMeta().scopes.map((s) => `${s.grade}${s.subject}${s.book}${s.term}（${s.units.reduce((n, u) => n + u.count, 0)} 题）`);
  console.log(`学习助手已启动：http://localhost:${PORT}`);
  console.log(`已加载题库：${scopes.join('；')}`);
  console.log(LLM.baseUrl && LLM.apiKey && LLM.model ? '提示文案：大模型 + 关键词匹配' : '提示文案：未配置大模型，使用关键词匹配');
});
