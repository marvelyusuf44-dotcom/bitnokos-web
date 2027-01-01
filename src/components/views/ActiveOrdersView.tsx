import { useCallback, useEffect, useState } from 'react';
import { Clock, Copy, Check, RefreshCw, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import type { NokosOrder, SupplierStatus, User } from '../../types';
import { apiRequest, ApiError, formatIDR } from '../../lib/api';
import { fetchFirestoreOrders } from '../../lib/firestore-data';
import { CountryFlag, ServiceIcon } from '../CatalogIcons';

interface ActiveOrdersViewProps {
  user: User;
  lang: 'id' | 'en';
  onNavigateOrder: () => void;
  onBalanceUpdated?: () => void;
}

export function ActiveOrdersView({ user, lang, onNavigateOrder, onBalanceUpdated }: ActiveOrdersViewProps) {
  const isEn = lang === 'en';
  const [orders, setOrders] = useState<NokosOrder[]>([]);
  const [supplierStatus, setSupplierStatus] = useState<SupplierStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [resendCooldownUntil, setResendCooldownUntil] = useState<Record<string, number>>({});
  const [cancelCooldownUntil, setCancelCooldownUntil] = useState<Record<string, number>>({});
  const [now, setNow] = useState(Date.now());

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const [fsOrders, apiRes] = await Promise.all([
        fetchFirestoreOrders(user.id).catch(() => []),
        apiRequest<{ orders: NokosOrder[]; supplierStatus: SupplierStatus }>('/api/orders?status=active').catch(() => null),
      ]);
      const byId = new Map<string, NokosOrder>();
      for (const o of fsOrders.filter((x) => x.status === 'active')) byId.set(o.id, o);
      for (const o of apiRes?.orders ?? []) byId.set(o.id, o);
      setOrders(Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      if (apiRes?.supplierStatus) setSupplierStatus(apiRes.supplierStatus);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Failed to load active orders.' : 'Gagal memuat pesanan aktif.',
      });
    } finally {
      setLoading(false);
    }
  }, [isEn, user.id]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Poll active orders every 5 seconds for incoming OTP updates
  useEffect(() => {
    if (orders.length === 0) return;
    const poll = window.setInterval(async () => {
      let refundedDuringPoll = false;
      for (const ord of orders.slice(0, 5)) {
        try {
          const checkRes = await apiRequest<{ refunded?: boolean }>(
            `/api/orders/${ord.id}/check-otp`,
            { method: 'POST' },
          );
          if (checkRes?.refunded) refundedDuringPoll = true;
        } catch {
          // silently retry next interval
        }
      }
      if (refundedDuringPoll) onBalanceUpdated?.();
      await loadOrders();
    }, 5000);
    return () => window.clearInterval(poll);
  }, [orders, loadOrders, onBalanceUpdated]);

  function getCooldownLeft(orderId: string): number {
    const until = resendCooldownUntil[orderId] ?? 0;
    return Math.max(0, Math.ceil((until - now) / 1000));
  }

  function getCancelCooldownLeft(orderId: string): number {
    const until = cancelCooldownUntil[orderId] ?? 0;
    return Math.max(0, Math.ceil((until - now) / 1000));
  }

  function applyResendCooldown(orderId: string, seconds: number) {
    const safeSec = Math.max(1, Math.min(120, Math.round(seconds)));
    setResendCooldownUntil((prev) => ({
      ...prev,
      [orderId]: Date.now() + safeSec * 1000,
    }));
  }

  function applyCancelCooldown(orderId: string, seconds: number) {
    const safeSec = Math.max(1, Math.min(600, Math.round(seconds)));
    setCancelCooldownUntil((prev) => ({
      ...prev,
      [orderId]: Date.now() + safeSec * 1000,
    }));
  }

  async function handleAction(orderId: string, action: 'check-otp' | 'resend-otp' | 'cancel') {
    const actionKey = `${orderId}:${action}`;
    if (busyAction) return;
    setBusyAction(actionKey);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        ok?: boolean;
        message?: string;
        waitSeconds?: number;
        data?: { waitSeconds?: number; expired?: boolean; cooldown?: boolean; hasOtp?: boolean };
      }>(`/api/orders/${orderId}/${action}`, {
        method: 'POST',
      });

      if (action === 'resend-otp' && res?.ok) {
        const waitSec = res.waitSeconds ?? res.data?.waitSeconds ?? 10;
        applyResendCooldown(orderId, waitSec);
        setFeedback({
          type: 'ok',
          text:
            res.message ||
            (isEn
              ? 'Code resent. Checking for new OTP every 5 seconds.'
              : 'Kode dikirim ulang. Sistem mengecek OTP baru setiap 5 detik.'),
        });
      } else if (action === 'cancel' && res?.ok) {
        setFeedback({
          type: 'ok',
          text: res.message || (isEn ? 'Order cancelled successfully.' : 'Pesanan berhasil dibatalkan.'),
        });
        onBalanceUpdated?.();
      } else if (res?.message) {
        setFeedback({
          type: res.ok === false ? 'err' : 'ok',
          text: res.message,
        });
      }
      await loadOrders();
    } catch (err) {
      if (err instanceof ApiError) {
        const payload =
          err.data && typeof err.data === 'object'
            ? (err.data as {
                waitSeconds?: number;
                data?: { waitSeconds?: number; cooldown?: boolean; expired?: boolean; hasOtp?: boolean };
              })
            : null;
        if (err.status === 429 || payload?.data?.cooldown) {
          const match = err.message.match(/(\d+)\s*detik/i);
          const waitSec =
            payload?.data?.waitSeconds ??
            payload?.waitSeconds ??
            (match ? Number(match[1]) : 10);
          if (action === 'resend-otp') applyResendCooldown(orderId, waitSec);
          if (action === 'cancel') applyCancelCooldown(orderId, waitSec);
        }
        setFeedback({ type: 'err', text: err.message });
        if (
          (action === 'resend-otp' && (err.status === 410 || payload?.data?.expired)) ||
          (action === 'cancel' && (err.status === 410 || payload?.data?.hasOtp))
        ) {
          await loadOrders();
        }
      } else {
        setFeedback({ type: 'err', text: isEn ? 'Action failed to execute.' : 'Aksi gagal dijalankan.' });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // clipboard fallback ignored safely
    }
  }

  function formatRemaining(iso: string): string {
    const diff = Math.max(0, new Date(iso).getTime() - now);
    const totalSec = Math.floor(diff / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function getServiceTip(serviceName: string): string | null {
    if (/whatsapp|\bwa\b/i.test(serviceName)) {
      return isEn
        ? 'WhatsApp tip: Save the number to contacts first. If you see "Invite", the number is fresh and ready to register.'
        : 'Tips WhatsApp: Simpan nomor ke kontak terlebih dahulu. Jika muncul opsi "Undang", artinya nomor bersih dan siap didaftarkan.';
    }
    if (/shopee/i.test(serviceName)) {
      return isEn
        ? 'Shopee tip: Make sure to choose "Sign Up / Create New Account", not log in to an existing one.'
        : 'Tips Shopee: Pastikan memilih opsi "Daftar / Buat Akun Baru", bukan masuk ke akun lama.';
    }
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#171717] dark:text-[#F4F6FA]">
            {isEn ? 'OTP Inbox & Active Orders' : 'Kotak OTP & Pesanan Aktif'}
          </h2>
          <p className="text-xs text-[#595959] dark:text-[#9CA6B8]">
            {isEn
              ? 'Copy the virtual number, request SMS in the target app, and watch OTP codes arrive automatically every 5 seconds.'
              : 'Salin nomor virtual, minta SMS di aplikasi tujuan, lalu pantau kode OTP yang masuk otomatis tiap 5 detik.'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadOrders}
          className="btn-press inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] px-4 py-2 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130] cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isEn ? 'Refresh' : 'Segarkan Data'}
        </button>
      </div>

      {feedback && (
        <div
          className={`anim-panel rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/12 text-emerald-800'
              : 'border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/12 text-red-700 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="h-44 animate-pulse rounded-xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218]" />
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] px-6 py-14 text-center">
          <Clock className="mx-auto h-9 w-9 text-[#929292] dark:text-[#7C869B]" />
          <h3 className="mt-3 text-base font-bold text-[#171717] dark:text-[#F4F6FA]">
            {isEn ? 'OTP Inbox is empty' : 'Kotak OTP masih kosong'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
            {supplierStatus && !supplierStatus.connected
              ? isEn
                ? 'Active virtual numbers will appear here once the catalog and ordering are available.'
                : 'Nomor virtual aktif akan tampil di sini setelah katalog dan pemesanan tersedia.'
              : isEn
                ? 'You have no active virtual numbers right now.'
                : 'Belum ada nomor virtual yang sedang aktif pada akun Anda saat ini.'}
          </p>
          <button
            type="button"
            onClick={onNavigateOrder}
            className="btn-press bn-amber-glow mt-5 rounded-xl bg-[#F7931A] px-5 py-2.5 text-xs font-bold text-[#111317] hover:bg-[#FFA436] cursor-pointer"
          >
            {isEn ? 'Open Order Nokos' : 'Buka Order Nokos'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {orders.map((order) => {
            const isExpired = new Date(order.expiresAt).getTime() <= now;
            const cooldownLeft = getCooldownLeft(order.id);
            const cancelCooldownLeft = getCancelCooldownLeft(order.id);
            const hasFirstOtp = Boolean(order.otpCode);
            const canClickResend =
              order.status === 'active' &&
              (order.canResend || hasFirstOtp) &&
              !isExpired &&
              cooldownLeft === 0 &&
              busyAction === null;
            const canClickCancel =
              order.status === 'active' &&
              !hasFirstOtp &&
              !isExpired &&
              cancelCooldownLeft === 0 &&
              busyAction === null;
            const isChecking = busyAction === `${order.id}:check-otp`;
            const isResending = busyAction === `${order.id}:resend-otp`;
            const isCancelling = busyAction === `${order.id}:cancel`;
            const serviceTip = getServiceTip(order.serviceName);

            return (
              <div
                key={order.id}
                className="overflow-hidden rounded-2xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218]"
              >
                <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-12 md:items-center">
                  {/* Left: Service, Phone, Timer */}
                  <div className="space-y-3 md:col-span-7">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <ServiceIcon name={order.serviceName} size="sm" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-bold text-[#171717] dark:text-[#F4F6FA]">{order.serviceName}</span>
                          <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                          <span className="inline-flex items-center gap-1.5 text-[#595959] dark:text-[#9CA6B8]">
                            <CountryFlag name={order.countryName} size="xs" />
                            {order.countryName}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-[#737373]">{order.id}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-2xl font-bold tracking-tight text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                        {order.phoneNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue(`ph:${order.id}`, order.phoneNumber)}
                        className="btn-press inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] px-2.5 py-1.5 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#EBEDF0] cursor-pointer"
                        aria-label={isEn ? 'Copy number' : 'Salin nomor'}
                      >
                        {copiedKey === `ph:${order.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            {isEn ? 'Copied' : 'Tersalin'}
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            {isEn ? 'Copy' : 'Salin'}
                          </>
                        )}
                      </button>
                    </div>

                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
                      <span>
                        Status: <strong className="capitalize text-[#171717] dark:text-[#F4F6FA]">{isEn && order.status === 'active' ? 'Active' : order.status}</strong>
                      </span>
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <span>
                        {isEn ? 'Time left:' : 'Sisa waktu:'}{' '}
                        <strong className="font-mono text-[#F7931A] tabular-nums">
                          {formatRemaining(order.expiresAt)}
                        </strong>
                      </span>
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <span>
                        Total: <strong className="font-mono text-[#171717] dark:text-[#F4F6FA] tabular-nums">{formatIDR(order.totalPrice)}</strong>
                      </span>
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleAction(order.id, 'check-otp')}
                        className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#171717] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2A2E37] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                        {isEn ? 'Check OTP' : 'Cek OTP'}
                      </button>
                      <button
                        type="button"
                        disabled={!canClickResend}
                        title={
                          isEn
                            ? 'Free with no extra charge. Available after the first OTP with a 10s cooldown.'
                            : 'Gratis tanpa memotong saldo. Aktif setelah OTP pertama masuk dengan jeda 10 detik.'
                        }
                        onClick={() => handleAction(order.id, 'resend-otp')}
                        className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] px-3 py-2 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer tabular-nums"
                      >
                        <RotateCcw className={`h-3.5 w-3.5 ${isResending ? 'animate-spin' : ''}`} />
                        {cooldownLeft > 0 ? (isEn ? `Wait ${cooldownLeft}s` : `Tunggu ${cooldownLeft}d`) : 'Resend OTP'}
                      </button>
                      <button
                        type="button"
                        disabled={!canClickCancel}
                        title={
                          isEn
                            ? 'Only available for orders that have not received an OTP yet.'
                            : 'Hanya berlaku untuk pesanan yang belum menerima OTP.'
                        }
                        onClick={() => handleAction(order.id, 'cancel')}
                        className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-500/30 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/15 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer tabular-nums"
                      >
                        <XCircle className={`h-3.5 w-3.5 ${isCancelling ? 'animate-pulse' : ''}`} />
                        {cancelCooldownLeft > 0 ? (isEn ? `Wait ${cancelCooldownLeft}s` : `Tunggu ${cancelCooldownLeft}d`) : isEn ? 'Cancel' : 'Batalkan'}
                      </button>
                    </div>
                  </div>

                  {/* Right: Signature Obsidian OTP Readout Vault */}
                  <div className="bn-otp-vault rounded-xl p-5 text-center md:col-span-5">
                    <span className="block text-[11px] font-medium text-[#9CA3AF]">
                      {hasFirstOtp
                        ? isEn
                          ? 'OTP Code Received'
                          : 'Kode OTP Diterima'
                        : isEn
                          ? 'Waiting for Verification SMS'
                          : 'Menunggu SMS Verifikasi'}
                    </span>
                    <p
                      className={`mt-2 font-mono text-3xl font-bold tracking-[0.26em] tabular-nums ${
                        hasFirstOtp ? 'text-[#F7931A]' : 'text-white/35'
                      }`}
                    >
                      {order.otpCode ?? '------'}
                    </p>
                    {hasFirstOtp ? (
                      <button
                        type="button"
                        onClick={() => copyValue(`otp:${order.id}`, order.otpCode ?? '')}
                        className="btn-press mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#F7931A] px-3.5 py-1.5 text-xs font-bold text-[#111317] hover:bg-[#FFA436] cursor-pointer"
                      >
                        {copiedKey === `otp:${order.id}` ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            {isEn ? 'OTP Copied' : 'OTP Tersalin'}
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            {isEn ? 'Copy OTP Code' : 'Salin Kode OTP'}
                          </>
                        )}
                      </button>
                    ) : (
                      <p className="mt-2.5 text-[11px] text-[#9CA3AF]">
                        {isEn ? 'Auto-checking every 5 seconds' : 'Pemeriksaan otomatis setiap 5 detik'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Mini Usage Guide & App-Specific Reminder */}
                <div className="border-t border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] px-5 py-3 text-[11px] leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <strong className="text-[#171717] dark:text-[#F4F6FA]">{isEn ? 'Quick guide:' : 'Panduan singkat:'}</strong>
                    <span>{isEn ? '01. Copy number' : '01. Salin nomor'}</span>
                    <span aria-hidden="true" className="text-[#CBD5E1]">→</span>
                    <span>{isEn ? '02. Paste in target app' : '02. Tempel di aplikasi tujuan'}</span>
                    <span aria-hidden="true" className="text-[#CBD5E1]">→</span>
                    <span>{isEn ? '03. Request SMS & copy OTP' : '03. Minta SMS & salin kode OTP'}</span>
                  </div>
                  {serviceTip && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-[#171717] dark:text-[#F4F6FA]">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F7931A]" />
                      <span>{serviceTip}</span>
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
