import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Maximize2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BuyNokosDepositInfo,
  DepositRecord,
  ManualDepositConfig,
  PaymentGatewayStatus,
  User,
  WalletLedgerEntry,
} from '../../types';
import { apiRequest, ApiError, formatDateTime, formatIDR } from '../../lib/api';
import {
  fetchFirestoreUserProfile,
  fetchFirestoreWalletLedger,
  fetchUserDepositsFromFirestore,
  markFirestoreDepositExpired,
  saveFirestoreDepositInvoice,
} from '../../lib/firestore-data';

import { PaginationBar } from '../CatalogIcons';

function isDepositPastExpiry(d: DepositRecord, nowMs: number): boolean {
  if (d.status !== 'pending' || d.credited || !d.expiredAt) return false;
  if (d.provider === 'manual' && d.customerConfirmedAt) return false;
  const expMs = new Date(d.expiredAt).getTime();
  return !Number.isNaN(expMs) && nowMs >= expMs;
}

const PRESET_AMOUNTS: { value: number; label: string }[] = [
  { value: 10_000, label: '10K' },
  { value: 20_000, label: '20K' },
  { value: 50_000, label: '50K' },
  { value: 100_000, label: '100K' },
  { value: 250_000, label: '250K' },
  { value: 500_000, label: '500K' },
];
const DEPOSIT_PAGE_SIZE = 10;

interface DepositViewProps {
  user: User;
  lang: 'id' | 'en';
  onBalanceUpdated?: () => void;
}

