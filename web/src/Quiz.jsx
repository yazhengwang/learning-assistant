import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const DEFAULT_DIFFICULTY = 3; // 默认难度：中等
const OK_LINES = ['答对了，真棒！', '完全正确，继续保持！', '太棒了，一次就答对了！'];
const BAD_LINES = ['别灰心，看看解析，下一次一定行！', '没关系，弄懂解析就是进步！', '这道题有点难，看看解析再试一次吧！'];

// 把用户的作答显示成文字
function userAnswerText(q, answer) {
  if (q.type === 'judge') return answer === true ? '正确' : '错误';
  if (q.type === 'choice') {
    const option = q.options.find((o) => o.key === answer);
    return option ? `${option.key}. ${option.text}` : '';
  }
  return String(answer);
}

// 结果图形：答对是绿色圆圈加对勾，答错是红色圆圈加叉号
function ResultIcon({ correct }) {
  return (
    <svg className="result-icon" viewBox="0 0 64 64" role="img" aria-label={correct ? '答对了' : '答错了'}>
      <circle cx="32" cy="32" r="30" fill={correct ? '#23a55a' : '#f54a45'} />
      {correct ? (
        <path d="M19 33l9 9 17-19" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M22 22l20 20M42 22L22 42" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      )}
    </svg>
  );
}

function AnswerInput({ q, value, onChange }) {
  if (q.type === 'choice') {
    return (
      <div className="options">
        {q.options.map((o) => (
          <button
            key={o.key}
            type="button"
            className={`option ${value === o.key ? 'selected' : ''}`}
            onClick={() => onChange(o.key)}
          >
            {o.key}. {o.text}
          </button>
        ))}
      </div>
    );
  }
  if (q.type === 'judge') {
    return (
      <div className="options two">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            className={`option ${value === v ? 'selected' : ''}`}
            onClick={() => onChange(v)}
          >
            {v ? '正确' : '错误'}
          </button>
        ))}
      </div>
    );
  }
  return (
    <input
      className="input"
      value={value ?? ''}
      placeholder="在这里填写答案"
      onChange={(e) => onChange(e.target.value)}
      autoComplete="off"
    />
  );
}

/**
 * 答题页。
 * session.mode：unit / point / custom / term / redo
 * 学期测试（term）一次取一组题，逐题作答，全部答完后给总分；其他模式每次一道题。
 */
