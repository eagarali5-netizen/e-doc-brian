import React, { useEffect, useState } from 'react';
import { Lock, User, Moon, Sun, UserPlus, ArrowRight, FolderSearch, Eye, EyeOff } from 'lucide-react';
import { parseJsonSafe } from '../utils/safeFetch';
import type { AuthSession } from '../types/edocs';

interface LoginViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onGoogleLogin: () => Promise<void>;
  onWorkspaceSession: (session: AuthSession) => void;
  isGoogleLoading: boolean;
  errorMessage: string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({
  isDark,
  onToggleTheme,
  onGoogleLogin,
  onWorkspaceSession,
  isGoogleLoading,
  errorMessage,
}) => {
  const [authTab, setAuthTab] = useState<'google' | 'workspace'>('google');
  const [hasPasswordAdmin, setHasPasswordAdmin] = useState<boolean>(true);
  const [suggestedAdminUsername, setSuggestedAdminUsername] = useState<string>('admin');
  const [suggestedAdminEmail, setSuggestedAdminEmail] = useState<string>('');
  const [setupMode, setSetupMode] = useState<boolean>(false);

  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/bootstrap-status')
      .then((res) =>
        parseJsonSafe<{
          hasPasswordAdmin?: boolean;
          primaryAdminEmail?: string;
          suggestedAdminUsername?: string;
        }>(res)
      )
      .then((data) => {
        if (!active) return;
        setHasPasswordAdmin(Boolean(data.hasPasswordAdmin));
        if (data.primaryAdminEmail) {
          setSuggestedAdminEmail(data.primaryAdminEmail);
        }
        if (data.suggestedAdminUsername) {
          setSuggestedAdminUsername(data.suggestedAdminUsername);
        }
      })
      .catch(() => {
        // Ignore network transient errors during initial check
      });
    return () => {
      active = false;
    };
  }, []);

  const handleWorkspaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      const endpoint = setupMode ? '/api/auth/bootstrap-admin' : '/api/auth/login';
      const bodyPayload = setupMode
        ? {
            name: name.trim() || 'Admin',
            username: identifier.trim(),
            email: identifier.includes('@') ? identifier.trim() : suggestedAdminEmail || undefined,
            password,
          }
        : {
            identifier: identifier.trim(),
            password,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = await parseJsonSafe<AuthSession & { error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal masuk ke ruang kerja');
      }
      onWorkspaceSession(data);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Terjadi kesalahan saat masuk');
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = localError || errorMessage;

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex flex-col items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-[#D9D6CE] via-[#B8B4AC] to-[#8F8C84] dark:from-[#161618] dark:via-[#1E1E22] dark:to-[#0C0C0E] text-[#1C1C1E] dark:text-[#F5F5F7]">
      {/* Full-bleed Office Bokeh Wallpaper with measured scrim */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src="/src/assets/images/office_bokeh_wallpaper_1796475755362.jpg"
          alt="Latar belakang ruang kantor modern dengan efek bokeh lembut"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover scale-[1.04] blur-[3px]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/25 to-black/40 dark:from-black/55 dark:via-black/60 dark:to-black/75" />
      </div>

      {/* Top-Right Theme Switcher */}
      <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          className="h-10 px-3.5 rounded-xl bg-white/75 dark:bg-[#1C1C1E]/75 backdrop-blur-xl border border-white/50 dark:border-white/[0.14] flex items-center gap-2 text-xs font-medium text-[#1C1C1E] dark:text-[#F5F5F7] hover:bg-white/90 dark:hover:bg-[#2C2C2E]/90 shadow-sm transition-colors whitespace-nowrap shrink-0"
        >
          {isDark ? <Sun className="w-4 h-4 text-[#FF9F0A]" /> : <Moon className="w-4 h-4 text-[#007AFF]" />}
          <span>{isDark ? 'Terang' : 'Gelap'}</span>
        </button>
      </div>

      {/* Centered Frosted Cupertino Glass Login Card */}
      <main className="relative z-10 w-full max-w-[420px]">
        <section className="rounded-[28px] bg-white/82 dark:bg-[#1C1C1E]/80 backdrop-blur-2xl border border-white/60 dark:border-white/[0.14] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.34)] p-7 sm:p-9">
          {/* Centered Brand Header */}
          <div className="flex flex-col items-center text-center mb-7">
            <div className="w-14 h-14 rounded-[16px] bg-[#007AFF] flex items-center justify-center text-white shadow-[0_10px_24px_-6px_rgba(0,122,255,0.55)] mb-3.5">
              <FolderSearch className="w-7 h-7" />
            </div>
            <h1 className="font-display font-extrabold text-2xl sm:text-[28px] tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7] leading-none">
              E-Docs
            </h1>
            <p className="mt-1.5 text-xs font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
              develop by Brian
            </p>
          </div>

          {/* Cupertino Segmented Control */}
          <div className="grid grid-cols-2 p-1 rounded-[14px] bg-black/[0.06] dark:bg-white/[0.08] mb-5">
            <button
              type="button"
              onClick={() => {
                setAuthTab('google');
                setLocalError(null);
              }}
              className={`py-2 px-3 rounded-[10px] text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                authTab === 'google'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1C1C1E] dark:text-white shadow-xs'
                  : 'text-[#6E6E73] dark:text-[#98989D] hover:text-[#1C1C1E] dark:hover:text-white'
              }`}
            >
              Google Drive
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('workspace');
                setLocalError(null);
              }}
              className={`py-2 px-3 rounded-[10px] text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                authTab === 'workspace'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1C1C1E] dark:text-white shadow-xs'
                  : 'text-[#6E6E73] dark:text-[#98989D] hover:text-[#1C1C1E] dark:hover:text-white'
              }`}
            >
              Username & Sandi
            </button>
          </div>

          {activeError && (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#FF3B30]/12 border border-[#FF3B30]/25 text-xs text-[#D70015] dark:text-[#FF6961] leading-relaxed"
            >
              {activeError}
            </div>
          )}

          {authTab === 'google' ? (
            <div className="space-y-4">
              <p className="text-xs text-center leading-relaxed text-[#48484A] dark:text-[#AEAEB2]">
                Masuk dengan akun Google Anda untuk mengakses dokumen dan sinkronisasi Drive real-time.
              </p>

              <button
                type="button"
                onClick={onGoogleLogin}
                disabled={isGoogleLoading}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isGoogleLoading ? 'Menghubungkan ke Google...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
            </div>
          ) : (
            <form onSubmit={handleWorkspaceSubmit} className="space-y-3.5">
              {!hasPasswordAdmin && (
                <div className="flex items-center justify-between text-xs pb-1">
                  <span className="text-[#48484A] dark:text-[#AEAEB2]">
                    {setupMode ? 'Buat Admin pertama' : 'Belum buat sandi Admin?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSetupMode(!setupMode);
                      if (!setupMode && !identifier) {
                        setIdentifier(suggestedAdminUsername || 'admin');
                      }
                    }}
                    className="font-semibold text-[#007AFF] hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{setupMode ? 'Kembali' : 'Buat Login Admin'}</span>
                  </button>
                </div>
              )}

              {setupMode && (
                <div>
                  <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                    Nama Tampilan
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Brian"
                    className="w-full h-11 px-3.5 rounded-xl bg-white/80 dark:bg-[#2C2C2E]/90 border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                  {setupMode ? 'Username Admin' : 'Username atau Email'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#8E8E93] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={setupMode ? 'admin' : 'admin atau email@domain.com'}
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white/80 dark:bg-[#2C2C2E]/90 border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8E8E93] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-white/80 dark:bg-[#2C2C2E]/90 border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1C1C1E] dark:hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <span>{submitting ? 'Memproses...' : setupMode ? 'Simpan Admin & Masuk' : 'Masuk Sekarang'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
};
