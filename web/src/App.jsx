import { useEffect, useRef, useState } from 'react';
import { api, getToken, setToken, on401 } from './api.js';
import { Quiz } from './Quiz.jsx';
import { Wrongbook } from './Wrongbook.jsx';

const SCOPE_KEY = 'learning-assistant-scope';
const sameScope = (a, b) => a.grade === b.grade && a.subject === b.subject && a.book === b.book;

export default function App() {
  const [meta, setMeta] = useState(null);
  const [scope, setScope] = useState(null); // { grade, subject, book }
  const [user, setUser] = useState(null);
  const [screen, setScreen] = useState('home'); // home | custom | picker | quiz | wrongbook
  const [picker, setPicker] = useState('unit'); // unit | point
  const [session, setSession] = useState(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(0);

  const notify = (text) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  };

  // 首次打开：读取学习范围选项和登录状态
  useEffect(() => {
    api.meta().then((data) => {
      setMeta(data);
      const saved = JSON.parse(localStorage.getItem(SCOPE_KEY) || 'null');
      const initial = (saved && data.scopes.find((s) => sameScope(s, saved))) || data.scopes[0];
      setScope({ grade: initial.grade, subject: initial.subject, book: initial.book });
    }).catch(() => notify('加载失败，请刷新页面'));
    if (getToken()) api.me().then((r) => setUser(r.user)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 登录失效时回到未登录状态
  useEffect(() => on401(() => {
    setUser(null);
    setToken(null);
    notify('登录已失效，请重新登录');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  const changeScope = (next) => {
    setScope({ grade: next.grade, subject: next.subject, book: next.book });
    localStorage.setItem(SCOPE_KEY, JSON.stringify(next));
    setScreen('home');
  };

  const scopeInfo = meta && scope ? meta.scopes.find((s) => sameScope(s, scope)) : null;
  const unitNames = Object.fromEntries((scopeInfo?.units || []).map((u) => [u.id, u.name]));

  const startQuiz = ({ mode, label, cond, count }) => {
    setSession({ scope, mode, label, cond: cond || {}, count: count || 1 });
    setScreen('quiz');
  };

  const goHome = () => {
    setSession(null);
    setScreen('home');
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // 退出失败也按已退出处理
    }
    setToken(null);
    setUser(null);
    if (screen === 'wrongbook') goHome();
    notify('已退出登录');
  };

  if (!meta || !scopeInfo) return <div className="page-loading">正在加载…</div>;

  return (
    <div className="app">
      <header className="header">
        <div className="header-row">
          <button className="brand" onClick={goHome}>学习助手</button>
          <div className="header-actions">
            <button
              className="link"
              onClick={() => (user ? setScreen('wrongbook') : (setLoginOpen(true), notify('请先登录')))}
            >
              错题本
            </button>
            {user ? (
              <button className="link" onClick={handleLogout}>{user.phoneMasked}　退出</button>
            ) : (
              <button className="btn small primary" onClick={() => setLoginOpen(true)}>登录</button>
            )}
          </div>
        </div>
        <ScopeBar meta={meta} scope={scope} onChange={changeScope} />
      </header>

      <main>
        {screen === 'home' && (
          <Home
            meta={meta}
            onCustom={() => setScreen('custom')}
            onPickUnit={() => (setPicker('unit'), setScreen('picker'))}
            onPickPoint={() => (setPicker('point'), setScreen('picker'))}
            onStart={startQuiz}
          />
        )}
        {screen === 'custom' && (
          <Custom scope={scope} onPick={(hint) => startQuiz({ mode: 'custom', label: hint.text, cond: hint.cond })} notify={notify} />
        )}
        {screen === 'picker' && (
          <Picker kind={picker} scopeInfo={scopeInfo} onBack={() => setScreen('home')} onPick={(cond, label) => startQuiz({ mode: picker, label, cond })} />
        )}
        {screen === 'quiz' && session && (
          <Quiz session={session} meta={meta} unitNames={unitNames} notify={notify} onExit={goHome} />
        )}
        {screen === 'wrongbook' && user && (
          <Wrongbook
            meta={meta}
            unitNames={unitNames}
            notify={notify}
            onBack={goHome}
            onRedo={(questionId) => startQuiz({ mode: 'redo', label: '错题重做', cond: { ids: [questionId] } })}
          />
        )}
      </main>

      {loginOpen && (
        <LoginDialog
          onClose={() => setLoginOpen(false)}
          notify={notify}
          onLogin={(nextUser, token) => {
            setToken(token);
            setUser(nextUser);
            setLoginOpen(false);
            notify('登录成功');
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function ScopeBar({ meta, scope, onChange }) {
  const list = meta.scopes;
  const grades = [...new Set(list.map((s) => s.grade))];
  const subjects = [...new Set(list.filter((s) => s.grade === scope.grade).map((s) => s.subject))];
  const books = list.filter((s) => s.grade === scope.grade && s.subject === scope.subject).map((s) => s.book);
  const change = (field, value) => {
    const wanted = { ...scope, [field]: value };
    const next = list.find((s) => sameScope(s, wanted))
      || list.find((s) => s.grade === wanted.grade && s.subject === wanted.subject)
      || list.find((s) => s.grade === wanted.grade)
      || list[0];
    onChange(next);
  };
  const select = (label, field, options) => (
    <label className="scope-item">
      <span>{label}</span>
      <select value={scope[field]} onChange={(e) => change(field, e.target.value)}>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
  return (
    <div className="scope-bar">
      {select('年级', 'grade', grades)}
      {select('学科', 'subject', subjects)}
      {select('教材', 'book', books)}
    </div>
  );
}

function Home({ meta, onCustom, onPickUnit, onPickPoint, onStart }) {
  const modes = [
    { key: 'custom', name: '自定义要求', desc: '输入你想考察的内容', action: onCustom },
    { key: 'unit', name: '按单元练习', desc: '选择教材单元', action: onPickUnit },
    { key: 'term', name: '学期综合测试', desc: '全册 10 题，答完给总分', action: () => onStart({ mode: 'term', label: '学期综合测试', count: 10 }) },
    { key: 'point', name: '知识点强化', desc: '选择一个知识点专项练习', action: onPickPoint },
  ];
  return (
    <section>
      <h2 className="page-title">今天想练点什么？</h2>
      <div className="modes">
        {modes.map((m) => (
          <button key={m.key} className="mode-card" onClick={m.action}>
            <span className="mode-name">{m.name}</span>
            <span className="mode-desc">{m.desc}</span>
          </button>
        ))}
      </div>
      <h3 className="section-title">常用提示词</h3>
      <div className="chips">
        {meta.commonHints.map((h) => (
          <button key={h.text} className="chip" onClick={() => onStart({ mode: 'custom', label: h.text, cond: h.cond })}>
            {h.text}
          </button>
        ))}
      </div>
    </section>
  );
}

function Custom({ scope, onPick, notify }) {
  const [text, setText] = useState('');
  const [hints, setHints] = useState(null);
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    const content = text.trim();
    if (content.length < 1) return notify('请输入考察要求');
    if (content.length > 200) return notify('考察要求最多 200 字');
    setLoading(true);
    try {
      const result = await api.hints(scope, content);
      setHints(result.hints);
      if (!result.hints.length) notify('没有生成提示，请换个说法试试');
    } catch (e) {
      notify(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section>
      <h2 className="page-title">输入考察要求</h2>
      <textarea
        className="textarea"
        value={text}
        maxLength={200}
        placeholder="例如：出几道亿以内数读写的选择题，简单一点"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="custom-actions">
        <span className="muted">{text.length}/200</span>
        <button className="btn primary" onClick={generate} disabled={loading}>
          {loading ? '正在生成…' : '生成提示'}
        </button>
      </div>
      {hints && hints.length > 0 && (
        <>
          <h3 className="section-title">选择一条提示出题</h3>
          <div className="hint-list">
            {hints.map((h) => (
              <button key={h.text} className="hint" onClick={() => onPick(h)}>
                {h.text}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function Picker({ kind, scopeInfo, onBack, onPick }) {
  const [keyword, setKeyword] = useState('');
  const word = keyword.trim();
  if (kind === 'unit') {
    return (
      <section>
        <PageHead title="按单元练习" onBack={onBack} />
        <div className="list">
          {scopeInfo.units.map((u) => (
            <button
              key={u.id}
              className="row"
              disabled={!u.count}
              onClick={() => onPick({ unit: u.id }, `第 ${u.id} 单元　${u.name}`)}
            >
              <span>第 {u.id} 单元　{u.name}</span>
              <span className="muted">{u.count ? `${u.count} 题` : '暂无题目'}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }
  return (
    <section>
      <PageHead title="知识点强化" onBack={onBack} />
      <input className="input" placeholder="搜索知识点" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
      {scopeInfo.units.map((u) => {
        const points = u.points.filter((p) => !word || p.name.includes(word) || (p.keywords || []).some((k) => k.includes(word)));
        if (!points.length) return null;
        return (
          <div key={u.id} className="group">
            <h3 className="section-title">第 {u.id} 单元　{u.name}</h3>
            <div className="chips">
              {points.map((p) => (
                <button key={p.name} className="chip" disabled={!p.count} onClick={() => onPick({ points: [p.name] }, p.name)}>
                  {p.name}{p.count ? ` · ${p.count} 题` : ''}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function PageHead({ title, onBack }) {
  return (
    <div className="page-head">
      <button className="link" onClick={onBack}>返回</button>
      <h2 className="page-title">{title}</h2>
      <span className="page-head-space" />
    </div>
  );
}

function LoginDialog({ onClose, notify, onLogin }) {
  const [phone, setPhone] = useState('');
  const [agree, setAgree] = useState(false);
  const [needConfirm, setNeedConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  const digits = phone.replace(/\D/g, '').slice(0, 11);
  const submit = async () => {
    if (!/^1\d{10}$/.test(digits)) return notify('请输入正确的 11 位手机号');
    if (needConfirm && !agree) return notify('请先阅读并勾选同意');
    setLoading(true);
    try {
      const result = await api.login(digits, agree);
      onLogin(result.user, result.token);
    } catch (e) {
      if (e.code === 'needGuardianConfirm') setNeedConfirm(true);
      else notify(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dialog-mask" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2 className="page-title">手机号登录</h2>
        <p className="muted">输入手机号即可登录，首次使用会自动注册，不发送短信。</p>
        <input
          className="input"
          type="tel"
          inputMode="numeric"
          maxLength={11}
          placeholder="请输入 11 位手机号"
          value={phone}
          onChange={(e) => { setPhone(e.target.value); setNeedConfirm(false); setAgree(false); }}
        />
        {needConfirm && (
          <label className="agree">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>已阅读并同意用户协议、隐私政策和儿童个人信息处理规则，并确认我是家长或已获得监护人同意。</span>
          </label>
        )}
        <button className="btn primary block" onClick={submit} disabled={loading}>
          {loading ? '正在登录…' : needConfirm ? '同意并注册' : '登录'}
        </button>
      </div>
    </div>
  );
}
