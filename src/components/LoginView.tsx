import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  UserPlus,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import {
  authRegisterRemote,
  authLoginRemote,
  authRequestResetOtp,
  authResetWithOtp,
  checkMongoHealth,
} from '../utils/mongoSync';

const AUTH_USERS_KEY = 'svj_jayam_local_users_v1';
const AUTH_SESSION_KEY = 'svj_jayam_auth_session_v1';

interface LocalUser {
  email: string;
  salt: string;
  passwordHash: string;
  name: string;
}

export interface AuthSession {
  email: string;
  name: string;
  mode: 'local' | 'mongodb' | 'guest';
  signedInAt: string;
}

function bytesToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPassword(password: string, salt: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const enc = new TextEncoder();
    const data = enc.encode(`${salt}:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return bytesToHex(digest);
  }
  // Simple fallback if SubtleCrypto is unavailable in insecure HTTP
  let h = 0;
  const s = `${salt}:${password}`;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function loadUsers(): LocalUser[] {
  try {
    const raw = localStorage.getItem(AUTH_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUsers(users: LocalUser[]) {
  try {
    localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
  } catch {
    // ignore storage errors
  }
}

export function loadAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession | null) {
  try {
    if (!session) localStorage.removeItem(AUTH_SESSION_KEY);
    else localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

interface LoginViewProps {
  onSuccess: (session: AuthSession) => void;
}

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

export function LoginView({ onSuccess }: LoginViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const resetFeedback = () => {
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }
    setBusy(true);
    try {
      // Try MongoDB backend first if reachable
      const mongoUp = await checkMongoHealth();
      if (mongoUp) {
        const res = await authLoginRemote(cleanEmail, password);
        if (res.ok && res.user) {
          const session: AuthSession = {
            email: res.user.email,
            name: res.user.name || cleanEmail.split('@')[0],
            mode: 'mongodb',
            signedInAt: new Date().toISOString(),
          };
          saveAuthSession(session);
          onSuccess(session);
          return;
        }
        if (!res.localFallback && res.error) {
          setErrorMsg(res.error);
          return;
        }
      }

      // Offline / browser-local verification
      const users = loadUsers();
      const found = users.find((u) => u.email === cleanEmail);
      if (!found) {
        if (users.length === 0) {
          setErrorMsg(
            'No account saved in this browser yet. Click "Create account" below (or configure MONGODB_URI in Vercel to share accounts across browsers).'
          );
        } else {
          setErrorMsg('Account not found for this email in this browser. Check your email or click "Create account".');
        }
        return;
      }
      const hashed = await hashPassword(password, found.salt);
      if (hashed !== found.passwordHash) {
        setErrorMsg('Incorrect password. Try again or click "Forgot password?".');
        return;
      }

      const session: AuthSession = {
        email: found.email,
        name: found.name,
        mode: 'local',
        signedInAt: new Date().toISOString(),
      };
      saveAuthSession(session);
      onSuccess(session);
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || password.length < 4) {
      setErrorMsg('Enter a valid email and password (minimum 4 characters).');
      return;
    }
    setBusy(true);
    try {
      const displayName = name.trim() || cleanEmail.split('@')[0];
      const mongoUp = await checkMongoHealth();
      if (mongoUp) {
        const res = await authRegisterRemote(cleanEmail, password, displayName);
        if (res.ok) {
          const session: AuthSession = {
            email: cleanEmail,
            name: displayName,
            mode: 'mongodb',
            signedInAt: new Date().toISOString(),
          };
          saveAuthSession(session);
          onSuccess(session);
          return;
        }
        if (!res.localFallback && res.error) {
          setErrorMsg(res.error);
          return;
        }
      }

      const users = loadUsers();
      if (users.some((u) => u.email === cleanEmail)) {
        setErrorMsg('An account with this email already exists. Please sign in.');
        return;
      }
      const salt = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const passwordHash = await hashPassword(password, salt);
      saveUsers([...users, { email: cleanEmail, salt, passwordHash, name: displayName }]);

      const session: AuthSession = {
        email: cleanEmail,
        name: displayName,
        mode: 'local',
        signedInAt: new Date().toISOString(),
      };
      saveAuthSession(session);
      onSuccess(session);
    } finally {
      setBusy(false);
    }
  };

  const handleSendResetCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    resetFeedback();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMsg('Enter your registered email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await authRequestResetOtp(cleanEmail);
      if (!res.ok) {
        setErrorMsg(
          res.error || 'Could not send verification email. Ensure RESEND_API_KEY is configured.'
        );
        return;
      }
      setResetCode('');
      setResetToken(res.resetToken || '');
      setInfoMsg(
        res.message ||
          `A 6-digit verification code has been emailed to ${cleanEmail}. Check your inbox and spam folder.`
      );
      setMode('reset');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = resetCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setErrorMsg('Enter the 6-digit verification code sent to your email.');
      return;
    }
    if (newPassword.length < 4) {
      setErrorMsg('New password must be at least 4 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await authResetWithOtp(cleanEmail, cleanCode, newPassword, resetToken);
      if (!res.ok) {
        setErrorMsg(res.error || 'Invalid or expired verification code.');
        return;
      }

      // Keep local offline cache in sync only after the server verified the emailed OTP
      const users = loadUsers();
      const idx = users.findIndex((u) => u.email === cleanEmail);
      const salt = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const passwordHash = await hashPassword(newPassword, salt);
      if (idx >= 0) {
        users[idx] = { ...users[idx], salt, passwordHash };
        saveUsers(users);
      } else {
        saveUsers([
          ...users,
          { email: cleanEmail, salt, passwordHash, name: cleanEmail.split('@')[0] },
        ]);
      }

      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setResetCode('');
      setResetToken('');
      setMode('login');
      setInfoMsg('Password updated successfully. You can now sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden px-4 py-10"
      style={{
        background:
          'linear-gradient(180deg, #b6dcf7 0%, #d4ebfb 38%, #eef6fc 72%, #f8fbfe 100%)',
      }}
    >
      {/* Subtle soft cloud glows */}
      <div
        className="pointer-events-none absolute -bottom-24 left-1/4 h-72 w-[520px] rounded-full bg-white/80 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-20 right-1/4 h-64 w-[480px] rounded-full bg-white/75 blur-3xl"
        aria-hidden="true"
      />

      {/* Concentric subtle orbital arcs echoing reference sky login */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[640px] w-[640px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/60"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[920px] w-[920px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40"
        aria-hidden="true"
      />

      {/* Top-Left Brand Mark */}
      <div className="fixed left-5 top-5 z-10 flex items-center gap-2.5 sm:left-7 sm:top-6">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f1e36] text-[#c4f934] shadow-sm">
          <Zap className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
        </span>
        <span className="text-sm font-extrabold tracking-tight text-[#0f1e36]">
          HR Ledger
        </span>
      </div>

      {/* Centered Frosted Login Card */}
      <div className="relative z-10 w-full max-w-[390px] overflow-hidden rounded-3xl border border-white bg-gradient-to-b from-[#eaf8ff]/95 via-white/95 to-white/95 p-7 shadow-[0_24px_60px_-16px_rgba(15,30,54,0.18)] backdrop-blur-md sm:p-8">
        {/* Top Floating Icon Square */}
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#0f1e36] shadow-[0_8px_24px_-6px_rgba(15,30,54,0.18)] ring-1 ring-slate-100">
          {mode === 'forgot' || mode === 'reset' ? (
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          ) : mode === 'signup' ? (
            <UserPlus className="h-5 w-5" aria-hidden="true" />
          ) : (
            <LogIn className="h-5 w-5" aria-hidden="true" />
          )}
        </div>

        {/* Heading & Subtitle */}
        <div className="mt-5 text-center">
          <h1 className="text-xl font-bold tracking-tight text-[#0f1e36]">
            {mode === 'login'
              ? 'Sign in with email'
              : mode === 'signup'
              ? 'Create workspace account'
              : mode === 'forgot'
              ? 'Forgot password?'
              : 'Set new password'}
          </h1>
          {mode !== 'login' && (
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {mode === 'signup'
                ? 'Create your HR Ledger account to continue.'
                : mode === 'forgot'
                ? 'Enter your email address and we will send a 6-digit verification code.'
                : 'Enter the 6-digit code sent to your email and choose your new password.'}
            </p>
          )}
        </div>

        {/* Feedback Banners */}
        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50/90 px-3 py-2 text-[11px] font-medium text-red-700"
          >
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-[11px] font-medium text-emerald-800"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* Mode: Sign In */}
        {mode === 'login' && (
          <form onSubmit={handleLogin} className="mt-5 space-y-3">
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full rounded-xl border border-transparent bg-slate-100/90 py-2.5 pl-10 pr-4 text-sm text-[#0f1e36] placeholder:text-slate-400 transition-colors focus:border-sky-300 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-transparent bg-slate-100/90 py-2.5 pl-10 pr-10 text-sm text-[#0f1e36] placeholder:text-slate-400 transition-colors focus:border-sky-300 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  resetFeedback();
                  setMode('forgot');
                }}
                className="text-xs font-medium text-slate-600 hover:text-[#0f1e36] hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-gradient-to-b from-[#2b303a] to-[#11151c] py-2.5 text-sm font-semibold text-white shadow-md transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              {busy ? 'Signing in...' : 'Get Started'}
            </button>
          </form>
        )}

        {/* Mode: Create Account */}
        {mode === 'signup' && (
          <form onSubmit={handleSignup} className="mt-5 space-y-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full Name (optional)"
              className="w-full rounded-xl border border-transparent bg-slate-100/90 px-4 py-2.5 text-sm text-[#0f1e36] placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:outline-none"
            />
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full rounded-xl border border-transparent bg-slate-100/90 py-2.5 pl-10 pr-4 text-sm text-[#0f1e36] placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create password (min 4 chars)"
                className="w-full rounded-xl border border-transparent bg-slate-100/90 py-2.5 pl-10 pr-10 text-sm text-[#0f1e36] placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-gradient-to-b from-[#2b303a] to-[#11151c] py-2.5 text-sm font-semibold text-white shadow-md hover:opacity-95 disabled:opacity-60"
            >
              {busy ? 'Creating...' : 'Create Account'}
            </button>
          </form>
        )}

        {/* Mode: Forgot Password */}
        {mode === 'forgot' && (
          <form onSubmit={handleSendResetCode} className="mt-5 space-y-3">
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Registered email"
                className="w-full rounded-xl border border-transparent bg-slate-100/90 py-2.5 pl-10 pr-4 text-sm text-[#0f1e36] placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-gradient-to-b from-[#2b303a] to-[#11151c] py-2.5 text-sm font-semibold text-white shadow-md hover:opacity-95 disabled:opacity-60"
            >
              {busy ? 'Sending code...' : 'Send Reset Code'}
            </button>
          </form>
        )}

        {/* Mode: Reset Password */}
        {mode === 'reset' && (
          <form onSubmit={handleConfirmReset} className="mt-5 space-y-3">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={resetCode}
              onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 6-digit email code"
              className="w-full rounded-xl border border-transparent bg-slate-100/90 px-4 py-2.5 text-center font-mono text-sm tracking-widest text-[#0f1e36] placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:outline-none"
            />
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password"
              className="w-full rounded-xl border border-transparent bg-slate-100/90 px-4 py-2.5 text-sm text-[#0f1e36] placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:outline-none"
            />
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              className="w-full rounded-xl border border-transparent bg-slate-100/90 px-4 py-2.5 text-sm text-[#0f1e36] placeholder:text-slate-400 focus:border-sky-300 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-gradient-to-b from-[#2b303a] to-[#11151c] py-2.5 text-sm font-semibold text-white shadow-md hover:opacity-95 disabled:opacity-60"
            >
              {busy ? 'Verifying...' : 'Reset Password'}
            </button>
            <div className="text-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSendResetCode()}
                className="text-xs font-medium text-slate-600 hover:text-[#0f1e36] hover:underline disabled:opacity-50"
              >
                Resend code
              </button>
            </div>
          </form>
        )}

        {/* Divider & Secondary Actions */}
        <div className="my-5 flex items-center gap-3 text-[11px] text-slate-400">
          <span className="h-px flex-1 border-t border-dotted border-slate-300" />
          <span>{mode === 'login' ? 'Or' : 'Back to login'}</span>
          <span className="h-px flex-1 border-t border-dotted border-slate-300" />
        </div>

        {mode === 'login' ? (
          <button
            type="button"
            onClick={() => {
              resetFeedback();
              setMode('signup');
            }}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-[#0f1e36] shadow-2xs transition-colors hover:bg-slate-50"
          >
            Create account
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              resetFeedback();
              setMode('login');
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-[#0f1e36] hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Sign In</span>
          </button>
        )}
      </div>
    </div>
  );
}
