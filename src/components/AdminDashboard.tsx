import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  HelpCircle,
  LayoutDashboard,
  Layers,
  Lock,
  LogOut,
  Menu,
  Percent,
  QrCode,
  Send,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DepositRecord,
  NokosOrder,
  PaymentGatewayStatus,
  PlatformSettings,
  ServiceRule,
  SupplierStatus,
  SupportTicket,
  User,
} from '../types';
import { apiRequest, formatDateTime, formatIDR } from '../lib/api';
import {
  addFirestoreTicketReply,
  fetchAllFirestoreDeposits,
  fetchAllFirestoreOrders,
  fetchAllFirestoreTickets,
  fetchAllFirestoreUsers,
  fetchFirestoreSettings,
  saveFirestoreSettings,
  updateFirestoreTicketStatus,
  updateFirestoreUserStatus,
} from '../lib/firestore-data';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';

type AdminTab =
  | 'overview'
  | 'users'
  | 'orders'
  | 'deposits'
  | 'markup'
  | 'services'
  | 'referral'
  | 'tickets'
  | 'settings';

interface AdminUserRow extends User {
  orderCount: number;
  referralCount: number;
}

interface AdminDashboardProps {
  user: User;
  onBackCustomer: () => void;
  onLogout: () => void;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  brandName: 'BitNokos',
  announcement: '',
  telegramSupport: '@bitnokos_support',
  maintenanceMode: false,
  markupType: 'percentage',
  markupValue: 15,
  referralEnabled: true,
  referralBonusType: 'percentage',
  referralBonusValue: 5,
  referralMinDeposit: 20000,
  depositMode: 'manual',
  manualDanaNumber: '',
  manualDanaName: '',
  manualQrisImage: '',
  manualMinDeposit: 10000,
  manualMaxDeposit: 5000000,
  manualExpiryMinutes: 60,
  manualFeeType: 'percentage',
  manualFeeValue: 0,
  manualInstructions: 'Transfer sesuai total tagihan yang tertera lalu klik "Saya Sudah Transfer" agar saldo cepat dikonfirmasi admin.',
  telegramAdminChatId: '',
  telegramChannelId: '',
  telegramNotifyAdminDeposit: true,
  telegramNotifyChannelHistory: true,
  serviceRules: [],
  updatedAt: new Date().toISOString(),
};

