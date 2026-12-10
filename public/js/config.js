window.CODEFLOW_CONFIG = {
  demoMode: false,
  apiBase: '',
  credentials: 'include',
  pollIntervalMs: 1500,
  pollTimeoutMs: 240000,
  requestTimeoutMs: 15000,
  endpoints: {
    languages: '/api/languages', compile: '/api/compile', submissions: '/api/submissions',
    submission: id => `/api/submissions/${encodeURIComponent(id)}`,
    snippets: '/api/snippets', snippet: id => `/api/snippets/${encodeURIComponent(id)}`,
    share: id => `/api/snippets/${encodeURIComponent(id)}/share`,
    shared: token => `/api/share/${encodeURIComponent(token)}`,
    login: '/api/auth/login', register: '/api/auth/register', logout: '/api/auth/logout', me: '/api/auth/me'
  }
};
