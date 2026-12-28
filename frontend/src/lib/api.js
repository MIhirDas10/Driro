// One place for every request to the API.

export class ApiError extends Error {
  constructor(status, { code, message, fields, details } = {}) {
    super(message ?? 'Something went wrong. Please try again.');
    this.status = status;
    this.code = code;
    this.fields = fields ?? {};
    this.details = details;
  }
}

// Requests that take unusually long, so the page can explain the wait.
const SLOW_AFTER_MS = 4000;
let slowCount = 0;
const listeners = new Set();
const changeSlow = (by) => {
  slowCount += by;
  listeners.forEach((listener) => listener());
};
export const slowRequests = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  isSlow: () => slowCount > 0,
};

// The hosting service answers for the API while it is still starting.
const gatewayError = (status) =>
  [502, 503, 504].includes(status)
    ? { code: 'STARTING', message: 'The server is starting. Please try again in a moment.' }
    : undefined;

export async function api(path, { method = 'GET', body } = {}) {
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    changeSlow(1);
  }, SLOW_AFTER_MS);

  try {
    const response = await fetch(`/api${path}`, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new ApiError(response.status, data?.error ?? gatewayError(response.status));
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, {
      code: 'OFFLINE',
      message: 'We could not reach the server. Check your internet connection and try again.',
    });
  } finally {
    clearTimeout(timer);
    if (slow) changeSlow(-1);
  }
}

export const post = (path, body = {}) => api(path, { method: 'POST', body });

export function withQuery(path, params) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value));
  return query.size ? `${path}?${query}` : path;
}
