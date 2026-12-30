export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

let onSessionEnd = () => {};
export const setSessionEndHandler = (fn: () => void) => {
  onSessionEnd = fn;
};

const BASE = `${import.meta.env.VITE_API_URL || ''}/api`;

/**
 * The only way the site talks to the server. It resolves only when the server confirms the request,
 * so a screen can never report success for something that wasn't saved.
 */
async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method,
      credentials: 'include',
      headers: { 'X-Requested-With': 'portal', ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    const lost = 'Could not reach the server. Check your internet connection';
    throw new ApiError(method === 'GET' ? `${lost} and try again.` : `${lost}, then reload to see whether the change was saved.`, 0);
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError('The school server is not available right now. Nothing was saved.', response.status);
  }
  const result = await response.json();
  if (response.ok && result.success) return result.data as T;
  if (response.status === 401 && path !== '/auth/login') onSessionEnd();
  throw new ApiError(result.message || 'Something went wrong. Nothing was saved.', response.status);
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = unknown>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T = unknown>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T = unknown>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: <T = unknown>(path: string) => request<T>('DELETE', path),
};
