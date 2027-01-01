import { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { ArrowLeft, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import authPanelImg from '../assets/images/bitcoin_node_cube_1798792703511.jpg';
import type { PublicConfig, User } from '../types';
import { formatTelegramUrl } from '../lib/api';
import { auth, googleProvider } from '../lib/firebase';
import { syncFirebaseUserProfile } from '../lib/firestore-data';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';

export type AuthMode = 'login' | 'register' | 'forgot' | 'admin-setup';

interface AuthScreenProps {
  initialMode: AuthMode;
  config: PublicConfig | null;
  onBackHome: () => void;
  onAuthenticated: (user: User) => void;
  onConfigRefresh: () => void;
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/operation-not-allowed':
      return 'Pendaftaran melalui Email/Password sedang dalam pemeliharaan. Silakan gunakan tombol "Masuk dengan Google" untuk akses cepat.';
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Silakan masuk menggunakan akun Anda.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau password tidak sesuai.';
    case 'auth/weak-password':
      return 'Password terlalu lemah. Gunakan minimal 8 karakter.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan. Silakan tunggu beberapa saat lalu coba lagi.';
    case 'auth/popup-blocked':
      return 'Popup login diblokir oleh browser. Izinkan popup untuk melanjutkan login Google.';
    default:
      return err instanceof Error ? err.message : 'Gagal melakukan autentikasi. Silakan coba lagi.';
  }
}

export function AuthScreen({
  initialMode,
  config,
  onBackHome,
  onAuthenticated,
  onConfigRefresh,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode === 'admin-setup' ? 'login' : initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode === 'admin-setup' ? 'login' : initialMode);
  }, [initialMode]);

  async function handleGoogleSignIn() {
    setError(null);
    setInfo(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const profile = await syncFirebaseUserProfile(cred.user);
      onConfigRefresh();
      onAuthenticated(profile);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (mode === 'register') {
      if (password.length < 8) {
        setError('Password minimal 8 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi password tidak cocok.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!cred.user.emailVerified) {
          await sendEmailVerification(cred.user).catch(() => {});
          await signOut(auth);
          setInfo(
            'Email Anda belum terverifikasi. Kami telah mengirim ulang tautan verifikasi ke inbox Anda. Silakan verifikasi terlebih dahulu sebelum masuk.',
          );
          return;
        }
        const profile = await syncFirebaseUserProfile(cred.user);
        onConfigRefresh();
        onAuthenticated(profile);
      } else if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
        }
        await sendEmailVerification(cred.user);
        await signOut(auth);
        setInfo(
          'Akun berhasil dibuat. Kami telah mengirim tautan verifikasi ke email Anda. Silakan klik tautan tersebut lalu masuk.',
        );
        setMode('login');
        setPassword('');
        setConfirmPassword('');
      } else if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo('Tautan reset password telah dikirim jika email terdaftar.');
      }
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setLoading(false);
    }
  }

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const titles: Record<'login' | 'register' | 'forgot', { heading: string; desc: string }> = {
    login: {
      heading: 'Masuk ke BitNokos',
      desc: 'Akses dashboard Anda untuk memesan nomor virtual dan memantau kode OTP.',
    },
    register: {
      heading: 'Buat Akun Baru',
      desc: 'Daftar gratis untuk mulai memesan nomor virtual dan memantau kode OTP.',
    },
    forgot: {
      heading: 'Lupa Password',
      desc: 'Masukkan email akun Anda untuk menerima tautan pemulihan akses.',
    },
  };

  const activeTitle = mode === 'admin-setup' ? titles.login : titles[mode];

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#07080B] flex flex-col lg:grid lg:grid-cols-12 transition-colors">
      {/* Left Desktop Brand Panel */}
      <aside className="group relative hidden lg:flex lg:col-span-5 flex-col justify-between overflow-hidden bg-[#07080B] p-10 text-white border-r border-white/[0.06]">
        <img
          src={authPanelImg}
          alt="Kubus kriptografi keamanan BitNokos"
          className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-1000 ease-out group-hover:scale-[1.03]"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07080B] via-[#07080B]/55 to-[#07080B]/70" />

        <div className="relative z-10">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-white/80 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Beranda</span>
          </button>
        </div>

        <div className="relative z-10 space-y-6">
          <BrandMark size="md" tone="light" />
          <h2 className="text-3xl font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
            Satu akun untuk seluruh kebutuhan verifikasi OTP Anda.
          </h2>
          <ul className="space-y-3 text-sm text-white/85">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#F7931A]" />
              <span>Pilihan layanan dan negara lengkap dengan harga transparan</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#F7931A]" />
              <span>Riwayat pesanan dan mutasi wallet tercatat rapi dan transparan</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#F7931A]" />
              <span>Kode OTP dipantau otomatis tanpa perlu refresh berulang</span>
            </li>
          </ul>
        </div>

        <div className="relative z-10 text-xs text-white/60">
          © {new Date().getFullYear()} BitNokos
        </div>
      </aside>

      {/* Right Auth Column */}
      <div className="flex flex-1 flex-col bg-[#F4F6F9] lg:col-span-7 lg:bg-[#FFFFFF] dark:bg-[#07080B] dark:lg:bg-[#0B0E14]">
        <header className="flex h-16 items-center justify-between border-b border-[#E2E6EE] bg-[#FFFFFF] px-5 sm:px-8 lg:border-b-0 dark:border-white/[0.08] dark:bg-[#0A0C11] dark:lg:bg-transparent">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex cursor-pointer items-center gap-3 text-sm font-medium text-[#525B6B] transition-colors hover:text-[#0C0F14] dark:text-[#9CA6B8] dark:hover:text-white lg:hidden"
          >
            <ArrowLeft className="h-4 w-4" />
            <BrandMark size="sm" tone="auto" />
          </button>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-3">
            <a
              href={formatTelegramUrl(config?.telegramSupport ?? '@bitnokos_support')}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap text-xs font-medium text-[#525B6B] hover:text-[#0C0F14] dark:text-[#9CA6B8] dark:hover:text-white"
            >
              Butuh bantuan? Telegram
            </a>
            <ThemeToggle variant="icon" />
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center px-5 py-10 sm:py-14">
          <div className="anim-enter w-full max-w-md rounded-2xl border border-[#E2E6EE] bg-[#FFFFFF] p-6 sm:p-8 lg:border-0 lg:bg-transparent lg:p-0 dark:border-[#1F2633] dark:bg-[#0F1218] dark:lg:bg-transparent">
            <div className="flex justify-center lg:hidden">
              <BrandMark size="lg" showWordmark={false} tone="auto" />
            </div>

            <div key={mode} className="anim-panel mt-5 text-center lg:mt-0 lg:text-left">
              <h1 className="text-2xl font-bold tracking-tight text-[#0C0F14] dark:text-white sm:text-3xl">
                {activeTitle.heading}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">
                {activeTitle.desc}
              </p>
            </div>

            {mode !== 'forgot' && (
              <div className="mt-6">
                <button
                  type="button"
                  disabled={googleLoading || loading}
                  onClick={handleGoogleSignIn}
                  className="btn-press flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#0C0F14] hover:bg-[#F4F6F9] dark:border-[#232A38] dark:bg-[#131823] dark:text-white dark:hover:border-[#F7931A]/50 dark:hover:bg-[#171E2B] disabled:opacity-60"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.25 0-6-2.19-6.98-5.14H1.01v3.15C3.03 21.19 7.2 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.02 14.03c-.25-.74-.39-1.53-.39-2.34s.14-1.6.39-2.34V6.2H1.01C.37 7.47 0 8.9 0 11.69s.37 4.22 1.01 5.49l4.01-3.15z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.2 0 3.03 2.81 1.01 6.82l4.01 3.15c.98-2.95 3.73-5.22 6.98-5.22z"
                    />
                  </svg>
                  <span>{googleLoading ? 'Menghubungkan Google...' : 'Masuk dengan Google'}</span>
                </button>

                <div className="my-5 flex items-center gap-3 text-xs text-[#7C8596]">
                  <div className="h-px flex-1 bg-[#E2E6EE] dark:bg-[#1F2633]" />
                  <span>atau gunakan email</span>
                  <div className="h-px flex-1 bg-[#E2E6EE] dark:bg-[#1F2633]" />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <div className="flex rounded-xl bg-[#ECEFF4] p-1 dark:bg-[#131823]">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`flex-1 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors ${
                    mode === 'login'
                      ? 'bg-[#FFFFFF] text-[#0C0F14] shadow-xs dark:bg-[#1E2534] dark:text-white'
                      : 'text-[#525B6B] hover:text-[#0C0F14] dark:text-[#9CA6B8] dark:hover:text-white'
                  }`}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`flex-1 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors ${
                    mode === 'register'
                      ? 'bg-[#FFFFFF] text-[#0C0F14] shadow-xs dark:bg-[#1E2534] dark:text-white'
                      : 'text-[#525B6B] hover:text-[#0C0F14] dark:text-[#9CA6B8] dark:hover:text-white'
                  }`}
                >
                  Daftar
                </button>
              </div>
            )}

            {error && (
              <div
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
                role="alert"
              >
                {error}
              </div>
            )}

            {info && (
              <div className="mt-4 rounded-xl border border-[#F7931A]/30 bg-[#FFF6EB] px-3.5 py-2.5 text-xs leading-relaxed text-[#0C0F14] dark:bg-[#F7931A]/12 dark:text-[#FFE0B5]">
                {info}
              </div>
            )}

            <form key={`form-${mode}`} onSubmit={handleSubmit} className="anim-panel mt-5 space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#0C0F14] dark:text-[#E6EAF2]" htmlFor="auth-name">
                    Nama Lengkap
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nama Anda"
                    className="min-h-[44px] w-full rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] px-3.5 text-sm text-[#0C0F14] placeholder:text-[#7C8596] focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20 dark:border-[#232A38] dark:bg-[#0F131C] dark:text-white"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#0C0F14] dark:text-[#E6EAF2]" htmlFor="auth-email">
                  Alamat Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="min-h-[44px] w-full rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] px-3.5 text-sm text-[#0C0F14] placeholder:text-[#7C8596] focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20 dark:border-[#232A38] dark:bg-[#0F131C] dark:text-white"
                />
              </div>

              {mode !== 'forgot' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#0C0F14] dark:text-[#E6EAF2]" htmlFor="auth-password">
                      Password
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="cursor-pointer text-xs font-medium text-[#F7931A] hover:underline"
                      >
                        Lupa password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'login' ? 'Masukkan password' : 'Minimal 8 karakter'}
                      className="min-h-[44px] w-full rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] px-3.5 pr-10 text-sm text-[#0C0F14] placeholder:text-[#7C8596] focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20 dark:border-[#232A38] dark:bg-[#0F131C] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                      className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-[#7C8596] hover:text-[#0C0F14] dark:hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#0C0F14] dark:text-[#E6EAF2]" htmlFor="auth-confirm">
                    Konfirmasi Password
                  </label>
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi password"
                    className="min-h-[44px] w-full rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] px-3.5 text-sm text-[#0C0F14] placeholder:text-[#7C8596] focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20 dark:border-[#232A38] dark:bg-[#0F131C] dark:text-white"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading || googleLoading}
                className="btn-press bn-amber-glow min-h-[46px] w-full cursor-pointer rounded-xl bg-[#F7931A] px-4 py-2.5 text-sm font-bold text-[#07080B] hover:bg-[#FFA436] disabled:opacity-60"
              >
                {loading
                  ? 'Memproses...'
                  : mode === 'login'
                    ? 'Masuk dengan Email'
                    : mode === 'register'
                      ? 'Daftar dengan Email'
                      : 'Kirim Tautan Reset'}
              </button>
            </form>

            {mode === 'forgot' && (
              <div className="mt-5 text-center lg:text-left">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="cursor-pointer text-sm font-semibold text-[#F7931A] hover:underline"
                >
                  Kembali ke halaman masuk
                </button>
              </div>
            )}

            <p className="mt-6 text-center text-xs leading-relaxed text-[#525B6B] dark:text-[#8F99AC] lg:text-left">
              Akses akun Anda dilindungi dengan enkripsi dan verifikasi keamanan modern.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
