/**
 * The Coverage server the app talks to: the same one as the website. EXPO_PUBLIC_API_URL points it at a local
 * `next start` while developing (e.g. http://127.0.0.1:3100).
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || "https://banker-dashboard-three.vercel.app").replace(/\/+$/, "");
export const WEBSITE = API_URL;

let token: string | null = null;
export const setApiToken = (t: string | null) => {
  token = t;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A call to the server with this phone's session (a header, never a cookie). Errors carry the server's own words. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: { "content-type": "application/json", ...(token ? { "x-coverage-session": token } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach Coverage. Check your connection and try again.");
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || `Coverage answered ${res.status}.`);
  return data as T;
}