export function DepositView({ user, lang, onBalanceUpdated }: DepositViewProps) {
  const isEn = lang === 'en';
  const [balance, setBalance] = useState(user.balance);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [paymentStatus, setPaymentStatus] = useState<PaymentGatewayStatus | null>(null);
  const [depositMode, setDepositMode] = useState<'manual' | 'auto'>('manual');
  const [manualConfig, setManualConfig] = useState<ManualDepositConfig | null>(null);
  const [manualChannel, setManualChannel] = useState<'DANA' | 'QRIS'>('DANA');
  const [senderNote, setSenderNote] = useState('');
  const [confirmingTransfer, setConfirmingTransfer] = useState(false);
  const [cancellingDeposit, setCancellingDeposit] = useState(false);
  const [info, setInfo] = useState<BuyNokosDepositInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);

  const [amount, setAmount] = useState<number>(20_000);
  const [customInput, setCustomInput] = useState('20000');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [historyTab, setHistoryTab] = useState<'deposits' | 'ledger'>('deposits');
  const [depositStatusFilter, setDepositStatusFilter] = useState<'all' | 'pending' | 'completed' | 'expired'>('all');
  const [depositPage, setDepositPage] = useState(1);
  const [ledgerPage, setLedgerPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [now, setNow] = useState(Date.now());
  const expiredSyncRef = useRef<Set<string>>(new Set());

  const syncExpiredToFirestore = useCallback((orderId: string) => {
    if (orderId.startsWith('BNKM-')) return;
    if (expiredSyncRef.current.has(orderId)) return;
    expiredSyncRef.current.add(orderId);
    void markFirestoreDepositExpired(orderId);
  }, []);

  const loadDeposits = useCallback(async () => {
    setLoading(true);
    try {
      const [freshUser, fsDeposits, fsLedger, apiDepRes, infoRes] = await Promise.all([
        fetchFirestoreUserProfile(user.id).catch(() => null),
        fetchUserDepositsFromFirestore(user.id).catch(() => []),
        fetchFirestoreWalletLedger(user.id).catch(() => []),
        apiRequest<{
          deposits: DepositRecord[];
          ledger: WalletLedgerEntry[];
          balance: number;
          paymentStatus: PaymentGatewayStatus;
        }>('/api/deposits').catch(() => null),
        apiRequest<{
          depositMode?: 'manual' | 'auto';
          manualConfig?: ManualDepositConfig;
          paymentStatus: PaymentGatewayStatus;
          info: BuyNokosDepositInfo | null;
          error?: string;
        }>('/api/deposits/info').catch((err) => ({
          depositMode: 'manual' as const,
          manualConfig: undefined,
          paymentStatus: null,
          info: null,
          error: err instanceof ApiError ? err.message : 'Gagal mengambil info deposit.',
        })),
      ]);

      // Merge deposits preferring server-side status/credit truth and enforce overdue expiry
      const checkNowMs = Date.now();
      const depositByOrderId = new Map<string, DepositRecord>();
      for (const d of fsDeposits) depositByOrderId.set(d.orderId, d);
      for (const d of apiDepRes?.deposits ?? []) depositByOrderId.set(d.orderId, d);
      const mergedDeposits = Array.from(depositByOrderId.values())
        .map((d) => {
          if (isDepositPastExpiry(d, checkNowMs)) {
            syncExpiredToFirestore(d.orderId);
            return { ...d, status: 'expired' as const };
          }
          return d;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      // Merge wallet ledger entries preferring server-side atomic credit entries
      const ledgerByKey = new Map<string, WalletLedgerEntry>();
      for (const l of fsLedger) ledgerByKey.set(`${l.orderId}:${l.type}`, l);
      for (const l of apiDepRes?.ledger ?? []) ledgerByKey.set(`${l.orderId}:${l.type}`, l);
      const mergedLedger = Array.from(ledgerByKey.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );

      const resolvedBalance =
        typeof apiDepRes?.balance === 'number'
          ? apiDepRes.balance
          : (freshUser?.balance ?? user.balance);

      setBalance(resolvedBalance);
      setDeposits(mergedDeposits);
      setLedger(mergedLedger);

      if (infoRes.depositMode) {
        setDepositMode(infoRes.depositMode);
      }
      if (infoRes.manualConfig) {
        setManualConfig(infoRes.manualConfig);
        if (!infoRes.manualConfig.danaNumber && infoRes.manualConfig.qrisImage) {
          setManualChannel('QRIS');
        } else if (infoRes.manualConfig.danaNumber) {
          setManualChannel((prev) => (prev === 'QRIS' && !infoRes.manualConfig?.qrisImage ? 'DANA' : prev));
        }
      }

      if (infoRes.paymentStatus) {
        setPaymentStatus(infoRes.paymentStatus);
      } else if (apiDepRes?.paymentStatus) {
        setPaymentStatus(apiDepRes.paymentStatus);
      }

      if (infoRes.info) {
        setInfo(infoRes.info);
        setInfoError(null);
      } else if (infoRes.error && infoRes.depositMode === 'auto') {
        setInfoError(infoRes.error);
      } else {
        setInfoError(null);
      }

      // Focus most recent genuinely active pending deposit automatically if none selected
      setActiveOrderId((prev) => {
        if (prev && mergedDeposits.some((d) => d.orderId === prev)) {
          return prev;
        }
        const pending = mergedDeposits.find((d) => d.status === 'pending');
        return pending ? pending.orderId : null;
      });
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [syncExpiredToFirestore, user.balance, user.id]);

  useEffect(() => {
    loadDeposits();
  }, [loadDeposits]);

  const activeDeposit = useMemo(
    () => deposits.find((d) => d.orderId === activeOrderId) ?? null,
    [deposits, activeOrderId],
  );

  // Live 1s countdown clock + immediate client-side auto-expiry when deadline passes
  useEffect(() => {
    if (!activeDeposit || activeDeposit.status !== 'pending') return;
    if (isDepositPastExpiry(activeDeposit, Date.now())) {
      syncExpiredToFirestore(activeDeposit.orderId);
      setDeposits((prev) =>
        prev.map((d) =>
          d.orderId === activeDeposit.orderId ? { ...d, status: 'expired' as const } : d,
        ),
      );
      setFeedback({
        type: 'info',
        text: isEn
          ? `Invoice ${activeDeposit.orderId} expired because the payment deadline passed.`
          : `Tagihan ${activeDeposit.orderId} telah kedaluwarsa karena melewati batas waktu pembayaran.`,
      });
      return;
    }
    const timer = window.setInterval(() => {
      const tick = Date.now();
      setNow(tick);
      if (isDepositPastExpiry(activeDeposit, tick)) {
        window.clearInterval(timer);
        syncExpiredToFirestore(activeDeposit.orderId);
        setDeposits((prev) =>
          prev.map((d) =>
            d.orderId === activeDeposit.orderId ? { ...d, status: 'expired' as const } : d,
          ),
        );
        setFeedback({
          type: 'info',
          text: isEn
            ? `Invoice ${activeDeposit.orderId} expired because the payment deadline passed.`
            : `Tagihan ${activeDeposit.orderId} telah kedaluwarsa karena melewati batas waktu pembayaran.`,
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeDeposit, syncExpiredToFirestore]);

  const pollStatus = useCallback(
    async (orderId: string, manual = false) => {
      if (manual) setCheckingStatus(true);
      try {
        const res = await apiRequest<{
          deposit: DepositRecord;
          balance: number;
          alreadyCredited?: boolean;
        }>(`/api/deposits/status?order_id=${encodeURIComponent(orderId)}`);

        setBalance(res.balance);
        setDeposits((prev) => prev.map((d) => (d.orderId === orderId ? res.deposit : d)));

        if (res.deposit.status === 'completed') {
          setFeedback({
            type: 'success',
            text: isEn
              ? `Payment ${res.deposit.orderId} verified. Internal balance increased by ${formatIDR(res.deposit.amount)}.`
              : `Pembayaran ${res.deposit.orderId} berhasil diverifikasi. Saldo internal bertambah ${formatIDR(res.deposit.amount)}.`,
          });
          onBalanceUpdated?.();
          await loadDeposits();
        } else if (res.deposit.status === 'expired') {
          syncExpiredToFirestore(res.deposit.orderId);
          setFeedback({
            type: 'info',
            text: isEn ? `Invoice ${res.deposit.orderId} has expired.` : `Tagihan ${res.deposit.orderId} telah kedaluwarsa.`,
          });
        } else if (res.deposit.status === 'cancelled') {
          setFeedback({
            type: 'info',
            text: isEn ? `Invoice ${res.deposit.orderId} was cancelled.` : `Tagihan ${res.deposit.orderId} dibatalkan.`,
          });
        }
      } catch (err) {
        // Fallback expiry if server store was reset (404) but invoice deadline has already passed
        const localMatch = deposits.find((d) => d.orderId === orderId);
        if (localMatch && isDepositPastExpiry(localMatch, Date.now())) {
          syncExpiredToFirestore(orderId);
          setDeposits((prev) =>
            prev.map((d) => (d.orderId === orderId ? { ...d, status: 'expired' as const } : d)),
          );
          setFeedback({
            type: 'info',
            text: isEn
              ? `Invoice ${orderId} expired because the payment deadline passed.`
              : `Tagihan ${orderId} telah kedaluwarsa karena melewati batas waktu pembayaran.`,
          });
          return;
        }
        if (manual) {
          setFeedback({
            type: 'error',
            text: err instanceof ApiError ? err.message : isEn ? 'Failed to check payment status.' : 'Gagal memeriksa status pembayaran.',
          });
        }
      } finally {
        if (manual) setCheckingStatus(false);
      }
    },
    [deposits, isEn, loadDeposits, onBalanceUpdated, syncExpiredToFirestore],
  );

  // Polling every 5 seconds (max 15 minutes / 180 attempts) until completed, expired, or cancelled
  useEffect(() => {
    if (!activeDeposit || activeDeposit.status !== 'pending') return;
    let attempts = 0;
    const interval = window.setInterval(() => {
      attempts += 1;
      if (attempts > 180) {
        window.clearInterval(interval);
        return;
      }
      pollStatus(activeDeposit.orderId, false);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [activeDeposit, pollStatus]);

  function pickPreset(val: number) {
    setAmount(val);
    setCustomInput(String(val));
    setFeedback(null);
  }

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleDownloadQr(qrImage: string, orderId: string) {
    setDownloadingQr(true);
    try {
      let ext = 'png';
      let objectUrl = '';
      if (qrImage.startsWith('data:')) {
        const mimeMatch = qrImage.match(/^data:image\/([a-zA-Z0-9+]+);/);
        if (mimeMatch?.[1]) {
          ext = mimeMatch[1] === 'jpeg' ? 'jpg' : mimeMatch[1].replace('+xml', '');
        }
        const blob = await fetch(qrImage).then((r) => r.blob());
        objectUrl = URL.createObjectURL(blob);
      } else {
        const res = await fetch(qrImage);
        if (!res.ok) throw new Error('fetch failed');
        const blob = await res.blob();
        if (blob.type.includes('jpeg')) ext = 'jpg';
        else if (blob.type.includes('webp')) ext = 'webp';
        objectUrl = URL.createObjectURL(blob);
      }

      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `bitnokos-qr-${orderId}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setFeedback({
        type: 'success',
        text: isEn
          ? 'QR image saved to your device Downloads.'
          : 'Gambar QR berhasil disimpan ke perangkat Anda.',
      });
    } catch {
      setFeedback({
        type: 'info',
        text: isEn
          ? 'Could not auto-download. Tap Zoom then long-press the QR image to save.'
          : 'Gagal unduh otomatis. Klik Perbesar lalu tekan tahan gambar QR untuk menyimpan.',
      });
    } finally {
      setDownloadingQr(false);
    }
  }

  async function handleCreateDeposit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const payload =
        depositMode === 'manual'
          ? { amount, channel: manualChannel, senderNote: senderNote.trim() || undefined }
          : { amount };
      const res = await apiRequest<{ deposit: DepositRecord }>('/api/deposits', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.deposit.provider !== 'manual') {
        await saveFirestoreDepositInvoice({
          userId: user.id,
          orderId: res.deposit.orderId,
          amount: res.deposit.amount,
          feeAmount: res.deposit.feeAmount,
          payAmount: res.deposit.payAmount,
          qrImage: res.deposit.qrImage,
          expiredAt: res.deposit.expiredAt,
        });
      }
      setDeposits((prev) => [res.deposit, ...prev]);
      setActiveOrderId(res.deposit.orderId);
      setSenderNote('');
      setFeedback({
        type: 'info',
        text:
          res.deposit.provider === 'manual'
            ? isEn
              ? `${res.deposit.method} invoice created. Transfer EXACTLY ${formatIDR(res.deposit.payAmount)} then click "I Have Transferred".`
              : `Tagihan ${res.deposit.method} dibuat. Silakan transfer TEPAT ${formatIDR(res.deposit.payAmount)} lalu klik "Saya Sudah Transfer".`
            : isEn
              ? 'QRIS invoice created. Please pay the exact total before the deadline expires.'
              : 'Tagihan QRIS berhasil dibuat. Silakan lakukan pembayaran sesuai total tagihan sebelum batas waktu berakhir.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : isEn
                ? 'Failed to create deposit invoice.'
                : 'Gagal membuat tagihan deposit.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmTransfer(orderId: string) {
    setConfirmingTransfer(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ deposit: DepositRecord }>(
        `/api/deposits/${encodeURIComponent(orderId)}/confirm-transfer`,
        {
          method: 'POST',
          body: JSON.stringify({ senderNote: senderNote.trim() || undefined }),
        },
      );
      setDeposits((prev) => prev.map((d) => (d.orderId === orderId ? res.deposit : d)));
      setFeedback({
        type: 'success',
        text: isEn
          ? 'Transfer confirmation sent! Admin will check your DANA / QRIS payment and credit your balance shortly.'
          : 'Konfirmasi transfer terkirim! Admin akan segera memeriksa mutasi DANA / QRIS dan menambahkan saldo Anda.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : isEn ? 'Failed to send transfer confirmation.' : 'Gagal mengirim konfirmasi transfer.',
      });
    } finally {
      setConfirmingTransfer(false);
    }
  }

  async function handleCancelManualDeposit(orderId: string) {
    setCancellingDeposit(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ deposit: DepositRecord }>(
        `/api/deposits/${encodeURIComponent(orderId)}/cancel`,
        { method: 'POST' },
      );
      setDeposits((prev) => prev.map((d) => (d.orderId === orderId ? res.deposit : d)));
      setFeedback({
        type: 'info',
        text: isEn ? `Invoice ${orderId} has been cancelled.` : `Tagihan ${orderId} telah dibatalkan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : isEn ? 'Failed to cancel invoice.' : 'Gagal membatalkan tagihan.',
      });
    } finally {
      setCancellingDeposit(false);
    }
  }

  // Fee estimate strictly from official /deposit/info metadata when available
  const estimatedFee = useMemo(() => {
    if (!Number.isFinite(amount) || amount <= 0) return null;
    if (depositMode === 'manual') {
      const fv = Number(manualConfig?.feeValue) || 0;
      if (fv <= 0) return 0;
      return manualConfig?.feeType === 'fixed'
        ? Math.round(fv)
        : Math.round((amount * fv) / 100);
    }
    if (!info) return null;
    const flat = info.feeFlat ?? 0;
    const pct = info.feePercent ?? 0;
    if (info.feeFlat === null && info.feePercent === null) return null;
    return Math.round(flat + (amount * pct) / 100);
  }, [depositMode, info, manualConfig, amount]);

  const estimatedTotal = estimatedFee !== null ? amount + estimatedFee : null;
  const minAllowed = depositMode === 'manual' ? (manualConfig?.minAmount ?? 10_000) : (info?.minAmount ?? 10_000);
  const maxAllowed = depositMode === 'manual' ? (manualConfig?.maxAmount ?? 5_000_000) : (info?.maxAmount ?? 50_000_000);
  const canCreateManual = Boolean(manualConfig?.configured);
  const canCreateLive =
    depositMode === 'manual'
      ? canCreateManual
      : Boolean(paymentStatus?.apiKeyConfigured && paymentStatus?.liveEnabled && (info?.active ?? true));

  function formatCountdown(iso: string | null): string {
    if (!iso) return '--:--';
    const diff = Math.max(0, new Date(iso).getTime() - now);
    const totalSec = Math.floor(diff / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function renderStatusLabel(status: DepositRecord['status']) {
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          {isEn ? 'Completed' : 'Berhasil'}
        </span>
      );
    }
    if (status === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[#F7931A]">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          {isEn ? 'Awaiting Payment' : 'Menunggu Bayar'}
        </span>
      );
    }
    if (status === 'expired') {
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[#595959] dark:text-[#9CA6B8]">
          <XCircle className="h-3.5 w-3.5 shrink-0" />
          {isEn ? 'Expired' : 'Kedaluwarsa'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-red-700 dark:text-red-300">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        {isEn ? 'Cancelled' : 'Dibatalkan'}
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* Readiness / Configuration Banner */}
      {depositMode === 'manual' && manualConfig && !manualConfig.configured && (
        <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#F7931A]" />
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
                {isEn ? 'Transfer Destination Not Configured' : 'Tujuan Transfer Belum Diatur Admin'}
              </h2>
              <p className="text-xs leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
                {isEn
                  ? 'The administrator is still setting up the DANA number or QRIS image. Please try again shortly or contact support.'
                  : 'Admin sedang melengkapi nomor DANA atau gambar QRIS penerima. Silakan coba beberapa saat lagi atau hubungi support.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {depositMode === 'auto' && paymentStatus && (!paymentStatus.apiKeyConfigured || !paymentStatus.liveEnabled) && (
        <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#F7931A]" />
            <div className="min-w-0 space-y-1.5">
              <h2 className="text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
                {!paymentStatus.apiKeyConfigured
                  ? isEn
                    ? 'QRIS Payments Being Prepared'
                    : 'Pembayaran QRIS Sedang Disiapkan'
                  : isEn
                    ? 'Test Mode — Live Deposits Opening Soon'
                    : 'Mode Pengujian — Deposit Langsung Segera Dibuka'}
              </h2>
              <p className="text-xs leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
                {!paymentStatus.apiKeyConfigured
                  ? isEn
                    ? 'Automatic QRIS top-up is being prepared before going live.'
                    : 'Fitur isi saldo otomatis via QRIS sedang dalam tahap persiapan sebelum dibuka.'
                  : isEn
                    ? 'QRIS status checking is ready every 5 seconds, while live transactions remain temporarily locked.'
                    : 'Sistem QRIS sudah siap dengan pengecekan status otomatis setiap 5 detik, namun transaksi uang langsung masih dikunci sementara dalam mode pengujian.'}
              </p>
              {infoError && (
                <p className="pt-1 text-xs text-red-700 dark:text-red-300">{infoError}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/12 text-red-700 dark:text-red-300'
              : feedback.type === 'success'
                ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/12 text-emerald-800'
                : 'border-[#E5E5E5] dark:border-[#232A38] bg-[#FFF6EB] dark:bg-[#F7931A]/12 text-[#171717] dark:text-[#F4F6FA]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Create Deposit Form */}
        <form
          onSubmit={handleCreateDeposit}
          className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-5 sm:p-6 lg:col-span-6 space-y-5 h-fit"
        >
          <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-[#232A38] pb-4">
            <div>
              <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
                {isEn ? 'Top Up BitNokos Balance' : 'Top Up Saldo BitNokos'}
              </h2>
              <p className="text-xs text-[#595959] dark:text-[#9CA6B8]">
                {depositMode === 'manual'
                  ? `${
                      manualConfig?.danaNumber && manualConfig?.qrisImage
                        ? isEn
                          ? 'Direct transfer via DANA or QRIS'
                          : 'Transfer langsung via DANA atau QRIS'
                        : manualConfig?.qrisImage
                          ? isEn
                            ? 'Pay via Scan QRIS'
                            : 'Pembayaran via Scan QRIS'
                          : isEn
                            ? 'Direct transfer via DANA'
                            : 'Transfer langsung via DANA'
                    }${
                      (Number(manualConfig?.feeValue) || 0) > 0
                        ? isEn
                          ? ' · fast admin verification'
                          : ' · verifikasi admin cepat'
                        : isEn
                          ? ' with no admin fee'
                          : ' tanpa biaya admin'
                    }`
                  : isEn
                    ? 'Automatic QRIS payment from any e-wallet or mobile banking app'
                    : 'Pembayaran QRIS otomatis dari seluruh e-wallet dan mobile banking'}
              </p>
            </div>
            <QrCode className="h-5 w-5 text-[#F7931A]" />
          </div>

          {depositMode === 'manual' && manualConfig?.danaNumber && manualConfig?.qrisImage && (
            <div>
              <p className="mb-2 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
                {isEn ? 'Choose Transfer Method' : 'Pilih Metode Transfer'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setManualChannel('DANA')}
                  className={`rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    manualChannel === 'DANA'
                      ? 'border-[#F7931A] bg-[#111317] text-[#F7931A]'
                      : 'border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130]'
                  }`}
                >
                  {isEn ? 'DANA Transfer' : 'Transfer DANA'}
                </button>
                <button
                  type="button"
                  onClick={() => setManualChannel('QRIS')}
                  className={`rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    manualChannel === 'QRIS'
                      ? 'border-[#F7931A] bg-[#111317] text-[#F7931A]'
                      : 'border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130]'
                  }`}
                >
                  Scan QRIS
                </button>
              </div>
            </div>
          )}

          {depositMode === 'manual' && manualConfig?.configured && !(manualConfig.danaNumber && manualConfig.qrisImage) && (
            <div className="flex items-center justify-between rounded-lg border border-[#F7931A]/40 bg-[#111317] px-3.5 py-2.5 text-xs font-semibold text-[#F7931A]">
              <span>{isEn ? 'Payment Method' : 'Metode Pembayaran'}</span>
              <span>{manualConfig.qrisImage ? 'Scan QRIS' : isEn ? 'DANA Transfer' : 'Transfer DANA'}</span>
            </div>
          )}

          <div>
            <p className="mb-2.5 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'Quick Amount' : 'Pilih Nominal Cepat'}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {PRESET_AMOUNTS.map(({ value, label }) => {
                const disabled = value < minAllowed || value > maxAllowed;
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={disabled}
                    onClick={() => pickPreset(value)}
                    className={`btn-press rounded-lg border px-3 py-2.5 font-mono text-xs font-bold transition-colors cursor-pointer tabular-nums disabled:opacity-40 disabled:cursor-not-allowed ${
                      amount === value
                        ? 'border-[#F7931A] bg-[#111317] text-[#F7931A]'
                        : 'border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]" htmlFor="deposit-amount">
              {isEn ? 'Deposit Amount (IDR)' : 'Nominal Deposit (IDR)'}
            </label>
            <input
              id="deposit-amount"
              type="number"
              min={minAllowed}
              max={maxAllowed}
              step={1}
              required
              value={customInput}
              onChange={(e) => {
                setCustomInput(e.target.value);
                setAmount(Math.floor(Number(e.target.value) || 0));
              }}
              className="w-full min-h-[44px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3.5 font-mono text-sm font-semibold text-[#171717] dark:text-[#F4F6FA] focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20 tabular-nums"
            />
            <p className="mt-1.5 text-[11px] text-[#595959] dark:text-[#9CA6B8] tabular-nums">
              Min: {formatIDR(minAllowed)} · {isEn ? 'Max' : 'Maks'}: {formatIDR(maxAllowed)}
              {depositMode === 'manual'
                ? isEn
                  ? ` · Valid for ${manualConfig?.expiryMinutes ?? 60} mins`
                  : ` · Berlaku ${manualConfig?.expiryMinutes ?? 60} menit`
                : info?.expiryMinutes
                  ? isEn
                    ? ` · Valid for ${info.expiryMinutes} mins`
                    : ` · Berlaku ${info.expiryMinutes} menit`
                  : ''}
            </p>
          </div>

          {/* Transparent Pre-Invoice Breakdown */}
          <dl className="divide-y divide-[#E5E5E5] dark:divide-[#232A38] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#F7F7F7] dark:bg-[#131823] px-4 text-xs">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Wallet Credit' : 'Nominal Masuk Wallet'}</dt>
              <dd className="font-mono font-semibold text-[#171717] dark:text-[#F4F6FA] tabular-nums">{formatIDR(amount)}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#595959] dark:text-[#9CA6B8]">
                {depositMode === 'manual'
                  ? isEn
                    ? 'Admin Fee'
                    : 'Biaya Admin'
                  : isEn
                    ? 'Estimated Service Fee'
                    : 'Estimasi Biaya Layanan'}
              </dt>
              <dd className="font-mono text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                {depositMode === 'manual'
                  ? (estimatedFee ?? 0) > 0
                    ? formatIDR(estimatedFee ?? 0)
                    : isEn
                      ? 'Rp 0 (Free)'
                      : 'Rp 0 (Gratis)'
                  : estimatedFee !== null
                    ? `~${formatIDR(estimatedFee)}`
                    : info?.feeDescription ?? (isEn ? 'Per QRIS rate' : 'Mengikuti tarif QRIS')}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-3 text-sm font-bold">
              <dt className="text-[#171717] dark:text-[#F4F6FA]">
                {depositMode === 'manual'
                  ? isEn
                    ? 'Total Transfer'
                    : 'Total Transfer'
                  : isEn
                    ? 'Estimated Total'
                    : 'Perkiraan Total Bayar'}
              </dt>
              <dd className="text-right font-mono text-[#F7931A] tabular-nums">
                {depositMode === 'manual'
                  ? formatIDR(amount + (estimatedFee ?? 0))
                  : estimatedTotal !== null
                    ? `~${formatIDR(estimatedTotal)}`
                    : isEn
                      ? 'Shown after creating'
                      : 'Tampil setelah dibuat'}
                <span className="block text-[10px] font-medium text-[#737373]">
                  {depositMode === 'manual'
                    ? (estimatedFee ?? 0) > 0
                      ? isEn
                        ? 'Includes admin fee'
                        : 'Sudah termasuk biaya admin'
                      : isEn
                        ? 'No extra fee'
                        : 'Tanpa biaya tambahan'
                    : isEn
                      ? '+ unique code / final QRIS fee'
                      : '+ kode unik / biaya QRIS final'}
                </span>
              </dd>
            </div>
          </dl>

          <p className="text-[11px] leading-relaxed text-[#737373]">
            {depositMode === 'manual'
              ? manualConfig?.instructions ??
                (isEn
                  ? 'Transfer the exact total shown, then click "I Have Transferred" so admin can verify quickly.'
                  : 'Transfer sesuai total tagihan yang tertera lalu klik "Saya Sudah Transfer" agar saldo cepat dikonfirmasi admin.')
              : isEn
                ? 'The exact payable amount (including fees & unique verification code if any) will appear on the QRIS invoice.'
                : 'Nominal bayar pasti (termasuk biaya layanan & kode unik verifikasi otomatis bila ada) akan ditampilkan pada tagihan QRIS setelah tombol ditekan.'}
          </p>

          <button
            type="submit"
            disabled={submitting || !canCreateLive}
            className="btn-press w-full min-h-[44px] rounded-lg bg-[#F7931A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#DF810E] disabled:bg-[#E5E5E5] dark:disabled:bg-[#1F2633] dark:bg-[#1F2633] disabled:text-[#595959] dark:disabled:text-[#7C869B] dark:text-[#9CA6B8] disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting
              ? isEn
                ? 'Creating Invoice...'
                : 'Membuat Tagihan...'
              : depositMode === 'manual'
                ? !canCreateManual
                  ? isEn
                    ? 'Waiting for Admin Setup'
                    : 'Menunggu Pengaturan Admin'
                  : isEn
                    ? `Create ${manualChannel} Invoice`
                    : `Buat Tagihan ${manualChannel}`
                : !paymentStatus?.apiKeyConfigured
                  ? isEn
                    ? 'QRIS Being Prepared'
                    : 'QRIS Sedang Disiapkan'
                  : !paymentStatus?.liveEnabled
                    ? isEn
                      ? 'Test Mode (Opening Soon)'
                      : 'Mode Pengujian (Segera Dibuka)'
                    : isEn
                      ? 'Create QRIS Invoice'
                      : 'Buat Tagihan QRIS'}
          </button>

          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F7931A]" />
            <span>
              {depositMode === 'manual'
                ? isEn
                  ? 'After transferring the exact amount, click "I Have Transferred" and your balance will be credited once verified by admin.'
                  : 'Setelah transfer sesuai nominal tepat, klik "Saya Sudah Transfer" dan saldo akan masuk ke akun Anda segera setelah dikonfirmasi admin.'
                : isEn
                  ? 'Your balance will be credited automatically once the payment is verified.'
                  : 'Saldo akan masuk otomatis satu kali ke akun BitNokos Anda segera setelah pembayaran terverifikasi oleh sistem.'}
            </span>
          </div>
        </form>

        {/* Right: Balance + Active QRIS Payment Card */}
        <div className="space-y-5 lg:col-span-6">
          <div className="bn-vault-card flex items-center justify-between overflow-hidden rounded-2xl p-5 sm:p-6">
            <div>
              <span className="text-xs font-medium text-[#9CA3AF]">
                {isEn ? 'Internal Wallet Balance' : 'Saldo Wallet Internal'}
              </span>
              <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold tracking-tight text-white tabular-nums">
                {formatIDR(balance)}
              </p>
              <p className="mt-1 text-[11px] text-[#9CA3AF]">
                {isEn
                  ? 'For BitNokos services only · non-withdrawable'
                  : 'Khusus transaksi layanan BitNokos · tidak dapat ditarik tunai'}
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#F7931A]/15 text-[#F7931A]">
              <Wallet className="h-5 w-5" />
            </div>
          </div>

          {activeDeposit ? (
            <div key={activeDeposit.orderId} className="anim-panel rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-5 sm:p-6 space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#E5E5E5] dark:border-[#232A38] pb-4">
                <div className="min-w-0">
                  <span className="text-xs text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Invoice Number' : 'Nomor Tagihan'}</span>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <p className="break-all font-mono text-xs sm:text-sm font-bold text-[#171717] dark:text-[#F4F6FA]">
                      {activeDeposit.orderId}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopy('oid', activeDeposit.orderId)}
                      className="shrink-0 text-[#929292] dark:text-[#7C869B] hover:text-[#171717] dark:hover:text-white cursor-pointer"
                      aria-label={isEn ? 'Copy Order ID' : 'Salin Order ID'}
                    >
                      {copiedKey === 'oid' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="shrink-0 text-right text-xs">
                  {renderStatusLabel(activeDeposit.status)}
                  {activeDeposit.status === 'pending' && (
                    <p className="mt-1 font-mono font-bold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                      {formatCountdown(activeDeposit.expiredAt)}
                    </p>
                  )}
                </div>
              </div>

              {activeDeposit.status === 'pending' && (
                <div className="flex flex-col items-center gap-4">
                  {activeDeposit.provider === 'manual' && activeDeposit.method === 'DANA' && manualConfig?.danaNumber && (
                    <div className="w-full rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#111317] p-4 text-white">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                            {isEn ? 'Transfer to DANA' : 'Transfer ke DANA'}
                          </span>
                          <p className="mt-1 font-mono text-xl font-bold tracking-wide text-[#F7931A]">
                            {manualConfig.danaNumber}
                          </p>
                          {manualConfig.danaName && (
                            <p className="mt-0.5 text-xs text-[#D1D5DB]">a.n. {manualConfig.danaName}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy('dana', manualConfig.danaNumber)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                        >
                          {copiedKey === 'dana' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                          {isEn ? 'Copy' : 'Salin'}
                        </button>
                      </div>
                    </div>
                  )}

                  {activeDeposit.method === 'QRIS' && (
                    activeDeposit.qrImage ? (
                      <div className="flex w-full flex-col items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setQrZoomOpen(true)}
                          className="group relative w-full max-w-[330px] overflow-hidden rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-white p-2 shadow-sm transition hover:border-[#F7931A] cursor-zoom-in"
                          aria-label={isEn ? 'Enlarge QR code' : 'Perbesar gambar QR'}
                        >
                          <img
                            src={activeDeposit.qrImage}
                            alt={`QR ${activeDeposit.orderId}`}
                            className="mx-auto max-h-[440px] w-full object-contain"
                            referrerPolicy="no-referrer"
                          />
                        </button>
                        <div className="grid w-full max-w-[330px] grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={downloadingQr}
                            onClick={() => handleDownloadQr(activeDeposit.qrImage!, activeDeposit.orderId)}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#F7931A] px-3 text-xs font-semibold text-white transition hover:bg-[#DF810E] disabled:opacity-60 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {downloadingQr
                                ? (isEn ? 'Saving...' : 'Menyimpan...')
                                : (isEn ? 'Download QR' : 'Download QR')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrZoomOpen(true)}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#131823] px-3 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] transition hover:border-[#F7931A] cursor-pointer"
                          >
                            <Maximize2 className="h-3.5 w-3.5 shrink-0 text-[#F7931A]" />
                            <span>{isEn ? 'Zoom' : 'Perbesar'}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex h-56 w-56 flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E5E5] dark:border-[#232A38] bg-[#F7F7F7] dark:bg-[#131823] px-4 text-center">
                        <QrCode className="h-10 w-10 text-[#929292] dark:text-[#7C869B]" />
                        <p className="mt-2 text-xs text-[#595959] dark:text-[#9CA6B8]">
                          {isEn ? 'QRIS image is not available yet. Please refresh.' : 'Gambar QRIS belum tersedia. Silakan coba muat ulang.'}
                        </p>
                      </div>
                    )
                  )}

                  <div className="w-full rounded-lg bg-[#FFF6EB] dark:bg-[#F7931A]/12 p-4 text-center">
                    <span className="block text-xs text-[#595959] dark:text-[#9CA6B8]">
                      {isEn ? 'Exact Total to Pay' : 'Total Pasti yang Harus Dibayar'}
                    </span>
                    <div className="mt-1 flex items-center justify-center gap-2">
                      <span className="font-mono text-2xl font-bold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                        {formatIDR(activeDeposit.payAmount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('pay', String(activeDeposit.payAmount))}
                        className="rounded-md border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-1.5 text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F7F7F7] dark:hover:bg-[#1A2130] cursor-pointer"
                        aria-label={isEn ? 'Copy payable amount' : 'Salin nominal bayar'}
                      >
                        {copiedKey === 'pay' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                      </button>
                    </div>
                    <span className="mt-1 block text-[11px] text-[#737373]">
                      {activeDeposit.provider === 'manual'
                        ? isEn
                          ? 'Transfer the exact total shown so admin can verify your payment quickly.'
                          : 'Transfer sesuai total tagihan agar admin cepat memverifikasi pembayaran Anda.'
                        : isEn
                          ? 'Pay the exact amount so your balance is credited automatically.'
                          : 'Bayar sesuai angka persis agar saldo masuk otomatis tanpa kendala.'}
                    </span>
                  </div>

                  {activeDeposit.provider === 'manual' && (
                    <div className="w-full space-y-2.5">
                      {activeDeposit.customerConfirmedAt ? (
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/12 px-4 py-3 text-center text-xs text-emerald-900">
                          {isEn ? (
                            <><strong>Confirmation sent.</strong> Waiting for admin to verify your transfer.</>
                          ) : (
                            <><strong>Konfirmasi terkirim.</strong> Menunggu admin memverifikasi mutasi DANA / QRIS Anda.</>
                          )}
                        </div>
                      ) : (
                        <>
                          <input
                            type="text"
                            value={senderNote}
                            onChange={(e) => setSenderNote(e.target.value)}
                            placeholder={isEn ? 'Optional note (sender name)' : 'Catatan opsional (nama pengirim DANA)'}
                            className="w-full min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 text-xs"
                          />
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <button
                              type="button"
                              disabled={confirmingTransfer}
                              onClick={() => handleConfirmTransfer(activeDeposit.orderId)}
                              className="btn-press flex-1 min-h-[42px] rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                            >
                              {confirmingTransfer
                                ? isEn
                                  ? 'Sending...'
                                  : 'Mengirim...'
                                : isEn
                                  ? 'I Have Transferred'
                                  : 'Saya Sudah Transfer'}
                            </button>
                            <button
                              type="button"
                              disabled={cancellingDeposit}
                              onClick={() => handleCancelManualDeposit(activeDeposit.orderId)}
                              className="min-h-[42px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-4 text-xs font-semibold text-[#595959] dark:text-[#9CA6B8] hover:bg-[#F7F7F7] dark:hover:bg-[#1A2130] disabled:opacity-50 cursor-pointer"
                            >
                              {cancellingDeposit
                                ? isEn
                                  ? 'Cancelling...'
                                  : 'Membatalkan...'
                                : isEn
                                  ? 'Cancel'
                                  : 'Batalkan'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeDeposit.status === 'completed' && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/12 p-5 text-center">
                  <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
                  <h3 className="mt-2 text-sm font-semibold text-emerald-900">
                    {isEn ? 'Payment Successful' : 'Pembayaran Berhasil'}
                  </h3>
                  <p className="mt-1 text-xs text-emerald-800">
                    {isEn ? 'Your internal balance has increased by ' : 'Saldo internal Anda telah bertambah '}
                    <span className="font-mono font-bold">{formatIDR(activeDeposit.amount)}</span>.
                  </p>
                </div>
              )}

              {(activeDeposit.status === 'expired' || activeDeposit.status === 'cancelled') && (
                <div className="rounded-xl bg-[#F7F7F7] dark:bg-[#131823] p-5 text-center">
                  <XCircle className="mx-auto h-9 w-9 text-[#929292] dark:text-[#7C869B]" />
                  <h3 className="mt-2 text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
                    {activeDeposit.status === 'expired'
                      ? isEn
                        ? 'Invoice Expired'
                        : 'Tagihan Kedaluwarsa'
                      : isEn
                        ? 'Invoice Cancelled'
                        : 'Tagihan Dibatalkan'}
                  </h3>
                  <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
                    {activeDeposit.adminNote
                      ? `${isEn ? 'Note' : 'Catatan'}: ${activeDeposit.adminNote}`
                      : activeDeposit.status === 'expired'
                        ? isEn
                          ? 'The payment deadline has passed. Do not transfer to this invoice — please create a new one.'
                          : 'Batas waktu pembayaran telah berakhir. Jangan transfer ke tagihan ini — silakan buat tagihan baru.'
                        : isEn
                          ? 'This invoice was cancelled. Please create a new deposit invoice if needed.'
                          : 'Tagihan ini telah dibatalkan. Silakan buat tagihan deposit baru bila masih diperlukan.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveOrderId(null)}
                    className="btn-press mt-3 rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-4 py-1.5 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F7F7F7] dark:hover:bg-[#1A2130] cursor-pointer"
                  >
                    {isEn ? 'Close Invoice' : 'Tutup Tagihan'}
                  </button>
                </div>
              )}

              {(() => {
                const extraTotal = Math.max(0, activeDeposit.payAmount - activeDeposit.amount);
                const hasSplit = activeDeposit.feeAmount > 0 && extraTotal > activeDeposit.feeAmount;
                const isManualDep = activeDeposit.provider === 'manual';
                return (
                  <dl className="divide-y divide-[#E5E5E5] dark:divide-[#232A38] border-t border-[#E5E5E5] dark:border-[#232A38] text-xs">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Wallet Credit' : 'Nominal Masuk Wallet'}</dt>
                      <dd className="font-mono font-semibold text-[#171717] dark:text-[#F4F6FA] tabular-nums">{formatIDR(activeDeposit.amount)}</dd>
                    </div>
                    {isManualDep ? (
                      <>
                        <div className="flex justify-between py-2.5">
                          <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Admin Fee' : 'Biaya Admin'}</dt>
                          <dd
                            className={`font-mono tabular-nums ${
                              activeDeposit.feeAmount > 0 ? 'text-[#171717] dark:text-[#F4F6FA]' : 'text-emerald-700 dark:text-emerald-300 font-semibold'
                            }`}
                          >
                            {activeDeposit.feeAmount > 0
                              ? formatIDR(activeDeposit.feeAmount)
                              : isEn
                                ? 'Rp 0 (Free)'
                                : 'Rp 0 (Gratis)'}
                          </dd>
                        </div>
                        {extraTotal > activeDeposit.feeAmount && (
                          <div className="flex justify-between py-2.5">
                            <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Unique Transfer Code' : 'Kode Unik Transfer'}</dt>
                            <dd className="font-mono text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                              {formatIDR(extraTotal - activeDeposit.feeAmount)}
                            </dd>
                          </div>
                        )}
                      </>
                    ) : hasSplit ? (
                      <>
                        <div className="flex justify-between py-2.5">
                          <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'QRIS Service Fee' : 'Biaya Layanan QRIS'}</dt>
                          <dd className="font-mono text-[#171717] dark:text-[#F4F6FA] tabular-nums">{formatIDR(activeDeposit.feeAmount)}</dd>
                        </div>
                        <div className="flex justify-between py-2.5">
                          <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Unique Code / Adjustment' : 'Kode Unik / Penyesuaian'}</dt>
                          <dd className="font-mono text-[#171717] dark:text-[#F4F6FA] tabular-nums">{formatIDR(extraTotal - activeDeposit.feeAmount)}</dd>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between py-2.5">
                        <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Service Fee & Unique Code' : 'Biaya Layanan & Kode Unik'}</dt>
                        <dd className="font-mono text-[#171717] dark:text-[#F4F6FA] tabular-nums">{formatIDR(extraTotal)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between py-2.5">
                      <dt className="font-semibold text-[#171717] dark:text-[#F4F6FA]">{isEn ? 'Exact Total to Pay' : 'Total Bayar Pasti'}</dt>
                      <dd className="font-mono font-bold text-[#F7931A] tabular-nums">{formatIDR(activeDeposit.payAmount)}</dd>
                    </div>
                  </dl>
                );
              })()}

              {activeDeposit.status === 'pending' && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[#595959] dark:text-[#9CA6B8]">
                    {activeDeposit.provider === 'manual'
                      ? isEn
                        ? 'Status updates automatically once approved by admin.'
                        : 'Status diperbarui otomatis saat admin menyetujui.'
                      : isEn
                        ? 'Auto-checking every 5 seconds.'
                        : 'Pengecekan otomatis setiap 5 detik aktif.'}
                  </span>
                  <button
                    type="button"
                    disabled={checkingStatus}
                    onClick={() => pollStatus(activeDeposit.orderId, true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-3.5 py-2 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F7F7F7] dark:hover:bg-[#1A2130] cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                    {isEn ? 'Check Status' : 'Cek Status'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-6 py-12 text-center">
              <QrCode className="mx-auto h-9 w-9 text-[#929292] dark:text-[#7C869B]" />
              <h3 className="mt-3 text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
                {depositMode === 'manual'
                  ? isEn
                    ? 'No active deposit invoice'
                    : 'Belum ada tagihan deposit aktif'
                  : isEn
                    ? 'No active QRIS invoice'
                    : 'Belum ada tagihan QRIS aktif'}
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#595959] dark:text-[#9CA6B8]">
                {depositMode === 'manual'
                  ? isEn
                    ? 'After you create a deposit, transfer details, the exact total, and the confirmation button will appear here.'
                    : 'Setelah Anda membuat deposit, detail pembayaran, total transfer, dan tombol konfirmasi akan tampil di sini.'
                  : isEn
                    ? 'After you create a deposit, the QRIS code, total payment, and countdown timer will appear here with automatic updates every 5 seconds.'
                    : 'Setelah Anda membuat deposit, kode QRIS, total pembayaran, dan hitung mundur akan tampil di sini dengan pembaruan status otomatis setiap 5 detik.'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* History & Wallet Ledger Tabs */}
      <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E5] dark:border-[#232A38] px-5 py-3.5">
          <div className="flex items-center gap-1 rounded-lg bg-[#F7F7F7] dark:bg-[#131823] p-1">
            <button
              type="button"
              onClick={() => setHistoryTab('deposits')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                historyTab === 'deposits' ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs' : 'text-[#595959] dark:text-[#9CA6B8]'
              }`}
            >
              {isEn ? `Deposit History (${deposits.length})` : `Riwayat Deposit (${deposits.length})`}
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('ledger')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                historyTab === 'ledger' ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs' : 'text-[#595959] dark:text-[#9CA6B8]'
              }`}
            >
              {isEn ? `Wallet Ledger (${ledger.length})` : `Mutasi Wallet (${ledger.length})`}
            </button>
          </div>

          <button
            type="button"
            onClick={loadDeposits}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#595959] dark:text-[#9CA6B8] hover:text-[#171717] dark:hover:text-white cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isEn ? 'Refresh' : 'Segarkan'}
          </button>
        </div>

        <div key={historyTab} className="anim-panel">
        {historyTab === 'deposits' ? (() => {
          const depCounts = {
            all: deposits.length,
            pending: deposits.filter((d) => d.status === 'pending').length,
            completed: deposits.filter((d) => d.status === 'completed').length,
            expired: deposits.filter((d) => d.status === 'expired' || d.status === 'cancelled').length,
          };
          const filteredDeposits = deposits.filter((d) => {
            if (depositStatusFilter === 'all') return true;
            if (depositStatusFilter === 'expired') return d.status === 'expired' || d.status === 'cancelled';
            return d.status === depositStatusFilter;
          });
          const safeDepPage = Math.min(depositPage, Math.max(1, Math.ceil(filteredDeposits.length / DEPOSIT_PAGE_SIZE)));
          const pagedDeposits = filteredDeposits.slice(
            (safeDepPage - 1) * DEPOSIT_PAGE_SIZE,
            safeDepPage * DEPOSIT_PAGE_SIZE,
          );
          const filterTabs: { key: 'all' | 'pending' | 'completed' | 'expired'; label: string }[] = [
            { key: 'all', label: isEn ? 'All' : 'Semua' },
            { key: 'pending', label: isEn ? 'Pending' : 'Menunggu' },
            { key: 'completed', label: isEn ? 'Completed' : 'Berhasil' },
            { key: 'expired', label: isEn ? 'Expired' : 'Kedaluwarsa' },
          ];
          return (
            <div>
              {deposits.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 border-b border-[#E5E7EB] dark:border-[#1F2633] px-5 py-2.5">
                  {filterTabs.map((ft) => {
                    const active = depositStatusFilter === ft.key;
                    return (
                      <button
                        key={ft.key}
                        type="button"
                        onClick={() => {
                          setDepositStatusFilter(ft.key);
                          setDepositPage(1);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                          active ? 'bg-[#0C0F14] text-white dark:bg-[#F7931A] dark:text-[#07080B]' : 'text-[#595959] dark:text-[#9CA6B8] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130] hover:text-[#171717] dark:hover:text-white'
                        }`}
                      >
                        <span>{ft.label}</span>
                        <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-[#F7931A]' : 'text-[#929292] dark:text-[#7C869B]'}`}>
                          {depCounts[ft.key]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {filteredDeposits.length === 0 ? (
                <div className="px-6 py-12 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">
                  {isEn ? 'No deposit history in this category.' : 'Belum ada riwayat deposit pada kategori ini.'}
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-sm">
                      <thead className="bg-[#F6F7F9] dark:bg-[#131823] text-xs font-semibold text-[#595959] dark:text-[#9CA6B8]">
                        <tr>
                          <th className="px-5 py-3">Order ID</th>
                          <th className="px-5 py-3">{isEn ? 'Amount' : 'Nominal'}</th>
                          <th className="px-5 py-3">{isEn ? 'Fee' : 'Biaya'}</th>
                          <th className="px-5 py-3">{isEn ? 'Total Paid' : 'Total Bayar'}</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3">{isEn ? 'Verification' : 'Verifikasi'}</th>
                          <th className="px-5 py-3 text-right">{isEn ? 'Time' : 'Waktu'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB]">
                        {pagedDeposits.map((d) => (
                          <tr
                            key={d.id}
                            onClick={() => setActiveOrderId(d.orderId)}
                            className="cursor-pointer hover:bg-[#F6F7F9]/70 dark:hover:bg-[#1A2130]/70"
                          >
                            <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
                              {d.orderId}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                              {formatIDR(d.amount)}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs text-[#595959] dark:text-[#9CA6B8] tabular-nums">
                              {formatIDR(d.feeAmount)}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                              {formatIDR(d.payAmount)}
                            </td>
                            <td className="px-5 py-3.5 text-xs">{renderStatusLabel(d.status)}</td>
                            <td className="px-5 py-3.5 text-xs text-[#595959] dark:text-[#9CA6B8]">
                              {d.credited ? (isEn ? 'Verified' : 'Terverifikasi') : '-'}
                            </td>
                            <td className="px-5 py-3.5 text-right text-xs text-[#595959] dark:text-[#9CA6B8] whitespace-nowrap">
                              {formatDateTime(d.createdAt, lang)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {filteredDeposits.length > DEPOSIT_PAGE_SIZE && (
                    <div className="px-5 pb-4">
                      <PaginationBar
                        page={safeDepPage}
                        totalItems={filteredDeposits.length}
                        pageSize={DEPOSIT_PAGE_SIZE}
                        onPageChange={setDepositPage}
                        lang={lang}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })() : ledger.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">
            {isEn ? 'No internal wallet ledger entries yet.' : 'Belum ada mutasi saldo internal.'}
          </div>
        ) : (() => {
          const safeLedgerPage = Math.min(ledgerPage, Math.max(1, Math.ceil(ledger.length / DEPOSIT_PAGE_SIZE)));
          const pagedLedger = ledger.slice(
            (safeLedgerPage - 1) * DEPOSIT_PAGE_SIZE,
            safeLedgerPage * DEPOSIT_PAGE_SIZE,
          );
          return (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-[#F6F7F9] dark:bg-[#131823] text-xs font-semibold text-[#595959] dark:text-[#9CA6B8]">
                    <tr>
                      <th className="px-5 py-3">Order ID</th>
                      <th className="px-5 py-3">{isEn ? 'Type' : 'Tipe'}</th>
                      <th className="px-5 py-3">{isEn ? 'Source' : 'Sumber'}</th>
                      <th className="px-5 py-3 text-right">{isEn ? 'Amount' : 'Nominal'}</th>
                      <th className="px-5 py-3 text-right">{isEn ? 'Balance After' : 'Saldo Akhir'}</th>
                      <th className="px-5 py-3 text-right">{isEn ? 'Time' : 'Waktu'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {pagedLedger.map((l) => (
                      <tr key={l.id}>
                        <td className="px-5 py-3 font-mono text-xs text-[#171717] dark:text-[#F4F6FA]">{l.orderId}</td>
                        <td className="px-5 py-3 text-xs text-[#171717] dark:text-[#F4F6FA]">
                          {l.type === 'deposit_credit'
                            ? isEn
                              ? 'Deposit Credit'
                              : 'Kredit Deposit'
                            : l.type === 'referral_bonus'
                              ? isEn
                                ? 'Referral Bonus'
                                : 'Bonus Referral'
                              : l.type === 'order_debit'
                                ? isEn
                                  ? 'Number Purchase'
                                  : 'Pembelian Nomor'
                                : isEn
                                  ? 'Refund'
                                  : 'Pengembalian Dana'}
                        </td>
                        <td className="px-5 py-3 text-xs text-[#595959] dark:text-[#9CA6B8]">
                          {l.source === 'admin_manual'
                            ? isEn
                              ? 'Manual Verification'
                              : 'Verifikasi Admin'
                            : isEn
                              ? 'Automated System'
                              : 'Sistem Otomatis'}
                        </td>
                        <td
                          className={`px-5 py-3 text-right font-mono text-xs font-bold tabular-nums ${
                            l.type === 'order_debit' ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {l.type === 'order_debit' ? '-' : '+'}
                          {formatIDR(l.amount)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                          {formatIDR(l.balanceAfter)}
                        </td>
                        <td className="px-5 py-3 text-right text-xs text-[#595959] dark:text-[#9CA6B8] whitespace-nowrap">
                          {formatDateTime(l.createdAt, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {ledger.length > DEPOSIT_PAGE_SIZE && (
                <div className="px-5 pb-4">
                  <PaginationBar
                    page={safeLedgerPage}
                    totalItems={ledger.length}
                    pageSize={DEPOSIT_PAGE_SIZE}
                    onPageChange={setLedgerPage}
                    lang={lang}
                  />
                </div>
              )}
            </>
          );
        })()}
        </div>
      </div>

      {qrZoomOpen && activeDeposit?.qrImage && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setQrZoomOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-bold text-[#171717]">
                  {activeDeposit.orderId}
                </p>
                <p className="text-[11px] text-[#595959]">
                  {formatIDR(activeDeposit.payAmount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E5E5] text-[#171717] hover:bg-[#F5F5F5] cursor-pointer"
                aria-label={isEn ? 'Close' : 'Tutup'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={activeDeposit.qrImage}
              alt={`QR ${activeDeposit.orderId}`}
              className="mx-auto max-h-[68vh] w-full object-contain"
              referrerPolicy="no-referrer"
            />
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={downloadingQr}
                onClick={() => handleDownloadQr(activeDeposit.qrImage!, activeDeposit.orderId)}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#F7931A] px-4 text-xs font-semibold text-white hover:bg-[#DF810E] disabled:opacity-60 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>{downloadingQr ? (isEn ? 'Saving...' : 'Menyimpan...') : (isEn ? 'Download QR' : 'Download QR')}</span>
              </button>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[#E5E5E5] bg-[#F7F7F7] px-4 text-xs font-semibold text-[#171717] hover:bg-[#EAEAEA] cursor-pointer"
              >
                {isEn ? 'Close' : 'Tutup'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
