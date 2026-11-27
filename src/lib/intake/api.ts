// Calls to the intake API: the local server (npm run proxy) or, on the hosted app, the Netlify functions, which need the
// signed-in member's token. Local mode has no token and the local server needs none.
const base = () => ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_INTAKE_API ?? '').replace(/\/$/, '');

export async function api(path: string, init: RequestInit = {}, f: typeof fetch = fetch): Promise<Response> {
  const { accessToken } = await import('../../data/cloud');
  const token = await accessToken();
  return f(base() + path, token ? { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` } } : init);
}
