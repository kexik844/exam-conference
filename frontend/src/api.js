export class ApiError extends Error {
  constructor(status, data = {}, retryAfter) {
    super(data.detail || 'Запрос не выполнен. Попробуйте ещё раз.');
    this.status = status;
    this.retryAfter = Number(data.retry_after ?? retryAfter);
    this.fields = Object.fromEntries(
      Object.entries(data).filter(([, value]) => Array.isArray(value)),
    );
  }
}

export async function api(path, { body, token, csrfToken, signal, method = body ? 'POST' : 'GET' } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (csrfToken) headers['X-CSRFToken'] = csrfToken;

  const timeout = AbortSignal.timeout(12000);
  const response = await fetch(`/api${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(response.status, data, response.headers.get('Retry-After'));
  return data;
}

export async function sessionRequest(path, body) {
  const { csrfToken } = await api('/csrf/');
  return api(path, { body, csrfToken, method: 'POST' });
}
