export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

import { getBranchFilter } from './branch.js';

export async function api(path, { method = 'GET', body } = {}) {
  // The branch picked in the top bar filters lists and the dashboard (the server ignores it elsewhere).
  const branch = method === 'GET' ? getBranchFilter() : '';
  if (branch && !/[?&]branch=/.test(path)) path += `${path.includes('?') ? '&' : '?'}branch=${encodeURIComponent(branch)}`;
  const res = await fetch(`/api${path}`, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth')) window.dispatchEvent(new Event('ws:unauthorized'));
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`);
  }
  return data;
}

api.get = (p) => api(p);
api.post = (p, body = {}) => api(p, { method: 'POST', body });
api.put = (p, body = {}) => api(p, { method: 'PUT', body });
api.del = (p) => api(p, { method: 'DELETE' });
