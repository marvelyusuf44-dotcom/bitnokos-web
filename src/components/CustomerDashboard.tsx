import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Clock,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Shield,
  ShoppingCart,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { DashboardSummary, NotificationItem, PublicConfig, User } from '../types';
import { apiRequest, formatDateTime, formatIDR } from '../lib/api';
import {
  fetchFirestoreNotifications,
  fetchFirestoreOrders,
  fetchFirestoreSettings,
  fetchFirestoreUserProfile,
  fetchUserDepositsFromFirestore,
  markAllFirestoreNotificationsRead,
} from '../lib/firestore-data';
import { copy } from '../lib/i18n';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';
import { OverviewView } from './views/OverviewView';
import { OrderNokosView } from './views/OrderNokosView';
import { ActiveOrdersView } from './views/ActiveOrdersView';
import { OrderHistoryView } from './views/OrderHistoryView';
import { DepositView } from './views/DepositView';
import { ReferralView } from './views/ReferralView';
import { ProfileSettingsView } from './views/ProfileSettingsView';
import { HelpCenterView } from './views/HelpCenterView';

type TabKey = 'overview' | 'order' | 'active' | 'history' | 'deposit' | 'referral' | 'profile' | 'help';

interface CustomerDashboardProps {
  user: User;
  onUserUpdated: (user: User) => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

export function CustomerDashboard({
  user,
  onUserUpdated,
  onOpenAdmin,
  onLogout,
}: CustomerDashboardProps) {
  const [tab, setTab] = useState<TabKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const t = copy[user.language];

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const [freshUser, orders, deposits, notifications, fsSettings, pubConfig, apiSummary] = await Promise.all([
        fetchFirestoreUserProfile(user.id).catch(() => null),
        fetchFirestoreOrders(user.id).catch(() => []),
        fetchUserDepositsFromFirestore(user.id).catch(() => []),
        fetchFirestoreNotifications(user.id).catch(() => []),
        fetchFirestoreSettings().catch(() => null),
        apiRequest<PublicConfig>('/api/public/config').catch(() => null),
        apiRequest<DashboardSummary>('/api/dashboard/summary').catch(() => null),
      ]);

      const baseUser = freshUser ? { ...freshUser, role: user.role } : user;
      const resolvedBalance =
        typeof apiSummary?.stats?.balance === 'number'
          ? apiSummary.stats.balance
          : baseUser.balance;
      const resolvedBonus =
        typeof apiSummary?.stats?.bonusBalance === 'number'
          ? apiSummary.stats.bonusBalance
          : baseUser.bonusBalance;
      const activeUser = {
        ...baseUser,
        balance: resolvedBalance,
        bonusBalance: resolvedBonus,
      };
      if (freshUser || apiSummary) onUserUpdated(activeUser);

      const activeOrders = Math.max(
        orders.filter((o) => o.status === 'active').length,
        apiSummary?.stats?.activeOrders ?? 0,
      );
      const completedOrders = Math.max(
        orders.filter((o) => o.status === 'completed').length,
        apiSummary?.stats?.completedOrders ?? 0,
      );
      const cancelledOrders = Math.max(
        orders.filter((o) => o.status === 'cancelled').length,
        apiSummary?.stats?.cancelledOrders ?? 0,
      );
      const expiredOrders = Math.max(
        orders.filter((o) => o.status === 'expired').length,
        apiSummary?.stats?.expiredOrders ?? 0,
      );
      const fsTotalDepositPaid = deposits
        .filter((d) => d.status === 'completed' && d.credited)
        .reduce((sum, d) => sum + d.amount, 0);
      const totalDepositPaid = Math.max(
        fsTotalDepositPaid,
        apiSummary?.stats?.totalDepositPaid ?? 0,
      );

      const mergedOrders = orders.length > 0 ? orders : (apiSummary?.recentOrders ?? []);
      const mergedNotifications = notifications.length > 0 ? notifications : (apiSummary?.notifications ?? []);

      const trend: { date: string; label: string; orders: number; spend: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const dt = new Date();
        dt.setHours(0, 0, 0, 0);
        dt.setDate(dt.getDate() - i);
        const isoPrefix = dt.toISOString().slice(0, 10);
        const label = dt.toLocaleDateString(user.language === 'en' ? 'en-US' : 'id-ID', { weekday: 'short' });
        const matching = mergedOrders.filter((o) => o.createdAt.startsWith(isoPrefix));
        trend.push({
          date: isoPrefix,
          label,
          orders: matching.length,
          spend: matching.reduce((sum, o) => sum + o.totalPrice, 0),
        });
      }

      setSummary({
        user: activeUser,
        stats: {
          balance: activeUser.balance,
          bonusBalance: activeUser.bonusBalance,
          activeOrders,
          completedOrders,
          cancelledOrders,
          expiredOrders,
          totalOrders: Math.max(orders.length, apiSummary?.stats?.totalOrders ?? 0),
          totalDepositPaid,
          unreadNotifications: Math.max(
            notifications.filter((n) => !n.read).length,
            apiSummary?.stats?.unreadNotifications ?? 0,
          ),
        },
        trend,
        recentOrders: mergedOrders.slice(0, 5),
        notifications: mergedNotifications.slice(0, 15),
        supplierStatus: apiSummary?.supplierStatus ?? {
          provider: 'buynokos',
          envConfigured: false,
          connected: Boolean(pubConfig?.catalogReady),
          docsVerified: Boolean(pubConfig?.catalogReady),
          orderLiveEnabled: Boolean(pubConfig?.orderLiveEnabled),
          missingEnv: [],
          message: t.shell.catalogPreparing,
        },
        paymentStatus: apiSummary?.paymentStatus ?? {
          provider: 'buynokos',
          baseUrl: '',
          apiKeyConfigured: Boolean(pubConfig?.paymentLiveEnabled),
          webhookReady: false,
          liveEnabled: Boolean(pubConfig?.paymentLiveEnabled),
          configured: Boolean(pubConfig?.paymentLiveEnabled),
          missingEnv: [],
          message: t.shell.paymentLoading,
        },
        settings: {
          announcement: fsSettings?.announcement ?? pubConfig?.announcement ?? '',
          telegramSupport: fsSettings?.telegramSupport ?? pubConfig?.telegramSupport ?? '@bitnokos_support',
          markupType: fsSettings?.markupType ?? apiSummary?.settings?.markupType ?? 'percentage',
          markupValue: fsSettings?.markupValue ?? apiSummary?.settings?.markupValue ?? 15,
        },
      });
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [onUserUpdated, t.shell.catalogPreparing, t.shell.paymentLoading, user.id, user.language, user.role]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  async function markAllRead() {
    setSummary((prev) =>
      prev
        ? {
            ...prev,
            stats: { ...prev.stats, unreadNotifications: 0 },
            notifications: prev.notifications.map((n) => ({ ...n, read: true })),
          }
        : prev,
    );
    try {
      await Promise.all([
        apiRequest('/api/notifications/read-all', { method: 'POST' }).catch(() => null),
        markAllFirestoreNotificationsRead(user.id).catch(() => null),
      ]);
      await loadSummary();
    } catch {
      // ignore
    }
  }

  const navItems: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
    { key: 'overview', label: t.nav.overview, icon: LayoutDashboard },
    { key: 'order', label: t.nav.order, icon: ShoppingCart },
    { key: 'active', label: t.nav.active, icon: Clock },
    { key: 'history', label: t.nav.history, icon: History },
    { key: 'deposit', label: t.nav.deposit, icon: Wallet },
    { key: 'referral', label: t.nav.referral, icon: Users },
    { key: 'profile', label: t.nav.profile, icon: UserIcon },
    { key: 'help', label: t.nav.help, icon: HelpCircle },
  ];

