import { useCallback, useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { KeyRound, Lock } from 'lucide-react';
import type { ActivityLog, User } from '../../types';
import { formatDateTime } from '../../lib/api';
import { auth } from '../../lib/firebase';
import {
  fetchFirestoreActivities,
  logFirestoreActivity,
  updateFirestoreUserProfile,
} from '../../lib/firestore-data';
import { ThemeToggle } from '../ThemeToggle';

interface ProfileSettingsViewProps {
  user: User;
  lang: 'id' | 'en';
  onUserUpdated: (user: User) => void;
}

export function ProfileSettingsView({ user, lang, onUserUpdated }: ProfileSettingsViewProps) {
  const [name, setName] = useState(user.name);
  const [language, setLanguage] = useState<'id' | 'en'>(user.language);
  const [savingProfile, setSavingProfile] = useState(false);
  const [switchingLang, setSwitchingLang] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [sendingReset, setSendingReset] = useState(false);
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [activities, setActivities] = useState<ActivityLog[]>([]);

  const isEn = (lang ?? language) === 'en';

  useEffect(() => {
    setName(user.name);
    setLanguage(user.language);
  }, [user.name, user.language]);

  const isPasswordUser = Boolean(
    auth.currentUser?.providerData?.some((p) => p.providerId === 'password'),
  );

  const loadActivities = useCallback(async () => {
    try {
      const items = await fetchFirestoreActivities(user.id);
      setActivities(items);
    } catch {
      setActivities([]);
    }
  }, [user.id]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  async function handleLanguageToggle(nextLang: 'id' | 'en') {
    setLanguage(nextLang);
    if (nextLang === user.language || switchingLang) return;
    setSwitchingLang(true);
    setProfileMsg(null);
    // Switch the UI immediately and persist language preference to Firestore
    onUserUpdated({ ...user, language: nextLang });
    try {
      await updateFirestoreUserProfile(user.id, user.name, nextLang);
      setProfileMsg({
        type: 'ok',
        text:
          nextLang === 'en'
            ? 'Language switched to English and saved.'
            : 'Bahasa diubah ke Bahasa Indonesia dan disimpan.',
      });
    } catch {
      setProfileMsg({
        type: 'err',
        text:
          nextLang === 'en'
            ? 'Language updated locally, but failed to save to your profile.'
            : 'Bahasa berubah sementara, namun gagal menyimpan ke profil.',
      });
    } finally {
      setSwitchingLang(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      setProfileMsg({
        type: 'err',
        text: isEn ? 'Name must be at least 2 characters.' : 'Nama minimal 2 karakter.',
      });
      return;
    }
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      await updateFirestoreUserProfile(user.id, name.trim(), language);
      await logFirestoreActivity(
        user.id,
        language === 'en' ? 'Update Profile' : 'Perbarui Profil',
        language === 'en'
          ? `Profile updated (language: ${language.toUpperCase()})`
          : `Profil diperbarui (bahasa: ${language.toUpperCase()})`,
      );
      onUserUpdated({ ...user, name: name.trim(), language });
      setProfileMsg({
        type: 'ok',
        text:
          language === 'en'
            ? 'Profile and language preferences saved successfully.'
            : 'Profil dan preferensi bahasa berhasil disimpan.',
      });
      await loadActivities();
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isEn
              ? 'Failed to update profile.'
              : 'Gagal memperbarui profil.',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSendPasswordReset() {
    setSendingReset(true);
    setPassMsg(null);
    try {
      await sendPasswordResetEmail(auth, user.email);
      setPassMsg({
        type: 'ok',
        text: isEn
          ? `A password reset link has been sent to ${user.email}.`
          : `Tautan ubah password telah dikirim ke ${user.email}.`,
      });
    } catch {
      setPassMsg({
        type: 'err',
        text: isEn
          ? 'Failed to send password reset link. Please try again shortly.'
          : 'Gagal mengirim tautan ubah password. Silakan coba kembali beberapa saat lagi.',
      });
    } finally {
      setSendingReset(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Account & Language */}
        <form
          onSubmit={handleSaveProfile}
          className="bn-light-panel rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
            {isEn ? 'Account & Language Information' : 'Informasi Akun & Bahasa'}
          </h2>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]" htmlFor="prof-name">
              {isEn ? 'Full Name' : 'Nama Lengkap'}
            </label>
            <input
              id="prof-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] px-3.5 text-sm text-[#171717] dark:text-[#F4F6FA] focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]" htmlFor="prof-email">
              {isEn ? 'Email Address' : 'Alamat Email'}
            </label>
            <input
              id="prof-email"
              type="email"
              disabled
              value={user.email}
              className="w-full min-h-[42px] rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] bg-[#F5F6F8] dark:bg-[#131823] px-3.5 text-sm text-[#595959] dark:text-[#9CA6B8]"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Language Preference' : 'Preferensi Bahasa'}
            </span>
            <div className="flex rounded-xl bg-[#F5F6F8] dark:bg-[#131823] p-1 border border-[#E4E7EC] dark:border-[#1F2633]">
              <button
                type="button"
                disabled={switchingLang}
                onClick={() => void handleLanguageToggle('id')}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-70 ${
                  language === 'id' ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs' : 'text-[#595959] dark:text-[#9CA6B8]'
                }`}
              >
                Bahasa Indonesia
              </button>
              <button
                type="button"
                disabled={switchingLang}
                onClick={() => void handleLanguageToggle('en')}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-70 ${
                  language === 'en' ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs' : 'text-[#595959] dark:text-[#9CA6B8]'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Display Theme' : 'Tema Tampilan'}
            </span>
            <ThemeToggle variant="segmented" lang={isEn ? 'en' : 'id'} className="w-full justify-between" />
          </div>

          {profileMsg && (
            <p className={`text-xs font-medium ${profileMsg.type === 'ok' ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
              {profileMsg.text}
            </p>
          )}

          <button
            type="submit"
            disabled={savingProfile}
            className="btn-press bn-amber-glow min-h-[42px] rounded-xl bg-[#F7931A] px-5 text-sm font-semibold text-white hover:bg-[#DF810E] disabled:opacity-60 cursor-pointer"
          >
            {savingProfile
              ? isEn
                ? 'Saving...'
                : 'Menyimpan...'
              : isEn
                ? 'Save Profile'
                : 'Simpan Profil'}
          </button>
        </form>

        {/* Security & Password */}
        <div className="bn-light-panel rounded-2xl p-5 sm:p-6 space-y-4 h-fit">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Security & Password' : 'Keamanan & Password'}
            </h2>
            <Lock className="h-4 w-4 text-[#F7931A]" />
          </div>

          {isPasswordUser ? (
            <>
              <p className="text-xs leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
                {isEn ? (
                  <>
                    To change your email account password securely, we will send a reset link to{' '}
                    <strong className="text-[#171717] dark:text-[#F4F6FA]">{user.email}</strong>.
                  </>
                ) : (
                  <>
                    Untuk mengubah password akun email Anda secara aman, kami akan mengirimkan tautan pembaruan ke{' '}
                    <strong className="text-[#171717] dark:text-[#F4F6FA]">{user.email}</strong>.
                  </>
                )}
              </p>
              {passMsg && (
                <p className={`text-xs font-medium ${passMsg.type === 'ok' ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
                  {passMsg.text}
                </p>
              )}
              <button
                type="button"
                disabled={sendingReset}
                onClick={handleSendPasswordReset}
                className="btn-press min-h-[42px] rounded-xl bg-[#0C0E13] px-5 text-sm font-semibold text-white hover:bg-[#1F2430] disabled:opacity-60 cursor-pointer"
              >
                {sendingReset
                  ? isEn
                    ? 'Sending...'
                    : 'Mengirim...'
                  : isEn
                    ? 'Send Password Reset Link'
                    : 'Kirim Tautan Ubah Password'}
              </button>
            </>
          ) : (
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] bg-[#F5F6F8] dark:bg-[#131823] p-4 text-xs leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
              {isEn ? (
                <>
                  This account signs in using <strong className="text-[#171717] dark:text-[#F4F6FA]">Google Sign-In</strong>. Password and two-step verification settings are managed directly through your Google account.
                </>
              ) : (
                <>
                  Akun ini masuk menggunakan <strong className="text-[#171717] dark:text-[#F4F6FA]">Google Sign-In</strong>. Pengaturan password dan verifikasi dua langkah dikelola langsung melalui akun Google Anda.
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* API Key Status */}
      <div className="bn-light-panel rounded-2xl p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#929292] dark:text-[#7C869B]" />
          <div>
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Customer API Key' : 'API Key Pelanggan'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
              {isEn
                ? 'Customer API Keys for third-party integrations are not yet available and will be announced via the dashboard once ready.'
                : 'Fitur API Key untuk integrasi pihak ketiga belum dibuka pada tahap ini dan akan diumumkan melalui dashboard saat tersedia.'}
            </p>
          </div>
        </div>
      </div>

      {/* Activity Log */}
      <div className="bn-light-panel rounded-2xl overflow-hidden">
        <div className="border-b border-[#E4E7EC] dark:border-[#1F2633] px-5 py-4">
          <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
            {isEn ? 'Activity History' : 'Riwayat Aktivitas'}
          </h2>
        </div>
        {activities.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">
            {isEn ? 'No activity records yet.' : 'Belum ada catatan aktivitas.'}
          </div>
        ) : (
          <ul className="divide-y divide-[#E4E7EC] dark:divide-[#1F2633]">
            {activities.map((a) => (
              <li key={a.id} className="flex flex-col justify-between gap-1 px-5 py-3 sm:flex-row sm:items-center hover:bg-[#F5F6F8]/60 dark:hover:bg-[#1A2130]/60 transition-colors">
                <div>
                  <p className="text-sm font-medium text-[#171717] dark:text-[#F4F6FA]">{a.action}</p>
                  <p className="text-xs text-[#595959] dark:text-[#9CA6B8]">{a.detail}</p>
                </div>
                <span className="text-xs text-[#929292] dark:text-[#7C869B] whitespace-nowrap tabular-nums">
                  {formatDateTime(a.createdAt, lang)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
