import { useEffect, useState } from 'react';
import { api } from './api.js';

function answerText(q) {
  const first = q.answers[0];
  if (q.type === 'judge') return first ? '正确' : '错误';
  if (q.type === 'choice') {
    const option = q.options.find((o) => o.key === first);
    return option ? `${option.key}. ${option.text}` : first;
  }
  return first;
}

// 错题本：答错的题自动收录，可以筛选、重做、移出
export function Wrongbook({ meta, unitNames, notify, onBack, onRedo }) {
  const [items, setItems] = useState(null);
  const [unit, setUnit] = useState('');
  const [status, setStatus] = useState('');

  const load = async () => {
    try {
      const res = await api.wrongbook();
      setItems(res.items);
    } catch (e) {
      notify(e.message);
      setItems([]);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remove = async (questionId) => {
    try {
      await api.removeWrong(questionId);
      setItems((list) => list.filter((it) => it.question.id !== questionId));
      notify('已移出错题本');
    } catch (e) {
      notify(e.message);
    }
  };

  const units = [...new Set((items || []).map((it) => it.question.unit))].sort((a, b) => a - b);
  const shown = (items || []).filter((it) => (!unit || String(it.question.unit) === unit) && (!status || it.status === status));

  return (
    <section>
      <div className="page-head">
        <button className="link" onClick={onBack}>返回</button>
        <h2 className="page-title">错题本</h2>
        <span className="page-head-space" />
      </div>
      {items === null ? (
        <div className="empty">正在加载…</div>
      ) : items.length === 0 ? (
        <div className="empty">错题本里还没有题目。登录后答错的题会自动收进来。</div>
      ) : (
        <>
          <div className="filters">
            <select value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="">全部单元</option>
              {units.map((u) => <option key={u} value={u}>第 {u} 单元 {unitNames[u] || ''}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">全部状态</option>
              <option value="learning">未掌握</option>
              <option value="mastered">已掌握</option>
            </select>
          </div>
          {shown.length === 0 && <div className="empty">没有符合筛选条件的错题。</div>}
          {shown.map((it) => {
            const q = it.question;
            return (
              <div key={q.id} className="card wrong-item">
                <div className="q-meta">
                  {meta.typeNames[q.type]} · 第 {q.unit} 单元 {unitNames[q.unit] || ''}
                  <span className={`tag ${it.status}`}>{it.status === 'mastered' ? '已掌握' : '未掌握'}</span>
                </div>
                <p className="q-stem small">{q.stem}</p>
                <div className="muted small-text">答错 {it.wrongCount} 次</div>
                <details>
                  <summary>查看答案与解析</summary>
                  <p>正确答案：<b>{answerText(q)}</b></p>
                  <p>{q.analysis}</p>
                </details>
                <div className="wrong-actions">
                  <button className="btn small primary" onClick={() => onRedo(q.id)}>重做</button>
                  <button className="link" onClick={() => remove(q.id)}>移出错题本</button>
                </div>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
