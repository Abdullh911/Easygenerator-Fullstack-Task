export interface User {
  id: string;
  name: string;
  email: string;
}

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Authentication request failed (${status})`);
  }
}

async function request<T>(route: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/auth/${route}`, options);
  if (!response.ok) throw new ApiError(response.status);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function post<T>(route: string, data?: Record<string, string>) {
  return request<T>(route, {
    method: 'POST',
    headers: data && { 'Content-Type': 'application/json' },
    body: data && JSON.stringify(data),
  });
}

export const auth = {
  signup: (data: { name: string; email: string; password: string }) => post<{ user: User }>('signup', data),
  signin: (data: { email: string; password: string }) => post<{ user: User }>('signin', data),
  me: (signal: AbortSignal) => request<{ user: User }>('me', { signal }),
  logout: () => post<void>('logout'),
};
