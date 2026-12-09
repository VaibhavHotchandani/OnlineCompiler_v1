window.CODEFLOW_CONFIG = {
  demoMode: true,
  apiBase: '',
  credentials: 'include',
  pollIntervalMs: 1000,
  pollTimeoutMs: 120000,
  requestTimeoutMs: 15000,
  endpoints: {
    compile: '/api/compile', submissions: '/api/submissions',
    submission: id => `/api/submissions/${encodeURIComponent(id)}`,
    snippets: '/api/snippets', snippet: id => `/api/snippets/${encodeURIComponent(id)}`,
    share: id => `/api/snippets/${encodeURIComponent(id)}/share`,
    shared: token => `/api/share/${encodeURIComponent(token)}`,
    login: '/api/auth/login', register: '/api/auth/register', logout: '/api/auth/logout', me: '/api/auth/me'
  }
};
