import { OrganizationStore } from '../types/salary';

const DEFAULT_API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || '';

function apiUrl(path: string): string {
  const base = DEFAULT_API_BASE.replace(/\/$/, '');
  return base ? `${base}${path}` : path;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 1800): Promise<Response> {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(id);
  }
}

export async function checkMongoHealth(): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(apiUrl('/api/health'), { method: 'GET' }, 10000);
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return false;
    const json = (await res.json()) as { mongo?: boolean };
    return json.mongo === true;
  } catch {
    return false;
  }
}

export async function loadStoreFromMongo(): Promise<{ ok: boolean; store: OrganizationStore | null }> {
  try {
    const res = await fetchWithTimeout(apiUrl('/api/store'), { method: 'GET' }, 15000);
    if (!res.ok) return { ok: false, store: null };
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return { ok: false, store: null };
    const json = (await res.json()) as { ok?: boolean; store?: OrganizationStore | null };
    return { ok: json.ok !== false, store: json.store ?? null };
  } catch {
    return { ok: false, store: null };
  }
}

export async function saveStoreToMongo(store: OrganizationStore): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/store'),
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store }),
      },
      20000
    );
    if (res.status === 413) {
      return { ok: false, error: 'Backup/photos exceed Vercel 4.5 MB limit. Compress or remove oversized images.' };
    }
    if (!res.ok) {
      let detail = 'Could not sync changes to MongoDB right now.';
      try {
        const json = (await res.json()) as { error?: string };
        if (json.error) detail = json.error;
      } catch {
        // ignore parse error
      }
      return { ok: false, error: detail };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'MongoDB sync timed out — changes remain saved locally.' };
  }
}

export async function authRegisterRemote(
  email: string,
  password: string,
  name: string
): Promise<{ ok: boolean; error?: string; localFallback?: boolean }> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/auth/register'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, name }),
      },
      5000
    );
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, localFallback: true };
    }
    const json = (await res.json()) as { ok?: boolean; error?: string; localFallback?: boolean };
    return { ok: !!res.ok && !!json.ok, error: json.error, localFallback: json.localFallback };
  } catch {
    return { ok: false, localFallback: true };
  }
}

export async function authLoginRemote(
  email: string,
  password: string
): Promise<{ ok: boolean; user?: { email: string; name: string }; error?: string; localFallback?: boolean }> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/auth/login'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      },
      5000
    );
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, localFallback: true };
    }
    const json = (await res.json()) as {
      ok?: boolean;
      user?: { email: string; name: string };
      error?: string;
      localFallback?: boolean;
    };
    return { ok: !!res.ok && !!json.ok, user: json.user, error: json.error, localFallback: json.localFallback };
  } catch {
    return { ok: false, localFallback: true };
  }
}

export async function authRequestResetOtp(
  email: string
): Promise<{ ok: boolean; message?: string; resetToken?: string; error?: string; offline?: boolean }> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/auth/forgot-password'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      },
      10000
    );
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      if (res.status === 404) {
        return {
          ok: false,
          offline: true,
          error: 'Email API route (/api/auth/forgot-password) was not found. Redeploy with the latest /api folder and vercel.json.',
        };
      }
      return { ok: false, offline: true, error: 'Email server is unavailable right now.' };
    }
    const json = (await res.json()) as {
      ok?: boolean;
      message?: string;
      resetToken?: string;
      error?: string;
    };
    return {
      ok: !!res.ok && !!json.ok,
      message: json.message,
      resetToken: json.resetToken,
      error: json.error || (!res.ok ? 'Could not send verification email.' : undefined),
    };
  } catch {
    return { ok: false, offline: true, error: 'Cannot reach email server. Make sure you are online.' };
  }
}

export async function authResetWithOtp(
  email: string,
  otp: string,
  newPassword: string,
  resetToken?: string
): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/auth/reset-password'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp, newPassword, resetToken }),
      },
      8000
    );
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      if (res.status === 404) {
        return {
          ok: false,
          offline: true,
          error: 'Reset API route (/api/auth/reset-password) was not found. Redeploy with the latest /api folder and vercel.json.',
        };
      }
      return { ok: false, offline: true, error: 'Password reset server is unavailable.' };
    }
    const json = (await res.json()) as { ok?: boolean; error?: string };
    return {
      ok: !!res.ok && !!json.ok,
      error: json.error || (!res.ok ? 'Could not verify code.' : undefined),
    };
  } catch {
    return { ok: false, offline: true, error: 'Cannot reach server to verify code. Check your connection.' };
  }
}