export function AdminDashboard({ user, onBackCustomer, onLogout }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [overview, setOverview] = useState<{
    stats: Record<string, number>;
    supplierStatus: SupplierStatus;
    supplierBalance: { balance: number; currency: string } | null;
    paymentStatus: PaymentGatewayStatus;
    telegramStatus?: {
      configured: boolean;
      envAdminChatConfigured: boolean;
      envChannelConfigured: boolean;
    };
    settings: PlatformSettings;
  } | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [orders, setOrders] = useState<NokosOrder[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [referrers, setReferrers] = useState<
    { id: string; name: string; email: string; referralCode: string; joinedCount: number; bonusBalance: number }[]
  >([]);
  const [settingsForm, setSettingsForm] = useState<PlatformSettings | null>(null);
  const [testingTelegram, setTestingTelegram] = useState<'admin' | 'channel' | null>(null);
  const [newRuleCode, setNewRuleCode] = useState('');
  const [newRuleLabel, setNewRuleLabel] = useState('');
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [busyDepositId, setBusyDepositId] = useState<string | null>(null);
  const [rejectNoteMap, setRejectNoteMap] = useState<Record<string, string>>({});
  const [showRejectFor, setShowRejectFor] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  };

  const loadAll = useCallback(async (silent = false) => {
    try {
      const [adminApi, adminDepApi, fsSettings, fsUsers, fsOrders, fsDeposits, fsTickets] = await Promise.all([
        apiRequest<{
          stats: Record<string, number>;
          supplierStatus: SupplierStatus;
          supplierBalance: { balance: number; currency: string } | null;
          paymentStatus: PaymentGatewayStatus;
          telegramStatus?: {
            configured: boolean;
            envAdminChatConfigured: boolean;
            envChannelConfigured: boolean;
          };
          settings: PlatformSettings;
        }>('/api/admin/overview').catch(() => null),
        apiRequest<{ deposits: DepositRecord[]; depositMode?: 'manual' | 'auto' }>('/api/admin/deposits').catch(() => null),
        fetchFirestoreSettings().catch(() => null),
        fetchAllFirestoreUsers().catch(() => []),
        fetchAllFirestoreOrders().catch(() => []),
        fetchAllFirestoreDeposits().catch(() => []),
        fetchAllFirestoreTickets().catch(() => []),
      ]);

      const activeSettings: PlatformSettings = {
        ...DEFAULT_SETTINGS,
        ...(fsSettings ?? {}),
        ...(adminApi?.settings ?? {}),
      };

      const userRows: AdminUserRow[] = fsUsers.map((u) => ({
        ...u,
        orderCount: fsOrders.filter((o) => o.userId === u.id).length,
        referralCount: fsUsers.filter((x) => x.referredBy === u.id).length,
      }));

      const userEmailById = new Map(fsUsers.map((u) => [u.id, u.email]));
      const ordersDecorated = fsOrders.map((o) => ({
        ...o,
        userEmail: o.userEmail ?? userEmailById.get(o.userId) ?? o.userId,
      }));
      const depositByOrderId = new Map<string, DepositRecord>();
      for (const d of fsDeposits) {
        depositByOrderId.set(d.orderId, {
          ...d,
          userEmail: d.userEmail ?? userEmailById.get(d.userId) ?? d.userId,
        });
      }
      for (const d of adminDepApi?.deposits ?? []) {
        depositByOrderId.set(d.orderId, {
          ...d,
          userEmail: d.userEmail ?? userEmailById.get(d.userId) ?? d.userId,
        });
      }
      const depositsDecorated = Array.from(depositByOrderId.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );

      const completedDeposits = depositsDecorated.filter((d) => d.status === 'completed' && d.credited);
      const fsTotalDepositsPaid = completedDeposits.reduce((sum, d) => sum + d.amount, 0);
      const fsTotalDepositsFee = completedDeposits.reduce((sum, d) => sum + (d.feeAmount || 0), 0);
      const completedOrders = fsOrders.filter((o) => o.status === 'completed');
      const activeOrdersList = fsOrders.filter((o) => o.status === 'active');
      const fsRevenue = completedOrders.reduce((sum, o) => sum + (o.totalPrice || 0), 0);
      const fsSupplierCost = completedOrders.reduce((sum, o) => sum + (o.basePrice || 0), 0);
      const fsGrossProfit = Math.max(0, fsRevenue - fsSupplierCost);
      const fsReferralBonuses = fsUsers.reduce((sum, u) => sum + (u.bonusBalance || 0), 0);
      const fsActiveEscrow = activeOrdersList.reduce((sum, o) => sum + (o.totalPrice || 0), 0);
      const fsTotalUserBalances = fsUsers.reduce((sum, u) => sum + u.balance, 0);

      const useServerFinancials =
        (adminApi?.stats?.completedOrdersCount ?? 0) >= completedOrders.length && adminApi?.stats != null;
      const totalRevenue = useServerFinancials ? (adminApi.stats.totalRevenue ?? fsRevenue) : fsRevenue;
      const totalSupplierCost = useServerFinancials
        ? (adminApi.stats.totalSupplierCost ?? fsSupplierCost)
        : fsSupplierCost;
      const grossProfit = useServerFinancials ? (adminApi.stats.grossProfit ?? fsGrossProfit) : fsGrossProfit;
      const totalReferralBonuses = Math.max(adminApi?.stats?.totalReferralBonuses ?? 0, fsReferralBonuses);
      const netProfit = grossProfit - totalReferralBonuses;
      const activeOrderEscrow = Math.max(adminApi?.stats?.activeOrderEscrow ?? 0, fsActiveEscrow);
      const totalUserBalances = Math.max(adminApi?.stats?.totalUserBalances ?? 0, fsTotalUserBalances);

      setOverview({
        stats: {
          totalUsers: Math.max(fsUsers.length, adminApi?.stats?.totalUsers ?? 0),
          activeUsers: Math.max(
            fsUsers.filter((u) => u.status === 'active').length,
            adminApi?.stats?.activeUsers ?? 0,
          ),
          totalOrders: Math.max(fsOrders.length, adminApi?.stats?.totalOrders ?? 0),
          completedOrdersCount: Math.max(completedOrders.length, adminApi?.stats?.completedOrdersCount ?? 0),
          activeOrders: Math.max(activeOrdersList.length, adminApi?.stats?.activeOrders ?? 0),
          totalDepositsPaid: Math.max(fsTotalDepositsPaid, adminApi?.stats?.totalDepositsPaid ?? 0),
          totalDepositsFee: Math.max(fsTotalDepositsFee, adminApi?.stats?.totalDepositsFee ?? 0),
          totalUserBalances,
          openTickets: Math.max(
            fsTickets.filter((t) => t.status === 'open').length,
            adminApi?.stats?.openTickets ?? 0,
          ),
          totalRevenue,
          totalSupplierCost,
          grossProfit,
          totalReferralBonuses,
          netProfit,
          activeOrderEscrow,
        },
        supplierStatus: adminApi?.supplierStatus ?? {
          provider: 'buynokos',
          envConfigured: false,
          connected: false,
          docsVerified: false,
          missingEnv: [],
          message: 'Menunggu status API admin.',
        },
        supplierBalance: adminApi?.supplierBalance ?? null,
        paymentStatus: adminApi?.paymentStatus ?? {
          provider: 'buynokos',
          baseUrl: 'https://buynokos.com/api/v1',
          apiKeyConfigured: false,
          webhookReady: false,
          liveEnabled: false,
          configured: false,
          missingEnv: [],
          message: 'Status payment gateway belum dimuat.',
        },
        telegramStatus: adminApi?.telegramStatus ?? {
          configured: false,
          envAdminChatConfigured: false,
          envChannelConfigured: false,
        },
        settings: activeSettings,
      });

      if (!silent) {
        setSettingsForm(activeSettings);
      } else {
        setSettingsForm((prev) => prev ?? activeSettings);
      }
      setUsers(userRows);
      setOrders(ordersDecorated);
      setDeposits(depositsDecorated);
      setTickets(fsTickets);
      setReferrers(
        userRows
          .filter((r) => r.referralCount > 0 || r.bonusBalance > 0)
          .map((r) => ({
            id: r.id,
            name: r.name,
            email: r.email,
            referralCode: r.referralCode,
            joinedCount: r.referralCount,
            bonusBalance: r.bonusBalance,
          }))
          .sort((a, b) => b.joinedCount - a.joinedCount),
      );
    } catch (err) {
      if (!silent) {
        flash(err instanceof Error ? err.message : 'Gagal memuat data admin dari Firestore.');
      }
    }
  }, []);

  useEffect(() => {
    loadAll(false);
    const timer = window.setInterval(() => {
      void loadAll(true);
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [loadAll]);

  async function toggleUserStatus(target: AdminUserRow) {
    const next = target.status === 'active' ? 'suspended' : 'active';
    try {
      await updateFirestoreUserStatus(target.id, next);
      flash(`Status ${target.name} diubah menjadi ${next}.`);
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal mengubah status pengguna.');
    }
  }

  async function saveSettings(nextSettings?: PlatformSettings) {
    const payload = nextSettings ?? settingsForm;
    if (!payload) return;
    setSaving(true);
    try {
      const [apiRes] = await Promise.all([
        apiRequest<{ settings: PlatformSettings }>('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),
        saveFirestoreSettings(payload).catch(() => null),
      ]);
      setSettingsForm(apiRes.settings);
      flash('Pengaturan platform & metode deposit tersimpan.');
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  }

  async function testTelegram(target: 'admin' | 'channel') {
    if (!settingsForm) return;
    setTestingTelegram(target);
    try {
      const chatId =
        target === 'admin'
          ? (settingsForm.telegramAdminChatId ?? '').trim()
          : (settingsForm.telegramChannelId ?? '').trim();
      const res = await apiRequest<{ ok: boolean; targetId: string }>('/api/admin/telegram/test', {
        method: 'POST',
        body: JSON.stringify({ target, chatId }),
      });
      flash(
        target === 'admin'
          ? `Pesan tes terkirim ke Admin (${res.targetId})!`
          : `Pesan tes terkirim ke Channel (${res.targetId})!`,
      );
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal mengirim tes Telegram.');
    } finally {
      setTestingTelegram(null);
    }
  }

  async function approveDeposit(orderId: string) {
    setBusyDepositId(orderId);
    try {
      const res = await apiRequest<{ deposit: DepositRecord; alreadyCredited?: boolean }>(
        `/api/admin/deposits/${encodeURIComponent(orderId)}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({ adminNote: 'Mutasi DANA/QRIS terverifikasi admin' }),
        },
      );
      flash(
        res.alreadyCredited
          ? `Deposit ${orderId} sudah pernah dikreditkan sebelumnya.`
          : `Deposit ${orderId} disetujui! Saldo user bertambah ${formatIDR(res.deposit.amount)}.`,
      );
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menyetujui deposit.');
    } finally {
      setBusyDepositId(null);
    }
  }

  async function rejectDeposit(orderId: string) {
    setBusyDepositId(orderId);
    try {
      const reason = (rejectNoteMap[orderId] ?? '').trim() || 'Transfer belum ditemukan pada mutasi DANA/QRIS.';
      await apiRequest(`/api/admin/deposits/${encodeURIComponent(orderId)}/reject`, {
        method: 'POST',
        body: JSON.stringify({ adminNote: reason }),
      });
      setShowRejectFor(null);
      setRejectNoteMap((prev) => ({ ...prev, [orderId]: '' }));
      flash(`Deposit ${orderId} ditolak.`);
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal menolak deposit.');
    } finally {
      setBusyDepositId(null);
    }
  }

  function handleQrisUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !settingsForm) return;
    if (!file.type.startsWith('image/')) {
      flash('Pilih file gambar PNG, JPG, atau WEBP untuk QRIS.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 640;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        setSettingsForm((prev) => (prev ? { ...prev, manualQrisImage: dataUrl } : prev));
        flash('Gambar QRIS dimuat. Klik "Simpan Pengaturan" untuk menerapkan.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function replyTicket(ticketId: string) {
    const msg = (replyMap[ticketId] ?? '').trim();
    if (!msg) return;
    try {
      await addFirestoreTicketReply({
        ticketId,
        authorId: user.id,
        authorName: `${user.name} (Admin)`,
        authorRole: 'admin',
        message: msg,
      });
      setReplyMap((prev) => ({ ...prev, [ticketId]: '' }));
      flash('Balasan admin terkirim.');
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal membalas tiket.');
    }
  }

  async function updateTicketStatus(ticketId: string, status: 'open' | 'answered' | 'closed') {
    try {
      await updateFirestoreTicketStatus(ticketId, status);
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Gagal memperbarui status tiket.');
    }
  }

  function addServiceRule() {
    if (!settingsForm || !newRuleCode.trim() || !newRuleLabel.trim()) return;
    const code = newRuleCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!code) return;
    const newRule: ServiceRule = {
      serviceCode: code,
      label: newRuleLabel.trim(),
      enabled: true,
      customMarkupValue: null,
      updatedAt: new Date().toISOString(),
    };
    const next = {
      ...settingsForm,
      serviceRules: [...settingsForm.serviceRules.filter((r) => r.serviceCode !== code), newRule],
    };
    setSettingsForm(next);
    setNewRuleCode('');
    setNewRuleLabel('');
  }

  const pendingManualDepositCount = deposits.filter(
    (d) => d.provider === 'manual' && !d.credited && d.status !== 'cancelled' && d.status !== 'expired',
  ).length;

  const navItems: { key: AdminTab; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { key: 'overview', label: 'Statistik Utama', icon: LayoutDashboard },
    { key: 'users', label: 'Manajemen Pengguna', icon: Users },
    { key: 'orders', label: 'Monitoring Pesanan', icon: ShoppingBag },
    { key: 'deposits', label: 'Monitoring Deposit', icon: Wallet, badge: pendingManualDepositCount },
    { key: 'markup', label: 'Markup Harga', icon: Percent },
    { key: 'services', label: 'Pengelolaan Layanan', icon: Layers },
    { key: 'referral', label: 'Manajemen Referral', icon: Users },
    { key: 'tickets', label: 'Tiket Bantuan', icon: HelpCircle },
    { key: 'settings', label: 'Pengaturan Website', icon: Settings },
  ];

  const exampleBase = 5000;
  const exampleMarkup = settingsForm
    ? settingsForm.markupType === 'percentage'
      ? Math.round((exampleBase * settingsForm.markupValue) / 100)
      : settingsForm.markupValue
    : 0;

  return (
    <div className="bn-workspace-canvas min-h-screen flex transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#E2E6EE] dark:border-[#1C2230] bg-[#0A0C11] text-white">
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" showWordmark={false} />
            <span className="text-base font-bold tracking-tight">BitNokos Admin</span>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F7931A] text-white font-semibold'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`inline-flex min-w-[20px] h-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold tabular-nums ${
                      active ? 'bg-white text-[#0A0C11]' : 'bg-[#F7931A] text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4 space-y-2">
          <button
            type="button"
            onClick={onBackCustomer}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 py-2 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard Pelanggan
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium text-white/70 hover:text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar ({user.email})
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="anim-backdrop fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="anim-drawer fixed inset-y-0 left-0 flex w-72 max-w-[82vw] flex-col bg-[#0A0C11] text-white border-r border-[#1C2230]">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
              <span className="text-base font-bold">BitNokos Admin</span>
              <button type="button" onClick={() => setMobileOpen(false)} className="p-1.5">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setTab(item.key);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-sm ${
                      tab === item.key ? 'bg-[#F7931A] text-white font-semibold' : 'text-white/75'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span
                        className={`inline-flex min-w-[20px] h-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold tabular-nums ${
                          tab === item.key ? 'bg-white text-[#0A0C11]' : 'bg-[#F7931A] text-white'
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-white/10 p-4 space-y-2">
              <button
                type="button"
                onClick={onBackCustomer}
                className="w-full rounded-lg border border-white/20 py-2 text-xs font-semibold"
              >
                Dashboard Pelanggan
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E5E8EE]/90 dark:border-[#1E2534] bg-[#FFFFFF]/88 dark:bg-[#0A0D14]/86 backdrop-blur-xl px-4 sm:px-6 lg:px-8 transition-colors">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F7F7F7] dark:hover:bg-[#1A2130] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-bold text-[#171717] dark:text-[#F4F6FA] sm:text-lg">
              {navItems.find((i) => i.key === tab)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {toast && (
              <span className="rounded-lg bg-[#0C0F14] dark:bg-[#F7931A] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#07080B]">
                {toast}
              </span>
            )}
            <ThemeToggle variant="icon" />
          </div>
        </header>

        <main key={tab} className="anim-panel flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1360px] w-full mx-auto space-y-6">
          {/* OVERVIEW */}
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="bn-metric-card card-hover rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B] dark:text-[#8E9AB0]">
                      Total Pengguna
                    </span>
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#F7931A]/25 bg-[#F7931A]/10 text-[#F7931A]">
                      <Users className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F4F6FA] tabular-nums">
                    {overview.stats.totalUsers}
                  </p>
                  <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#8E9AB0]">
                    Aktif: <span className="font-mono font-semibold text-[#0F172A] dark:text-[#CBD5E1]">{overview.stats.activeUsers}</span>
                  </p>
                </div>
                <div className="bn-metric-card card-hover rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B] dark:text-[#8E9AB0]">
                      Total Pesanan
                    </span>
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#38BDF8]/25 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]">
                      <ShoppingBag className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F4F6FA] tabular-nums">
                    {overview.stats.totalOrders}
                  </p>
                  <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#8E9AB0]">
                    Aktif: <span className="font-mono font-semibold text-[#0F172A] dark:text-[#CBD5E1]">{overview.stats.activeOrders}</span>
                  </p>
                </div>
                <div className="bn-metric-card card-hover rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B] dark:text-[#8E9AB0]">
                      Deposit Terverifikasi
                    </span>
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#10B981]/25 bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]">
                      <Wallet className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-mono text-2xl font-bold text-[#0F172A] dark:text-[#F4F6FA] tabular-nums">
                    {formatIDR(overview.stats.totalDepositsPaid)}
                  </p>
                  <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#8E9AB0]">
                    Saldo user: <span className="font-mono font-semibold text-[#0F172A] dark:text-[#CBD5E1]">{formatIDR(overview.stats.totalUserBalances)}</span>
                  </p>
                </div>
                <div className="bn-metric-card card-hover rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B] dark:text-[#8E9AB0]">
                      Saldo Supplier BuyNokos
                    </span>
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#A855F7]/25 bg-[#A855F7]/10 text-[#7C3AED] dark:text-[#C084FC]">
                      <Layers className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-mono text-xl font-bold text-[#0F172A] dark:text-[#F4F6FA] tabular-nums">
                    {overview.supplierBalance
                      ? formatIDR(overview.supplierBalance.balance)
                      : 'Cek di BuyNokos'}
                  </p>
                  <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#8E9AB0]">
                    Tiket terbuka: <span className="font-mono font-semibold text-[#0F172A] dark:text-[#CBD5E1]">{overview.stats.openTickets}</span>
                  </p>
                </div>
              </div>

              {/* Ringkasan Keuangan & Profit Bersih (Aman Ditarik ke DANA) */}
              <div className="bn-vault-card relative overflow-hidden rounded-2xl p-6 text-[#FFFFFF]">
                <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[#F7931A]/10 blur-3xl" />
                <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F7931A]">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Ringkasan Profit & Estimasi Pencairan DANA
                    </div>
                    <p className="mt-2 text-xs text-[#9AA3B2]">
                      Estimasi keuntungan bersih dari {overview.stats.completedOrdersCount ?? 0} pesanan selesai (sudah dikurangi modal supplier & bonus referral).
                    </p>
                    <p
                      className={`mt-3 font-mono text-3xl font-bold tabular-nums ${
                        (overview.stats.netProfit ?? 0) >= 0 ? 'text-[#FFFFFF]' : 'text-[#F87171]'
                      }`}
                    >
                      {formatIDR(overview.stats.netProfit ?? 0)}
                    </p>
                  </div>
                  <div className="flex flex-col items-start gap-2 lg:items-end">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F7931A]/30 bg-[#F7931A]/10 px-3 py-1.5 text-xs font-semibold text-[#F7931A]">
                      {(overview.settings.depositMode ?? 'manual') === 'manual'
                        ? 'Mode Manual DANA/QRIS Aktif (100% langsung ke Anda)'
                        : (overview.stats.netProfit ?? 0) >= 50000
                          ? `Batas tarik BuyNokos: ${formatIDR(Math.min(overview.stats.netProfit ?? 0, 200000))}/hari`
                          : 'Min. withdraw DANA: Rp 50.000'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab((overview.settings.depositMode ?? 'manual') === 'manual' ? 'deposits' : 'settings')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#CBD5E1] transition-colors hover:text-[#F7931A] cursor-pointer"
                    >
                      {(overview.settings.depositMode ?? 'manual') === 'manual'
                        ? 'Cek Antrean Konfirmasi Deposit'
                        : 'Atur Mode Deposit DANA/QRIS'}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="relative mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border border-[#222834] bg-[#131720] p-4">
                    <span className="text-[11px] uppercase tracking-wider text-[#9AA3B2]">Omset Selesai</span>
                    <p className="mt-1.5 font-mono text-lg font-bold text-[#FFFFFF] tabular-nums">
                      {formatIDR(overview.stats.totalRevenue ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6B7280]">
                      Modal supplier: {formatIDR(overview.stats.totalSupplierCost ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#222834] bg-[#131720] p-4">
                    <span className="text-[11px] uppercase tracking-wider text-[#9AA3B2]">Profit Kotor (Markup)</span>
                    <p className="mt-1.5 font-mono text-lg font-bold text-[#34D399] tabular-nums">
                      {formatIDR(overview.stats.grossProfit ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6B7280]">
                      Bonus referral: -{formatIDR(overview.stats.totalReferralBonuses ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#222834] bg-[#131720] p-4">
                    <span className="text-[11px] uppercase tracking-wider text-[#9AA3B2]">Kewajiban Saldo User</span>
                    <p className="mt-1.5 font-mono text-lg font-bold text-[#FBBF24] tabular-nums">
                      {formatIDR(overview.stats.totalUserBalances ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6B7280]">
                      Cadangkan untuk modal OTP
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#222834] bg-[#131720] p-4">
                    <span className="text-[11px] uppercase tracking-wider text-[#9AA3B2]">Escrow Order Aktif</span>
                    <p className="mt-1.5 font-mono text-lg font-bold text-[#CBD5E1] tabular-nums">
                      {formatIDR(overview.stats.activeOrderEscrow ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6B7280]">
                      {overview.stats.activeOrders ?? 0} order menunggu OTP/refund
                    </p>
                  </div>
                </div>

                <div className="relative mt-4 flex items-start gap-2.5 rounded-xl border border-[#222834] bg-[#11141B] px-4 py-3 text-xs text-[#9AA3B2]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F7931A]" />
                  {(overview.settings.depositMode ?? 'manual') === 'manual' ? (
                    <p>
                      Mode <strong className="text-[#FFFFFF]">Deposit Manual DANA/QRIS</strong> aktif — 100% uang pelanggan masuk langsung ke akun DANA Anda tanpa potongan atau limit withdraw. Sisihkan dana sebesar <strong className="text-[#FBBF24]">Kewajiban Saldo User + Escrow Order Aktif</strong> untuk mengisi modal stok OTP di BuyNokos.
                    </p>
                  ) : (
                    <p>
                      Mode <strong className="text-[#FFFFFF]">Otomatis Gateway</strong> aktif — uang deposit pelanggan masuk ke saldo BuyNokos terlebih dahulu. Anda bisa beralih ke mode Manual DANA/QRIS kapan saja di menu <strong className="text-[#FFFFFF]">Pengaturan</strong>.
                    </p>
                  )}
                </div>
              </div>

              <div className="bn-metric-card rounded-2xl p-6">
                <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F4F6FA]">Status Integrasi Server</h2>
                <dl className="mt-4 divide-y divide-[#E5E5E5] dark:divide-[#232A38] text-sm">
                  <div className="flex flex-col justify-between gap-1 py-3 sm:flex-row">
                    <dt className="text-[#595959] dark:text-[#9CA6B8]">BuyNokos API Adapter</dt>
                    <dd className="font-medium text-[#171717] dark:text-[#F4F6FA]">
                      {overview.supplierStatus.connected
                        ? overview.supplierStatus.orderLiveEnabled
                          ? 'Terhubung Penuh (S2 Katalog, Order & Cek OTP Aktif)'
                          : 'Katalog & Cek OTP Terhubung (Order Live: Mode Uji)'
                        : 'Belum terhubung (cek BUYNOKOS_API_KEY)'}
                    </dd>
                  </div>
                  <div className="flex flex-col justify-between gap-1 py-3 sm:flex-row">
                    <dt className="text-[#595959] dark:text-[#9CA6B8]">Deposit QRIS BuyNokos</dt>
                    <dd className="font-medium text-[#171717] dark:text-[#F4F6FA]">
                      {overview.paymentStatus.apiKeyConfigured && overview.paymentStatus.webhookReady
                        ? overview.paymentStatus.liveEnabled
                          ? 'Aktif (Live)'
                          : 'Terkonfigurasi (Mode Pengujian)'
                        : 'Belum lengkap (butuh BUYNOKOS_API_KEY & HOOK_SECRET)'}
                    </dd>
                  </div>
                  <div className="flex flex-col justify-between gap-1 py-3 sm:flex-row">
                    <dt className="text-[#595959] dark:text-[#9CA6B8]">Endpoint Webhook Resmi</dt>
                    <dd className="font-mono text-xs text-[#171717] dark:text-[#F4F6FA]">
                      POST /api/webhooks/buynokos
                    </dd>
                  </div>
                  <div className="flex flex-col justify-between gap-1 py-3 sm:flex-row">
                    <dt className="text-[#595959] dark:text-[#9CA6B8]">Integritas Transaksi Supplier</dt>
                    <dd className="inline-flex items-center gap-1.5 font-medium text-[#171717] dark:text-[#F4F6FA]">
                      <Lock className="h-3.5 w-3.5 text-[#F7931A]" />
                      Mode pemantauan hanya baca
                    </dd>
                  </div>
                  <div className="flex flex-col justify-between gap-1 py-3 sm:flex-row">
                    <dt className="text-[#595959] dark:text-[#9CA6B8]">Bot Telegram Notifikasi & Channel</dt>
                    <dd className="font-medium text-[#171717] dark:text-[#F4F6FA]">
                      {overview.telegramStatus?.configured
                        ? 'Terhubung (Token aktif di .env VPS)'
                        : 'Belum diisi (set TELEGRAM_BOT_TOKEN di .env VPS)'}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}

          {/* USERS */}
          {tab === 'users' && (
            <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-[#E5E5E5] dark:border-[#232A38] bg-[#F7F7F7] dark:bg-[#131823] text-xs font-semibold text-[#595959] dark:text-[#9CA6B8]">
                    <tr>
                      <th className="px-5 py-3">Pengguna</th>
                      <th className="px-5 py-3">Peran</th>
                      <th className="px-5 py-3">Saldo</th>
                      <th className="px-5 py-3">Pesanan</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5] dark:divide-[#232A38]">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#171717] dark:text-[#F4F6FA]">{u.name}</p>
                          <p className="text-xs text-[#595959] dark:text-[#9CA6B8]">{u.email}</p>
                        </td>
                        <td className="px-5 py-3.5 text-xs capitalize text-[#171717] dark:text-[#F4F6FA]">{u.role}</td>
                        <td className="px-5 py-3.5 font-mono text-xs text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                          {formatIDR(u.balance)}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-[#595959] dark:text-[#9CA6B8] tabular-nums">
                          {u.orderCount}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-semibold capitalize text-[#171717] dark:text-[#F4F6FA]">
                          {u.status}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {u.id !== user.id ? (
                            <button
                              type="button"
                              onClick={() => toggleUserStatus(u)}
                              className="text-xs font-semibold text-[#F7931A] hover:underline cursor-pointer"
                            >
                              {u.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                          ) : (
                            <span className="text-xs text-[#929292] dark:text-[#7C869B]">Anda</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ORDERS (READ-ONLY) */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFF6EB] dark:bg-[#F7931A]/12 px-4 py-3 text-xs text-[#171717] dark:text-[#F4F6FA]">
                <Lock className="h-4 w-4 shrink-0 text-[#F7931A]" />
                <span>Mode hanya baca: administrator dapat memantau seluruh pesanan tetapi tidak dapat memanipulasi data transaksi supplier.</span>
              </div>
              <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] overflow-hidden">
                {orders.length === 0 ? (
                  <p className="p-10 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">Belum ada pesanan masuk dari supplier.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-sm">
                      <thead className="bg-[#F7F7F7] dark:bg-[#131823] text-xs font-semibold text-[#595959] dark:text-[#9CA6B8]">
                        <tr>
                          <th className="px-5 py-3">ID Pesanan</th>
                          <th className="px-5 py-3">Pengguna</th>
                          <th className="px-5 py-3">Layanan</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E5] dark:divide-[#232A38]">
                        {orders.map((o) => (
                          <tr key={o.id}>
                            <td className="px-5 py-3 font-mono text-xs">{o.id}</td>
                            <td className="px-5 py-3 text-xs">{o.userEmail}</td>
                            <td className="px-5 py-3 text-xs">{o.serviceName} · {o.countryName}</td>
                            <td className="px-5 py-3 text-xs capitalize">{o.status}</td>
                            <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">{formatIDR(o.totalPrice)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* DEPOSITS (MANUAL APPROVAL + READ-ONLY AUTO) */}
          {tab === 'deposits' && (() => {
            const pendingManualCount = deposits.filter(
              (d) => d.provider === 'manual' && !d.credited && d.status === 'pending',
            ).length;
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFF6EB] dark:bg-[#F7931A]/12 px-4 py-3 text-xs text-[#171717] dark:text-[#F4F6FA]">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-4 w-4 shrink-0 text-[#F7931A]" />
                    <span>
                      {pendingManualCount > 0 ? (
                        <>
                          <strong>{pendingManualCount} deposit manual</strong> menunggu pengecekan mutasi DANA / QRIS Anda.
                        </>
                      ) : (
                        'Deposit manual DANA / QRIS disetujui langsung di sini setelah mutasi masuk. Deposit gateway otomatis tetap hanya baca.'
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="font-semibold text-[#F7931A] hover:underline cursor-pointer"
                  >
                    Atur Nomor DANA / QRIS
                  </button>
                </div>

                <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] overflow-hidden">
                  {deposits.length === 0 ? (
                    <p className="p-10 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">Belum ada transaksi deposit.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[780px] text-left text-sm">
                        <thead className="bg-[#F7F7F7] dark:bg-[#131823] text-xs font-semibold text-[#595959] dark:text-[#9CA6B8]">
                          <tr>
                            <th className="px-5 py-3">Order & Metode</th>
                            <th className="px-5 py-3">Pengguna & Catatan</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3 text-right">Saldo Masuk</th>
                            <th className="px-5 py-3 text-right">Total Transfer</th>
                            <th className="px-5 py-3 text-right">Aksi Admin</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E5] dark:divide-[#232A38]">
                          {deposits.map((d) => {
                            const isManual = d.provider === 'manual';
                            const canReview = isManual && !d.credited && d.status !== 'completed' && d.status !== 'cancelled';
                            const isBusy = busyDepositId === d.orderId;
                            return (
                              <tr key={d.orderId} className={canReview && d.customerConfirmedAt ? 'bg-[#FFF9F2]' : ''}>
                                <td className="px-5 py-3">
                                  <p className="font-mono text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">{d.orderId}</p>
                                  <p className="mt-0.5 text-[11px] text-[#595959] dark:text-[#9CA6B8]">
                                    {d.method} · {isManual ? 'Manual Pribadi' : 'Otomatis'}
                                    {d.uniqueCode ? ` · kode +${d.uniqueCode}` : ''}
                                  </p>
                                </td>
                                <td className="px-5 py-3 text-xs">
                                  <p className="font-medium text-[#171717] dark:text-[#F4F6FA]">{d.userEmail}</p>
                                  {d.customerConfirmedAt && (
                                    <p className="mt-0.5 font-semibold text-[#F7931A]">
                                      User konfirmasi sudah transfer
                                    </p>
                                  )}
                                  {d.senderNote && (
                                    <p className="mt-0.5 text-[11px] text-[#595959] dark:text-[#9CA6B8]">Catatan: {d.senderNote}</p>
                                  )}
                                  {d.adminNote && (
                                    <p className="mt-0.5 text-[11px] text-[#737373]">Admin: {d.adminNote}</p>
                                  )}
                                </td>
                                <td className="px-5 py-3 text-xs">
                                  <span
                                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                      d.status === 'completed'
                                        ? 'bg-emerald-50 dark:bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                        : d.status === 'pending'
                                          ? 'bg-amber-50 dark:bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                          : 'bg-[#F3F4F6] text-[#595959] dark:text-[#9CA6B8]'
                                    }`}
                                  >
                                    {d.status === 'completed'
                                      ? 'Lunas'
                                      : d.status === 'pending'
                                        ? 'Menunggu'
                                        : d.status === 'expired'
                                          ? 'Kedaluwarsa'
                                          : 'Ditolak / Batal'}
                                  </span>
                                  <p className="mt-0.5 text-[10px] text-[#737373]">
                                    {d.credited
                                      ? d.creditedSource === 'admin_manual'
                                        ? 'Konfirmasi Admin'
                                        : d.creditedSource === 'webhook'
                                          ? 'Webhook HMAC'
                                          : 'Polling API'
                                      : 'Belum masuk saldo'}
                                  </p>
                                </td>
                                <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                                  {formatIDR(d.amount)}
                                </td>
                                <td className="px-5 py-3 text-right font-mono text-xs font-bold text-[#F7931A] tabular-nums">
                                  {formatIDR(d.payAmount)}
                                </td>
                                <td className="px-5 py-3 text-right">
                                  {canReview ? (
                                    <div className="flex flex-col items-end gap-1.5">
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => approveDeposit(d.orderId)}
                                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                        >
                                          <CheckCircle2 className="h-3.5 w-3.5" />
                                          {isBusy ? 'Proses...' : 'Setujui'}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => setShowRejectFor(showRejectFor === d.orderId ? null : d.orderId)}
                                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-500/30 bg-white dark:bg-[#141923] px-2.5 py-1.5 text-[11px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/15 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                        >
                                          <XCircle className="h-3.5 w-3.5" />
                                          Tolak
                                        </button>
                                      </div>
                                      {showRejectFor === d.orderId && (
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            type="text"
                                            value={rejectNoteMap[d.orderId] ?? ''}
                                            onChange={(e) =>
                                              setRejectNoteMap((prev) => ({ ...prev, [d.orderId]: e.target.value }))
                                            }
                                            placeholder="Alasan (opsional)"
                                            className="w-36 rounded-md border border-[#E5E5E5] dark:border-[#232A38] px-2 py-1 text-[11px]"
                                          />
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => rejectDeposit(d.orderId)}
                                            className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                                          >
                                            Kirim
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-[#929292] dark:text-[#7C869B]">
                                      <Lock className="h-3 w-3" />
                                      {d.credited ? 'Selesai' : 'Hanya Baca'}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* MARKUP */}
          {tab === 'markup' && settingsForm && (
            <div className="max-w-xl rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">Pengaturan Markup Harga Global</h2>
                <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
                  Markup otomatis ditambahkan ke harga dasar supplier BuyNokos pada setiap pemesanan.
                </p>
              </div>
              <div className="flex rounded-lg bg-[#F7F7F7] dark:bg-[#131823] p-1">
                <button
                  type="button"
                  onClick={() => setSettingsForm({ ...settingsForm, markupType: 'percentage' })}
                  className={`flex-1 rounded-md py-2 text-xs font-semibold cursor-pointer ${
                    settingsForm.markupType === 'percentage' ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs' : 'text-[#595959] dark:text-[#9CA6B8]'
                  }`}
                >
                  Persentase (%)
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsForm({ ...settingsForm, markupType: 'fixed' })}
                  className={`flex-1 rounded-md py-2 text-xs font-semibold cursor-pointer ${
                    settingsForm.markupType === 'fixed' ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs' : 'text-[#595959] dark:text-[#9CA6B8]'
                  }`}
                >
                  Nominal Tetap (IDR)
                </button>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]" htmlFor="mk-val">
                  Nilai Markup ({settingsForm.markupType === 'percentage' ? '%' : 'IDR'})
                </label>
                <input
                  id="mk-val"
                  type="number"
                  min={0}
                  value={settingsForm.markupValue}
                  onChange={(e) => setSettingsForm({ ...settingsForm, markupValue: Number(e.target.value) || 0 })}
                  className="w-full min-h-[42px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3.5 font-mono text-sm focus:border-[#F7931A] focus:outline-none tabular-nums"
                />
              </div>
              <div className="rounded-lg bg-[#F7F7F7] dark:bg-[#131823] p-4 text-xs text-[#595959] dark:text-[#9CA6B8]">
                Simulasi contoh harga dasar <span className="font-mono text-[#171717] dark:text-[#F4F6FA]">{formatIDR(exampleBase)}</span> → harga jual{' '}
                <span className="font-mono font-bold text-[#F7931A]">{formatIDR(exampleBase + exampleMarkup)}</span>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSettings()}
                className="min-h-[42px] rounded-lg bg-[#F7931A] px-5 text-sm font-semibold text-white hover:bg-[#DF810E] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Markup'}
              </button>
            </div>
          )}

          {/* SERVICES */}
          {tab === 'services' && settingsForm && (
            <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">Pengelolaan Aturan Layanan</h2>
                <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
                  Tambahkan aturan visibilitas atau override markup per kode layanan supplier.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={newRuleCode}
                  onChange={(e) => setNewRuleCode(e.target.value)}
                  placeholder="Kode layanan dari supplier"
                  className="flex-1 min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 text-sm font-mono"
                />
                <input
                  type="text"
                  value={newRuleLabel}
                  onChange={(e) => setNewRuleLabel(e.target.value)}
                  placeholder="Label tampilan"
                  className="flex-1 min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={addServiceRule}
                  className="rounded-lg bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer whitespace-nowrap"
                >
                  Tambah Aturan
                </button>
              </div>
              {settingsForm.serviceRules.length === 0 ? (
                <p className="rounded-lg bg-[#F7F7F7] dark:bg-[#131823] p-8 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">
                  Belum ada aturan khusus layanan. Semua layanan mengikuti pengaturan global saat API BuyNokos terhubung.
                </p>
              ) : (
                <ul className="divide-y divide-[#E5E5E5] dark:divide-[#232A38] border-y border-[#E5E5E5] dark:border-[#232A38]">
                  {settingsForm.serviceRules.map((rule) => (
                    <li key={rule.serviceCode} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <p className="font-semibold text-[#171717] dark:text-[#F4F6FA]">{rule.label}</p>
                        <p className="font-mono text-xs text-[#595959] dark:text-[#9CA6B8]">{rule.serviceCode}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsForm({
                            ...settingsForm,
                            serviceRules: settingsForm.serviceRules.filter((r) => r.serviceCode !== rule.serviceCode),
                          })
                        }
                        className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        Hapus
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSettings()}
                className="min-h-[42px] rounded-lg bg-[#F7931A] px-5 text-sm font-semibold text-white hover:bg-[#DF810E] cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan Aturan Layanan'}
              </button>
            </div>
          )}

          {/* REFERRAL */}
          {tab === 'referral' && settingsForm && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-6 space-y-4 lg:col-span-5 h-fit">
                <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">Konfigurasi Bonus Referral</h2>
                <label className="flex items-center justify-between text-sm">
                  <span className="text-[#171717] dark:text-[#F4F6FA]">Aktifkan program referral</span>
                  <input
                    type="checkbox"
                    checked={settingsForm.referralEnabled}
                    onChange={(e) => setSettingsForm({ ...settingsForm, referralEnabled: e.target.checked })}
                    className="h-4 w-4 accent-[#F7931A]"
                  />
                </label>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Tipe Bonus</label>
                  <select
                    value={settingsForm.referralBonusType}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        referralBonusType: e.target.value as 'percentage' | 'fixed',
                      })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 text-sm bg-[#FFFFFF] dark:bg-[#0F1218]"
                  >
                    <option value="percentage">Persentase (%)</option>
                    <option value="fixed">Nominal Tetap (IDR)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Nilai Bonus</label>
                  <input
                    type="number"
                    min={0}
                    value={settingsForm.referralBonusValue}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, referralBonusValue: Number(e.target.value) || 0 })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Minimal Deposit (IDR)</label>
                  <input
                    type="number"
                    min={0}
                    value={settingsForm.referralMinDeposit}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, referralMinDeposit: Number(e.target.value) || 0 })
                    }
                    className="w-full min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 font-mono text-sm tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSettings()}
                  className="w-full min-h-[42px] rounded-lg bg-[#F7931A] text-sm font-semibold text-white hover:bg-[#DF810E] cursor-pointer"
                >
                  Simpan Pengaturan Referral
                </button>
              </div>

              <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] overflow-hidden lg:col-span-7">
                <div className="border-b border-[#E5E5E5] dark:border-[#232A38] px-5 py-4">
                  <h3 className="text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">Peringkat Referrer</h3>
                </div>
                {referrers.length === 0 ? (
                  <p className="p-10 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">Belum ada aktivitas referral.</p>
                ) : (
                  <ul className="divide-y divide-[#E5E5E5] dark:divide-[#232A38]">
                    {referrers.map((r) => (
                      <li key={r.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                        <div>
                          <p className="font-semibold text-[#171717] dark:text-[#F4F6FA]">{r.name}</p>
                          <p className="font-mono text-xs text-[#595959] dark:text-[#9CA6B8]">{r.referralCode} · {r.joinedCount} bergabung</p>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#F7931A] tabular-nums">
                          {formatIDR(r.bonusBalance)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* TICKETS */}
          {tab === 'tickets' && (
            <div className="space-y-4">
              {tickets.length === 0 ? (
                <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-10 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">
                  Belum ada tiket bantuan masuk.
                </div>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">{t.subject}</h3>
                        <p className="text-xs text-[#595959] dark:text-[#9CA6B8]">
                          {t.userName} ({t.userEmail}) · {t.category} · {formatDateTime(t.createdAt)}
                        </p>
                      </div>
                      <select
                        value={t.status}
                        onChange={(e) => updateTicketStatus(t.id, e.target.value as 'open' | 'answered' | 'closed')}
                        className="rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-3 py-1.5 text-xs font-semibold"
                      >
                        <option value="open">Open</option>
                        <option value="answered">Answered</option>
                        <option value="closed">Closed</option>
                      </select>
                    </div>
                    <p className="rounded-lg bg-[#F7F7F7] dark:bg-[#131823] p-3 text-xs leading-relaxed text-[#171717] dark:text-[#F4F6FA]">
                      {t.message}
                    </p>
                    {t.replies.map((r) => (
                      <div key={r.id} className="rounded-lg border border-[#E5E5E5] dark:border-[#232A38] p-3 text-xs">
                        <span className="font-semibold text-[#171717] dark:text-[#F4F6FA]">{r.authorName}:</span> {r.message}
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={replyMap[t.id] ?? ''}
                        onChange={(e) => setReplyMap((prev) => ({ ...prev, [t.id]: e.target.value }))}
                        placeholder="Balas sebagai admin..."
                        className="flex-1 min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => replyTicket(t.id)}
                        className="rounded-lg bg-[#F7931A] px-4 text-xs font-semibold text-white hover:bg-[#DF810E] cursor-pointer"
                      >
                        Kirim Balasan
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* WEBSITE SETTINGS */}
          {tab === 'settings' && settingsForm && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-6 space-y-5 lg:col-span-7">
                <div>
                  <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">Metode Deposit &amp; Akun DANA / QRIS Admin</h2>
                  <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
                    Gunakan mode <strong>Manual DANA / QRIS Pribadi</strong> agar 100% uang deposit pelanggan langsung masuk ke akun Anda tanpa limit atau biaya withdraw.
                  </p>
                </div>

                <div className="flex rounded-lg bg-[#F7F7F7] dark:bg-[#131823] p-1">
                  <button
                    type="button"
                    onClick={() => setSettingsForm({ ...settingsForm, depositMode: 'manual' })}
                    className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      (settingsForm.depositMode ?? 'manual') === 'manual'
                        ? 'bg-[#111317] text-[#F7931A] shadow-xs'
                        : 'text-[#595959] dark:text-[#9CA6B8]'
                    }`}
                  >
                    Manual DANA / QRIS Pribadi
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsForm({ ...settingsForm, depositMode: 'auto' })}
                    className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      settingsForm.depositMode === 'auto'
                        ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs'
                        : 'text-[#595959] dark:text-[#9CA6B8]'
                    }`}
                  >
                    Otomatis Gateway (BuyNokos)
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Nomor DANA Penerima</label>
                    <input
                      type="text"
                      value={settingsForm.manualDanaNumber ?? ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, manualDanaNumber: e.target.value })}
                      placeholder="Contoh: 081234567890"
                      className="w-full min-h-[42px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3.5 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Nama Pemilik DANA</label>
                    <input
                      type="text"
                      value={settingsForm.manualDanaName ?? ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, manualDanaName: e.target.value })}
                      placeholder="Contoh: Marvel Yusuf"
                      className="w-full min-h-[42px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
                    Gambar QRIS Pribadi (Opsional)
                  </label>
                  <div className="flex flex-wrap items-start gap-4">
                    {settingsForm.manualQrisImage ? (
                      <div className="relative rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-white p-2">
                        <img
                          src={settingsForm.manualQrisImage}
                          alt="Preview QRIS Admin"
                          className="h-36 w-36 object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setSettingsForm({ ...settingsForm, manualQrisImage: '' })}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-md border border-red-200 dark:border-red-500/30 px-2 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/15 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus QRIS
                        </button>
                      </div>
                    ) : (
                      <div className="flex h-36 w-36 flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D4D8] bg-[#F7F7F7] dark:bg-[#131823] px-3 text-center text-[11px] text-[#737373]">
                        <QrCode className="mb-1.5 h-7 w-7 text-[#929292] dark:text-[#7C869B]" />
                        Belum ada gambar QRIS
                      </div>
                    )}
                    <div className="flex-1 min-w-[200px] space-y-2">
                      <label className="inline-flex items-center gap-2 rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-4 py-2 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F7F7F7] dark:hover:bg-[#1A2130] cursor-pointer">
                        <Upload className="h-3.5 w-3.5 text-[#F7931A]" />
                        Upload QRIS (PNG / JPG)
                        <input type="file" accept="image/*" onChange={handleQrisUpload} className="hidden" />
                      </label>
                      <p className="text-[11px] leading-relaxed text-[#737373]">
                        Gambar otomatis diperkecil agar cepat dimuat pelanggan. Anda bisa mengisi Nomor DANA saja, QRIS saja, atau keduanya.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Min Deposit (IDR)</label>
                    <input
                      type="number"
                      min={1000}
                      value={settingsForm.manualMinDeposit ?? 10000}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, manualMinDeposit: Number(e.target.value) || 10000 })
                      }
                      className="w-full min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Maks Deposit (IDR)</label>
                    <input
                      type="number"
                      min={10000}
                      value={settingsForm.manualMaxDeposit ?? 5000000}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, manualMaxDeposit: Number(e.target.value) || 5000000 })
                      }
                      className="w-full min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Batas Waktu (Menit)</label>
                    <input
                      type="number"
                      min={5}
                      max={1440}
                      value={settingsForm.manualExpiryMinutes ?? 60}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, manualExpiryMinutes: Number(e.target.value) || 60 })
                      }
                      className="w-full min-h-[40px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                </div>

                {/* Pengaturan Biaya Admin Deposit Manual */}
                <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#F7F7F7] dark:bg-[#131823] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Biaya Admin Deposit Manual</p>
                      <p className="text-[11px] text-[#595959] dark:text-[#9CA6B8]">
                        Otomatis ditambahkan ke total transfer pelanggan tanpa kode unik.
                      </p>
                    </div>
                    <span className="rounded-md bg-[#FFF6EB] dark:bg-[#F7931A]/12 px-2 py-0.5 text-[10px] font-semibold text-[#F7931A]">
                      Saran: 1% – 2% atau Rp 250 – Rp 500
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex rounded-lg bg-[#E5E5E5]/70 p-1">
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsForm({
                            ...settingsForm,
                            manualFeeType: 'percentage',
                            manualFeeValue: Math.min(settingsForm.manualFeeValue ?? 0, 50),
                          })
                        }
                        className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          (settingsForm.manualFeeType ?? 'percentage') === 'percentage'
                            ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs'
                            : 'text-[#595959] dark:text-[#9CA6B8]'
                        }`}
                      >
                        Persentase (%)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSettingsForm({ ...settingsForm, manualFeeType: 'fixed' })}
                        className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          settingsForm.manualFeeType === 'fixed'
                            ? 'bg-[#FFFFFF] dark:bg-[#0F1218] text-[#171717] dark:text-[#F4F6FA] shadow-xs'
                            : 'text-[#595959] dark:text-[#9CA6B8]'
                        }`}
                      >
                        Nominal Tetap (Rp)
                      </button>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={(settingsForm.manualFeeType ?? 'percentage') === 'percentage' ? 50 : 100000}
                      step={(settingsForm.manualFeeType ?? 'percentage') === 'percentage' ? 0.1 : 50}
                      value={settingsForm.manualFeeValue ?? 0}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          manualFeeValue: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      placeholder={(settingsForm.manualFeeType ?? 'percentage') === 'percentage' ? 'Misal: 1.5' : 'Misal: 500'}
                      className="w-full min-h-[38px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-3 font-mono text-sm tabular-nums"
                    />
                  </div>
                  {(() => {
                    const exAmount = 20000;
                    const ft = settingsForm.manualFeeType ?? 'percentage';
                    const fv = Math.max(0, Number(settingsForm.manualFeeValue) || 0);
                    const exFee = ft === 'fixed' ? Math.round(fv) : Math.round((exAmount * fv) / 100);
                    return (
                      <p className="text-[11px] text-[#595959] dark:text-[#9CA6B8] tabular-nums">
                        Simulasi deposit <strong className="text-[#171717] dark:text-[#F4F6FA]">{formatIDR(exAmount)}</strong> → Biaya admin{' '}
                        <strong className="text-[#F7931A]">{formatIDR(exFee)}</strong> → Total transfer{' '}
                        <strong className="text-[#171717] dark:text-[#F4F6FA]">{formatIDR(exAmount + exFee)}</strong>
                      </p>
                    );
                  })()}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Instruksi Transfer (Tampil ke Pelanggan)</label>
                  <textarea
                    rows={2}
                    value={settingsForm.manualInstructions ?? ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, manualInstructions: e.target.value })}
                    placeholder='Transfer sesuai total tagihan yang tertera lalu klik "Saya Sudah Transfer"...'
                    className="w-full rounded-lg border border-[#E5E5E5] dark:border-[#232A38] p-3 text-sm"
                  />
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSettings()}
                  className="min-h-[42px] rounded-lg bg-[#F7931A] px-5 text-sm font-semibold text-white hover:bg-[#DF810E] cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pengaturan Deposit & Website'}
                </button>
              </div>

              <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-6 space-y-4 lg:col-span-5 h-fit">
                <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">Pengaturan Website</h2>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Kontak Telegram Support</label>
                  <input
                    type="text"
                    value={settingsForm.telegramSupport}
                    onChange={(e) => setSettingsForm({ ...settingsForm, telegramSupport: e.target.value })}
                    className="w-full min-h-[42px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] px-3.5 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">Pengumuman Banner (Opsional)</label>
                  <textarea
                    rows={3}
                    value={settingsForm.announcement}
                    onChange={(e) => setSettingsForm({ ...settingsForm, announcement: e.target.value })}
                    placeholder="Kosongkan jika tidak ada pengumuman."
                    className="w-full rounded-lg border border-[#E5E5E5] dark:border-[#232A38] p-3 text-sm"
                  />
                </div>
                <label className="flex items-center justify-between text-sm py-1">
                  <span className="text-[#171717] dark:text-[#F4F6FA]">Mode Pemeliharaan</span>
                  <input
                    type="checkbox"
                    checked={settingsForm.maintenanceMode}
                    onChange={(e) => setSettingsForm({ ...settingsForm, maintenanceMode: e.target.checked })}
                    className="h-4 w-4 accent-[#F7931A]"
                  />
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSettings()}
                  className="w-full min-h-[42px] rounded-lg bg-[#111317] px-5 text-sm font-semibold text-white hover:bg-[#1F242D] cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pengaturan Website'}
                </button>
              </div>

              <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] p-6 space-y-4 lg:col-span-12">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="inline-flex items-center gap-2 text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
                      <Bell className="h-4 w-4 text-[#F7931A]" />
                      Notifikasi Admin & Channel Riwayat Telegram
                    </h2>
                    <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
                      Token bot disimpan aman di file <code className="font-mono">.env</code> server (<code className="font-mono">TELEGRAM_BOT_TOKEN</code>). Di sini cukup isi ID chat admin dan channel testimoni/history Anda.
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center self-start rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      overview?.telegramStatus?.configured
                        ? 'bg-[#ECFDF5] dark:bg-emerald-950/40 text-[#059669] dark:text-emerald-300 border border-[#A7F3D0] dark:border-emerald-900'
                        : 'bg-[#FFFBEB] dark:bg-amber-950/40 text-[#B45309] dark:text-amber-300 border border-[#FDE68A] dark:border-amber-900'
                    }`}
                  >
                    {overview?.telegramStatus?.configured ? 'Bot Token Terdeteksi' : 'Menunggu TELEGRAM_BOT_TOKEN di .env'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FAFAFA] dark:bg-[#131720] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-[#F4F6FA]">
                        Notif Admin Pribadi
                      </span>
                      <label className="inline-flex items-center gap-2 text-xs text-[#595959] dark:text-[#9CA6B8]">
                        <input
                          type="checkbox"
                          checked={settingsForm.telegramNotifyAdminDeposit !== false}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, telegramNotifyAdminDeposit: e.target.checked })
                          }
                          className="h-4 w-4 accent-[#F7931A]"
                        />
                        Aktif
                      </label>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#595959] dark:text-[#9CA6B8]">
                        Chat ID Telegram Admin (cek lewat @userinfobot)
                      </label>
                      <input
                        type="text"
                        value={settingsForm.telegramAdminChatId ?? ''}
                        onChange={(e) => setSettingsForm({ ...settingsForm, telegramAdminChatId: e.target.value })}
                        placeholder="contoh: 123456789"
                        className="w-full min-h-[42px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-3.5 font-mono text-sm"
                      />
                    </div>
                    <p className="text-[11px] text-[#595959] dark:text-[#9CA6B8]">
                      Otomatis mengirim pesan saat pelanggan membuat tagihan deposit baru dan saat menekan &ldquo;Saya Sudah Transfer&rdquo;.
                    </p>
                    <button
                      type="button"
                      disabled={testingTelegram !== null}
                      onClick={() => testTelegram('admin')}
                      className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-4 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:border-[#F7931A] cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5 text-[#F7931A]" />
                      {testingTelegram === 'admin' ? 'Mengirim...' : 'Kirim Tes ke Admin'}
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#E5E5E5] dark:border-[#232A38] bg-[#FAFAFA] dark:bg-[#131720] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-[#F4F6FA]">
                        Channel Riwayat / Testimoni
                      </span>
                      <label className="inline-flex items-center gap-2 text-xs text-[#595959] dark:text-[#9CA6B8]">
                        <input
                          type="checkbox"
                          checked={settingsForm.telegramNotifyChannelHistory !== false}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, telegramNotifyChannelHistory: e.target.checked })
                          }
                          className="h-4 w-4 accent-[#F7931A]"
                        />
                        Aktif
                      </label>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#595959] dark:text-[#9CA6B8]">
                        Username / ID Channel (bot wajib dijadikan Admin channel)
                      </label>
                      <input
                        type="text"
                        value={settingsForm.telegramChannelId ?? ''}
                        onChange={(e) => setSettingsForm({ ...settingsForm, telegramChannelId: e.target.value })}
                        placeholder="contoh: @bitnokos_testi atau -1001234567890"
                        className="w-full min-h-[42px] rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-3.5 font-mono text-sm"
                      />
                    </div>
                    <p className="text-[11px] text-[#595959] dark:text-[#9CA6B8]">
                      Otomatis memposting deposit disetujui &amp; order selesai dengan nama pembeli disamarkan (tanpa nomor/OTP).
                    </p>
                    <button
                      type="button"
                      disabled={testingTelegram !== null}
                      onClick={() => testTelegram('channel')}
                      className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#E5E5E5] dark:border-[#232A38] bg-[#FFFFFF] dark:bg-[#0F1218] px-4 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:border-[#F7931A] cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5 text-[#F7931A]" />
                      {testingTelegram === 'channel' ? 'Mengirim...' : 'Kirim Tes ke Channel'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSettings()}
                  className="min-h-[42px] rounded-lg bg-[#F7931A] px-5 text-sm font-semibold text-white hover:bg-[#DF810E] cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pengaturan Telegram'}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