  const bottomNavItems: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
    { key: 'overview', label: t.bottomNav.overview, icon: LayoutDashboard },
    { key: 'order', label: t.bottomNav.order, icon: ShoppingCart },
    { key: 'active', label: t.bottomNav.active, icon: Clock },
    { key: 'deposit', label: t.bottomNav.deposit, icon: Wallet },
    { key: 'profile', label: t.bottomNav.profile, icon: UserIcon },
  ];

  const currentTitle = navItems.find((i) => i.key === tab)?.label ?? t.nav.overview;
  const unreadCount = summary?.stats.unreadNotifications ?? 0;
  const notifications: NotificationItem[] = summary?.notifications ?? [];

  function selectTab(next: TabKey) {
    setTab(next);
    setMobileMenuOpen(false);
    setNotifOpen(false);
    mainScrollRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="bn-workspace-canvas h-[100dvh] overflow-hidden flex flex-col lg:h-auto lg:min-h-screen lg:overflow-visible lg:flex-row transition-colors">
      {/* Desktop Left Sidebar — Adaptive Precision Vault */}
      <aside className="bn-sidebar-obsidian hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 text-[#0C0F14] dark:text-white">
        <div className="flex h-16 items-center border-b border-[#E2E6EE] dark:border-white/[0.08] px-5">
          <button type="button" onClick={() => selectTab('overview')} className="cursor-pointer">
            <BrandMark size="md" tone="auto" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => selectTab(item.key)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                  active
                    ? 'border-[#F7931A]/35 bg-[#F7931A]/12 text-[#0C0F14] dark:bg-[#F7931A]/15 dark:text-white font-semibold'
                    : 'border-transparent text-[#525B6B] hover:bg-[#F4F6F9] hover:text-[#0C0F14] dark:text-[#9CA6B8] dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#F7931A]' : 'text-[#7C8596] dark:text-[#6B7280]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          {user.role === 'admin' && (
            <div className="pt-4 mt-4 border-t border-[#E2E6EE] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={onOpenAdmin}
                className="flex w-full items-center gap-3 rounded-xl border border-[#F7931A]/35 bg-[#F7931A]/10 px-3.5 py-2.5 text-sm font-semibold text-[#0C0F14] dark:text-white hover:bg-[#F7931A]/20 transition-colors cursor-pointer"
              >
                <Shield className="h-4 w-4 shrink-0 text-[#F7931A]" />
                <span>{t.nav.admin}</span>
              </button>
            </div>
          )}
        </nav>

        {/* Compact Wallet Readout + Theme Switch + Account Footer */}
        <div className="border-t border-[#E2E6EE] dark:border-white/[0.08] p-4 space-y-3">
          <div className="rounded-xl border border-[#E2E6EE] bg-[#F4F6F9] dark:border-white/[0.1] dark:bg-white/[0.04] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#525B6B] dark:text-[#9CA6B8]">{t.shell.walletBalance}</p>
                <p className="mt-0.5 truncate font-mono text-sm font-bold text-[#0C0F14] dark:text-white tabular-nums">
                  {formatIDR(summary?.stats.balance ?? user.balance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => selectTab('deposit')}
                aria-label={t.shell.addDeposit}
                className="btn-press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F7931A] text-[#07080B] hover:bg-[#FFA436] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <ThemeToggle variant="segmented" lang={user.language} className="w-full justify-between" />

          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#0C0F14] dark:text-white">{user.name}</p>
              <p className="truncate text-xs text-[#525B6B] dark:text-[#9CA6B8]">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label={t.nav.logout}
              className="shrink-0 rounded-lg p-2 text-[#525B6B] hover:bg-[#F4F6F9] hover:text-red-500 dark:text-[#9CA6B8] dark:hover:bg-white/[0.08] dark:hover:text-red-400 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer — Adaptive Precision Vault */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="anim-backdrop fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
          <aside className="bn-sidebar-obsidian anim-drawer fixed inset-y-0 left-0 flex w-72 max-w-[84vw] flex-col text-[#0C0F14] dark:text-white">
            <div className="flex h-16 items-center justify-between border-b border-[#E2E6EE] dark:border-white/[0.08] px-5">
              <BrandMark size="sm" tone="auto" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-[#525B6B] hover:bg-[#F4F6F9] dark:text-[#9CA6B8] dark:hover:bg-white/[0.08] dark:hover:text-white cursor-pointer"
                aria-label={t.shell.closeMenu}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectTab(item.key)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#F7931A]/35 bg-[#F7931A]/12 text-[#0C0F14] dark:bg-[#F7931A]/15 dark:text-white font-semibold'
                        : 'border-transparent text-[#525B6B] hover:bg-[#F4F6F9] dark:text-[#9CA6B8] dark:hover:bg-white/[0.06] dark:hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-[#F7931A]' : 'text-[#7C8596] dark:text-[#6B7280]'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAdmin();
                  }}
                  className="mt-4 flex w-full items-center gap-3 rounded-xl border border-[#F7931A]/35 bg-[#F7931A]/10 px-3.5 py-2.5 text-sm font-semibold text-[#0C0F14] dark:text-white cursor-pointer"
                >
                  <Shield className="h-4 w-4 text-[#F7931A]" />
                  <span>{t.nav.admin}</span>
                </button>
              )}
            </nav>
            <div className="border-t border-[#E2E6EE] dark:border-white/[0.08] p-4 space-y-3">
              <div className="rounded-xl border border-[#E2E6EE] bg-[#F4F6F9] dark:border-white/[0.1] dark:bg-white/[0.04] px-3.5 py-2.5">
                <p className="text-[11px] text-[#525B6B] dark:text-[#9CA6B8]">{t.shell.walletBalance}</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-[#0C0F14] dark:text-white tabular-nums">
                  {formatIDR(summary?.stats.balance ?? user.balance)}
                </p>
              </div>
              <ThemeToggle variant="segmented" lang={user.language} className="w-full justify-between" />
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] py-2.5 text-sm font-semibold text-[#0C0F14] hover:bg-[#F4F6F9] dark:border-white/[0.14] dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                {t.nav.logout}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden lg:overflow-visible lg:pl-64">
        {/* Crisp Architectural Topbar */}
        <header className="shrink-0 sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E2E6EE] bg-[#FFFFFF]/92 dark:border-white/[0.08] dark:bg-[#0A0C11]/92 backdrop-blur-xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-[#0C0F14] hover:bg-[#F4F6F9] dark:text-white dark:hover:bg-white/[0.06] lg:hidden cursor-pointer"
              aria-label={t.shell.openMenu}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden shrink-0">
              <BrandMark size="sm" showWordmark={false} tone="auto" />
            </div>
            <h1 className="truncate text-base font-bold tracking-tight text-[#0C0F14] dark:text-[#F5F7FA] sm:text-lg">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-[#E2E6EE] bg-[#F4F6F9] dark:border-[#1F2633] dark:bg-[#11151E] px-3.5 py-1.5">
              <span className="text-xs text-[#525B6B] dark:text-[#8F99AC]">{t.common.balance}:</span>
              <span className="font-mono text-xs font-bold text-[#0C0F14] dark:text-white tabular-nums">
                {formatIDR(summary?.stats.balance ?? user.balance)}
              </span>
            </div>

            <ThemeToggle variant="icon" lang={user.language} />

            <button
              type="button"
              onClick={() => selectTab('deposit')}
              className={`btn-press min-h-[38px] items-center gap-1.5 rounded-xl bg-[#F7931A] px-3.5 py-1.5 text-xs font-bold text-[#07080B] hover:bg-[#FFA436] whitespace-nowrap shrink-0 cursor-pointer bn-amber-glow ${
                tab === 'deposit' ? 'hidden sm:inline-flex' : 'inline-flex'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.common.deposit}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label={t.shell.notifications}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E6EE] bg-[#FFFFFF] text-[#525B6B] hover:bg-[#F4F6F9] hover:text-[#0C0F14] dark:border-[#232A38] dark:bg-[#11151E] dark:text-[#CBD2DF] dark:hover:border-[#F7931A]/50 dark:hover:text-white cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F7931A] px-1 font-mono text-[10px] font-bold text-[#07080B]">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="anim-modal absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-[#E2E6EE] bg-[#FFFFFF] dark:border-[#1F2633] dark:bg-[#0F1218] shadow-xl z-50">
                  <div className="flex items-center justify-between gap-2 border-b border-[#E2E6EE] dark:border-[#1F2633] px-4 py-2.5">
                    <span className="text-xs font-semibold text-[#0C0F14] dark:text-white">{t.shell.notifications}</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="rounded-md px-2 py-1 text-[11px] font-semibold text-[#F7931A] hover:bg-[#F7931A]/10 active:bg-[#F7931A]/20 cursor-pointer"
                      >
                        {t.shell.markAllRead}
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E6EE] dark:divide-[#1F2633]">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-center text-xs text-[#525B6B] dark:text-[#8F99AC]">{t.shell.noNotifications}</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`p-3.5 ${!n.read ? 'bg-[#FFF6EB]/65 dark:bg-[#F7931A]/10' : ''}`}>
                          <p className="text-xs font-semibold text-[#0C0F14] dark:text-white">{n.title}</p>
                          <p className="mt-0.5 text-xs text-[#525B6B] dark:text-[#9CA6B8]">{n.body}</p>
                          <p className="mt-1 text-[10px] text-[#7C8596]">
                            {formatDateTime(n.createdAt, user.language)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Workspace Content */}
        <main ref={mainScrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain lg:overflow-visible">
          <div className="px-4 py-5 pb-6 sm:px-6 lg:px-8 lg:py-6 lg:pb-10 max-w-[1360px] w-full mx-auto">
            <div key={tab} className="anim-panel">
              {tab === 'overview' && (
                <OverviewView
                  summary={summary}
                  loading={loading}
                  lang={user.language}
                  onRefresh={loadSummary}
                  onNavigate={(next) => selectTab(next as TabKey)}
                />
              )}
              {tab === 'order' && (
                <OrderNokosView
                  lang={user.language}
                  markupType={summary?.settings.markupType ?? 'percentage'}
                  markupValue={summary?.settings.markupValue ?? 15}
                  userBalance={summary?.stats.balance ?? user.balance}
                  onOrderCreated={() => {
                    loadSummary();
                    selectTab('active');
                  }}
                  onNavigateDeposit={() => selectTab('deposit')}
                />
              )}
              {tab === 'active' && (
                <ActiveOrdersView
                  user={user}
                  lang={user.language}
                  onNavigateOrder={() => selectTab('order')}
                  onBalanceUpdated={loadSummary}
                />
              )}
              {tab === 'history' && <OrderHistoryView user={user} lang={user.language} />}
              {tab === 'deposit' && (
                <DepositView user={user} lang={user.language} onBalanceUpdated={loadSummary} />
              )}
              {tab === 'referral' && <ReferralView user={user} lang={user.language} />}
              {tab === 'profile' && (
                <ProfileSettingsView user={user} lang={user.language} onUserUpdated={onUserUpdated} />
              )}
              {tab === 'help' && (
                <HelpCenterView
                  user={user}
                  telegramSupport={summary?.settings.telegramSupport ?? '@bitnokos_support'}
                  lang={user.language}
                />
              )}
            </div>
          </div>
        </main>

        {/* Mobile Bottom Navigation Bar — Tightly Pinned to Viewport Bottom */}
        <nav className="shrink-0 z-30 grid grid-cols-5 border-t border-[#E2E6EE] bg-[#FFFFFF]/95 dark:border-white/[0.08] dark:bg-[#0A0C11]/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_-10px_rgba(12,15,20,0.2)] lg:hidden">
          {bottomNavItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => selectTab(item.key)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium cursor-pointer ${
                  active ? 'text-[#0C0F14] dark:text-white font-semibold' : 'text-[#525B6B] dark:text-[#8F99AC]'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#F7931A]" />
                )}
                <Icon className={`h-4 w-4 ${active ? 'text-[#F7931A]' : 'text-[#525B6B] dark:text-[#8F99AC]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
