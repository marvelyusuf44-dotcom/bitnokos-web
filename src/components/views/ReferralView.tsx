import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Share2, Users } from 'lucide-react';
import type { ReferralBonus, User } from '../../types';
import { formatDateTime, formatIDR } from '../../lib/api';
import { fetchFirestoreReferralBonuses, fetchFirestoreSettings } from '../../lib/firestore-data';

interface ReferralResponse {
  referralCode: string;
  bonusBalance: number;
  joinedCount: number;
  joinedUsers: { id: string; name: string; emailMasked: string; joinedAt: string }[];
  bonuses: ReferralBonus[];
  config: {
    enabled: boolean;
    bonusType: 'percentage' | 'fixed';
    bonusValue: number;
    minDeposit: number;
  };
}

export function ReferralView({ user, lang }: { user: User; lang: 'id' | 'en' }) {
  const isEn = lang === 'en';
  const [data, setData] = useState<ReferralResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReferral = useCallback(async () => {
    setLoading(true);
    try {
      const [bonuses, settings] = await Promise.all([
        fetchFirestoreReferralBonuses(user.id).catch(() => []),
        fetchFirestoreSettings().catch(() => null),
      ]);
      setData({
        referralCode: user.referralCode,
        bonusBalance: user.bonusBalance,
        joinedCount: bonuses.length,
        joinedUsers: [],
        bonuses,
        config: {
          enabled: settings?.referralEnabled ?? true,
          bonusType: settings?.referralBonusType ?? 'percentage',
          bonusValue: settings?.referralBonusValue ?? 5,
          minDeposit: settings?.referralMinDeposit ?? 20000,
        },
      });
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [user.bonusBalance, user.id, user.referralCode]);

  useEffect(() => {
    loadReferral();
  }, [loadReferral]);

  const referralLink = data
    ? `${window.location.origin}/?ref=${encodeURIComponent(data.referralCode)}`
    : '';

  async function handleCopy(key: 'code' | 'link', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // clipboard fallback ignored
    }
  }

  async function handleShare() {
    if (!referralLink) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: isEn ? 'Join BitNokos' : 'Daftar BitNokos',
          text: isEn
            ? `Use my referral code ${data?.referralCode} on BitNokos.`
            : `Gunakan kode referral saya ${data?.referralCode} di BitNokos.`,
          url: referralLink,
        });
        return;
      } catch {
        // user cancelled share
      }
    }
    handleCopy('link', referralLink);
  }

  if (loading) {
    return <div className="h-64 animate-pulse rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218]" />;
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-8 text-center text-sm text-[#595959] dark:text-[#9CA6B8]">
        {isEn ? 'Unable to load referral data.' : 'Data referral belum dapat dimuat.'}
      </div>
    );
  }

  const bonusLabel =
    data.config.bonusType === 'percentage'
      ? isEn
        ? `${data.config.bonusValue}% of verified deposit`
        : `${data.config.bonusValue}% dari deposit terverifikasi`
      : isEn
        ? `${formatIDR(data.config.bonusValue)} per verified deposit`
        : `${formatIDR(data.config.bonusValue)} per deposit terverifikasi`;

  return (
    <div className="space-y-6">
      {/* Obsidian Vault Referral Summary */}
      <section className="bn-vault-card overflow-hidden rounded-2xl p-6 sm:p-7">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 sm:divide-x sm:divide-white/[0.1]">
          <div>
            <span className="text-xs font-medium text-[#9CA3AF]">{isEn ? 'Bonus Balance' : 'Saldo Bonus'}</span>
            <p className="mt-2 font-mono text-3xl font-bold text-[#F7931A] tabular-nums">
              {formatIDR(data.bonusBalance)}
            </p>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              {isEn ? 'Total accumulated referral commission' : 'Akumulasi komisi referral akun Anda'}
            </p>
          </div>

          <div className="sm:pl-6">
            <span className="text-xs font-medium text-[#9CA3AF]">{isEn ? 'Joined Users' : 'Pengguna Bergabung'}</span>
            <p className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
              {data.joinedCount}
            </p>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              {isEn ? 'Registered with your referral code' : 'Tercatat dari kode referral Anda'}
            </p>
          </div>

          <div className="sm:pl-6">
            <span className="text-xs font-medium text-[#9CA3AF]">{isEn ? 'Active Bonus Plan' : 'Skema Bonus Aktif'}</span>
            <p className="mt-2 text-sm font-semibold text-white">
              {data.config.enabled ? bonusLabel : isEn ? 'Program is currently inactive' : 'Program sedang nonaktif'}
            </p>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              {isEn ? 'Min. deposit:' : 'Min. deposit:'}{' '}
              <span className="font-mono font-semibold text-white tabular-nums">
                {formatIDR(data.config.minDeposit)}
              </span>
            </p>
          </div>
        </div>
      </section>

      <div className="bn-light-panel rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
          {isEn ? 'Your Referral Code & Link' : 'Kode & Link Referral Anda'}
        </h2>
        <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
          {isEn
            ? 'Share this code or link. Referral bonuses follow the active program rules configured by the administrator.'
            : 'Bagikan kode atau link ini. Bonus referral mengikuti aturan yang dikonfigurasi administrator.'}
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Referral Code' : 'Kode Referral'}
            </span>
            <div className="flex items-center gap-2">
              <div className="flex-1 rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] bg-[#F5F6F8] dark:bg-[#131823] px-3.5 py-2.5 font-mono text-sm font-bold text-[#171717] dark:text-[#F4F6FA]">
                {data.referralCode}
              </div>
              <button
                type="button"
                onClick={() => handleCopy('code', data.referralCode)}
                className="btn-press inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] px-4 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F5F6F8] dark:hover:bg-[#1A2130] cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'code' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'code' ? (isEn ? 'Copied' : 'Tersalin') : isEn ? 'Copy' : 'Salin'}
              </button>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Referral Link' : 'Link Referral'}
            </span>
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <div className="min-w-0 flex-1 truncate rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] bg-[#F5F6F8] dark:bg-[#131823] px-3.5 py-2.5 font-mono text-xs text-[#171717] dark:text-[#F4F6FA]">
                {referralLink}
              </div>
              <button
                type="button"
                onClick={() => handleCopy('link', referralLink)}
                className="btn-press inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] px-3.5 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F5F6F8] dark:hover:bg-[#1A2130] cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'link' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {isEn ? 'Copy' : 'Salin'}
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="btn-press bn-amber-glow inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#F7931A] px-3.5 text-xs font-semibold text-white hover:bg-[#DF810E] cursor-pointer whitespace-nowrap"
              >
                <Share2 className="h-3.5 w-3.5" />
                {isEn ? 'Share' : 'Bagikan'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="bn-light-panel rounded-2xl overflow-hidden">
          <div className="border-b border-[#E4E7EC] dark:border-[#1F2633] px-5 py-4">
            <h3 className="text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Joined Users' : 'Pengguna Bergabung'}
            </h3>
          </div>
          {data.joinedUsers.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <Users className="mx-auto h-7 w-7 text-[#929292] dark:text-[#7C869B]" />
              <p className="mt-2 text-xs text-[#595959] dark:text-[#9CA6B8]">
                {isEn ? 'No users have signed up using your link yet.' : 'Belum ada pengguna yang mendaftar dari link Anda.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E4E7EC] dark:divide-[#1F2633]">
              {data.joinedUsers.map((u) => (
                <li key={u.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium text-[#171717] dark:text-[#F4F6FA]">{u.name}</p>
                    <p className="font-mono text-xs text-[#595959] dark:text-[#9CA6B8]">{u.emailMasked}</p>
                  </div>
                  <span className="text-xs text-[#595959] dark:text-[#9CA6B8] tabular-nums">{formatDateTime(u.joinedAt, lang)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bn-light-panel rounded-2xl overflow-hidden">
          <div className="border-b border-[#E4E7EC] dark:border-[#1F2633] px-5 py-4">
            <h3 className="text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Bonus History' : 'Riwayat Bonus'}
            </h3>
          </div>
          {data.bonuses.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">
              {isEn ? 'No referral bonus history yet.' : 'Belum ada riwayat bonus referral.'}
            </div>
          ) : (
            <ul className="divide-y divide-[#E4E7EC] dark:divide-[#1F2633]">
              {data.bonuses.map((b) => (
                <li key={b.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium text-[#171717] dark:text-[#F4F6FA]">{b.referredUserName}</p>
                    <p className="text-xs text-[#595959] dark:text-[#9CA6B8] tabular-nums">{formatDateTime(b.createdAt, lang)}</p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#F7931A] tabular-nums">
                    +{formatIDR(b.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