export function Quiz({ session, meta, unitNames, notify, onExit }) {
  const isGroup = session.mode === 'term';
  const isRedo = session.mode === 'redo';
  const { difficulty: fixedDifficulty, ...baseCond } = session.cond;
  // 提示词指定了难度范围时，按该范围出题；用户手动调整难度后不再使用
  const initialRange = Array.isArray(fixedDifficulty) ? fixedDifficulty : null;
  const [range, setRange] = useState(initialRange);
  const doneIds = useRef(new Set()); // 本次练习中已经出过的题

  const [group, setGroup] = useState([]); // 学期测试的一组题
  const [index, setIndex] = useState(0);
  const [difficulty, setDifficulty] = useState(() => (Number.isInteger(fixedDifficulty) ? fixedDifficulty : DEFAULT_DIFFICULTY));
  const [status, setStatus] = useState('loading'); // loading | answer | result | summary
  const [q, setQ] = useState(null);
  const [answer, setAnswer] = useState(undefined);
  const [result, setResult] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [streak, setStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);

  const difficultyName = (level) => meta.difficultyNames[level - 1] || '';

  const show = (question) => {
    setQ(question);
    setAnswer(undefined);
    setResult(null);
    setStatus('answer');
  };

  const fail = (e) => {
    notify(e.message || '出题失败，请稍后重试');
    onExit();
  };

  // 取一道题。isRedo 时每次重做同一道题，不排除做过的题
  const loadNext = async (level) => {
    setStatus('loading');
    setNote('');
    try {
      const cond = isGroup || range || isRedo
        ? { ...baseCond, ...(range ? { difficulty: range } : {}) }
        : { ...baseCond, difficulty: level };
      const exclude = isRedo ? [] : [...doneIds.current];
      const res = await api.draw({ scope: session.scope, cond, count: 1, exclude });
      doneIds.current.add(res.questions[0].id);
      if (res.repeated) setNote('这个条件下的题已经做过一遍了，继续练习会重复出现。');
      else if (res.adjusted) setNote(`这个难度下暂无题目，已为你换成${difficultyName(res.questions[0].difficulty)}难度的题。`);
      show(res.questions[0]);
    } catch (e) {
      fail(e);
    }
  };

  // 学期测试：一次取 count 道题
  const loadGroup = async () => {
    setStatus('loading');
    setNote('');
    try {
      const res = await api.draw({ scope: session.scope, cond: baseCond, count: session.count });
      setGroup(res.questions);
      setIndex(0);
      setCorrectCount(0);
      setStreak(0);
      show(res.questions[0]);
    } catch (e) {
      fail(e);
    }
  };

  useEffect(() => {
    if (isGroup) loadGroup();
    else loadNext(difficulty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    const filled = q.type === 'judge' ? answer !== undefined : answer !== undefined && String(answer).trim() !== '';
    if (!filled) return notify('请先作答');
    setBusy(true);
    try {
      const res = await api.submit({ questionId: q.id, answer, mode: session.mode, difficulty: q.difficulty, fromWrongbook: isRedo });
      setResult(res);
      setStatus('result');
      if (res.correct) {
        setStreak((n) => n + 1);
        setCorrectCount((n) => n + 1);
      } else {
        setStreak(0);
      }
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  const swap = async () => {
    // 换题：记录反馈后取另一道题
    api.feedback(q.id, '用户换题').catch(() => {});
    loadNext(isGroup ? difficulty : difficulty);
  };

  const changeDifficulty = (delta) => {
    const base = Number.isInteger(q?.difficulty) ? q.difficulty : difficulty;
    const next = Math.min(5, Math.max(1, base + delta));
    if (next === base) {
      notify(delta > 0 ? '已经是最高难度了' : '已经是最低难度了');
      return;
    }
    setRange(null);
    setDifficulty(next);
    loadNext(next);
  };

  const nextInGroup = () => {
    if (index + 1 >= group.length) {
      setStatus('summary');
      return;
    }
    setIndex(index + 1);
    show(group[index + 1]);
  };

  const top = (
    <div className="quiz-top">
      <button className="link" onClick={onExit}>返回</button>
      <span className="muted">{isGroup ? `第 ${Math.min(index + 1, group.length)} / ${group.length} 题` : session.label}</span>
      <span className="muted">{q && status !== 'summary' ? `难度：${difficultyName(q.difficulty)}` : ''}</span>
    </div>
  );

  if (status === 'loading') return <section className="quiz">{top}<div className="empty">正在出题…</div></section>;

  if (status === 'summary') {
    const total = group.length;
    const score = total ? Math.round((correctCount / total) * 100) : 0;
    const comment = score === 100 ? '全部答对，太厉害了！'
      : score >= 80 ? '表现得不错，继续保持！'
        : score >= 60 ? '已经掌握了不少内容，再练一练会更棒！'
          : '别灰心，看看错题的解析，再练一次一定更好！';
    return (
      <section className="quiz">
        {top}
        <div className="card summary">
          <div className="score">{score}</div>
          <div className="muted">本次得分（答对 {correctCount} / {total} 题）</div>
          <p className="encourage">{comment}</p>
          <button className="btn primary block" onClick={loadGroup}>再来一组</button>
          <button className="btn block" onClick={onExit}>返回重新选择</button>
        </div>
      </section>
    );
  }

  if (status === 'answer' && q) {
    const filled = q.type === 'judge' ? answer !== undefined : answer !== undefined && String(answer).trim() !== '';
    return (
      <section className="quiz">
        {top}
        {note && <div className="note">{note}</div>}
        <div className="card question">
          <div className="q-meta">{meta.typeNames[q.type]} · 第 {q.unit} 单元 {unitNames[q.unit] || ''}</div>
          <p className="q-stem">{q.stem}</p>
          <AnswerInput q={q} value={answer} onChange={setAnswer} />
          <button className="btn primary block" onClick={submit} disabled={!filled || busy}>
            {busy ? '正在判分…' : '提交答案'}
          </button>
          {!isGroup && !isRedo && (
            <button className="link center" onClick={swap}>换一题</button>
          )}
        </div>
      </section>
    );
  }

  if (status === 'result' && q && result) {
    const lines = result.correct ? OK_LINES : BAD_LINES;
    return (
      <section className="quiz">
        {top}
        <div className="card result">
          <div className="result-head">
            <ResultIcon correct={result.correct} />
            <div className={`result-title ${result.correct ? 'ok' : 'bad'}`}>{result.correct ? '答对了' : '答错了'}</div>
            {result.correct && streak >= 3 && (
              <div className="stars" aria-label={`连续答对 ${streak} 题`}>
                {Array.from({ length: Math.min(streak, 5) }, (_, i) => (
                  <svg key={i} viewBox="0 0 24 24" className="star">
                    <path d="M12 2.5l2.9 5.9 6.5 0.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5-4.7-4.6 6.5-0.9z" />
                  </svg>
                ))}
              </div>
            )}
            <p className="encourage">{result.correct && streak >= 3
              ? `连续答对 ${streak} 题，太厉害了！`
              : lines[Math.abs(q.id.length + streak) % lines.length]}</p>
          </div>
          {!result.correct && (
            <p className="answer-line">你的答案：{userAnswerText(q, answer)}</p>
          )}
          <p className="answer-line">正确答案：<b>{result.answer}</b></p>
          <div className="analysis">
            <div className="analysis-title">解析</div>
            <p>{result.analysis}</p>
          </div>

          {isGroup ? (
            <button className="btn primary block" onClick={nextInGroup}>
              {index + 1 >= group.length ? '查看总分' : '下一题'}
            </button>
          ) : isRedo ? (
            <>
              <button className="btn primary block" onClick={() => loadNext(difficulty)}>再练一次</button>
              <button className="btn block" onClick={onExit}>返回错题本</button>
            </>
          ) : (
            <>
              <button className="btn primary block" onClick={() => loadNext(difficulty)}>再来一题</button>
              <div className="result-actions">
                <button className="btn" onClick={() => changeDifficulty(1)}>加点难度</button>
                <button className="btn" onClick={() => changeDifficulty(-1)}>减少难度</button>
              </div>
              <button className="btn block" onClick={onExit}>返回重新选择</button>
            </>
          )}
        </div>
      </section>
    );
  }

  return <section className="quiz">{top}<div className="empty">正在出题…</div></section>;
}
