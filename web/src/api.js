// 接口调用：自动带上登录凭证，把服务端的错误信息原样抛给页面
const TOKEN_KEY = 'learning-assistant-token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
};

// 登录状态失效时通知页面（例如登录凭证已过期）
let unauthorizedHandler = null;
export const on401 = (fn) => {
  unauthorizedHandler = fn;
  return () => {
    if (unauthorizedHandler === fn) unauthorizedHandler = null;
  };
};

async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    if (res.status === 401) unauthorizedHandler?.();
    const err = new Error(data.message || '请求失败，请稍后重试');
    err.code = data.error;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  meta: () => request('/meta'),
  me: () => request('/auth/me'),
  login: (phone, guardianConfirmed) => request('/auth/login', { method: 'POST', body: { phone, guardianConfirmed } }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  deleteAccount: () => request('/account', { method: 'DELETE' }),
  hints: (scope, text) => request('/hints', { method: 'POST', body: { scope, text } }),
  draw: (body) => request('/questions/draw', { method: 'POST', body }),
  submit: (body) => request('/answers', { method: 'POST', body }),
  feedback: (questionId, reason) => request('/question-feedback', { method: 'POST', body: { questionId, reason } }),
  wrongbook: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));
    return request(`/wrongbook?${qs}`);
  },
  removeWrong: (questionId) => request(`/wrongbook/${encodeURIComponent(questionId)}`, { method: 'DELETE' }),
};
