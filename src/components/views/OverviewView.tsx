import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { DashboardSummary } from '../../types';
import { formatDateTime, formatIDR } from '../../lib/api';
import { CountryFlag, ServiceIcon } from '../CatalogIcons';
import { ActivityAreaChart, KpiSparkline, OrderStatusDonut } from '../DashboardCharts';
import heroVaultBgImg from '../../assets/images/blockchain_hero_sculpture_1798792703107.jpg';

interface OverviewViewProps {
  summary: DashboardSummary | null;
  loading: boolean;
  lang: 'id' | 'en';
  onRefresh: () => void;
  onNavigate: (tab: string) => void;
}

const ORDER_STATUS_LABEL: Record<'id' | 'en', Record<string, string>> = {
  id: {
    active: 'Aktif',
    completed: 'Selesai',
    cancelled: 'Dibatalkan',
    expired: 'Kedaluwarsa',
  },
  en: {
    active: 'Active',
    completed: 'Completed',
    cancelled: 'Cancelled',
    expired: 'Expired',
  },
};

const ORDER_STATUS_CLASS: Record<string, string> = {
  active: 'bg-[#FFF6EB] dark:bg-[#F7931A]/15 text-[#B45309] dark:text-[#FFA940] border-[#F7931A]/35',
  completed: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  cancelled: 'bg-[#F4F6F9] dark:bg-[#171E2C] text-[#525B6B] dark:text-[#9CA6B8] border-[#E2E6EE] dark:border-[#263044]',
  expired: 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30',
};

const QUICK_SERVICES = [
  { name: 'WhatsApp', tagId: 'Pesan instan', tagEn: 'Messaging' },
  { name: 'Telegram', tagId: 'Komunitas & chat', tagEn: 'Chat & groups' },
  { name: 'Google', tagId: 'Akun & email', tagEn: 'Account & mail' },
  { name: 'Shopee', tagId: 'Marketplace', tagEn: 'Marketplace' },
];

export function OverviewView({ summary, loading, lang, onRefresh, onNavigate }: OverviewViewProps) {
  const isEn = lang === 'en';
  const [chartMetric, setChartMetric] = useState<'orders' | 'spend'>('orders');
  const [copiedRef, setCopiedRef] = useState(false);

  if (loading && !summary) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="h-56 animate-pulse rounded-2xl border border-[#1F2737] bg-[#0F1218] lg:col-span-8" />
          <div className="h-56 animate-pulse rounded-2xl border border-[#E2E6EE] dark:border-[#1F2737] bg-[#FFFFFF] dark:bg-[#0F1218] lg:col-span-4" />
        </div>
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-[#E2E6EE] dark:border-[#1F2737] bg-[#FFFFFF] dark:bg-[#0F1218]" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl border border-[#E2E6EE] dark:border-[#1F2737] bg-[#FFFFFF] dark:bg-[#0F1218]" />
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="bn-metric-card rounded-2xl p-8 text-center">
        <p className="text-sm text-[#525B6B] dark:text-[#9CA6B8]">
          {isEn ? 'Unable to load dashboard summary.' : 'Ringkasan dashboard belum dapat dimuat.'}
        </p>
        <button
          type="button"
          onClick={onRefresh}
          className="btn-press mt-4 inline-flex items-center gap-2 rounded-xl bg-[#F7931A] px-4 py-2 text-sm font-bold text-[#07080B] hover:bg-[#FFA436] cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" />
          {isEn ? 'Retry' : 'Coba Lagi'}
        </button>
      </div>
    );
  }

  const orderSeries = summary.trend.map((d) => d.orders);
  const spendSeries = summary.trend.map((d) => d.spend);
  const total7DaySpend = spendSeries.reduce((sum, v) => sum + v, 0);
  const total7DayOrders = orderSeries.reduce((sum, v) => sum + v, 0);
  const hasAnyOrders = summary.stats.totalOrders > 0;
  const successRate =
    summary.stats.totalOrders > 0
      ? Math.round((summary.stats.completedOrders / summary.stats.totalOrders) * 100)
      : 0;

  async function handleCopyReferral() {
    try {
      await navigator.clipboard.writeText(summary!.user.referralCode);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 1400);
    } catch {
      // ignore clipboard restrictions
    }
  }

  return (
    <div className="space-y-5">
      {summary.settings.announcement && (
        <div className="rounded-2xl border border-[#F7931A]/35 bg-[#FFF6EB] dark:bg-[#F7931A]/12 px-4 py-3 text-sm font-medium text-[#0C0F14] dark:text-[#F4F6FA]">
          {summary.settings.announcement}
        </div>
      )}

      {/* Integration Status Notice */}
      {(!summary.supplierStatus.connected || !summary.paymentStatus.configured) && (
        <div className="bn-metric-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#F7931A]" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0C0F14] dark:text-[#F4F6FA]">
                {isEn ? 'Some Services Are Being Prepared' : 'Sebagian Layanan Sedang Disiapkan'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">
                {!summary.supplierStatus.connected && (
                  <span>
                    {isEn
                      ? 'The virtual number catalog is currently being activated. '
                      : 'Katalog pemesanan nomor virtual sedang dalam proses aktivasi. '}
                  </span>
                )}
                {!summary.paymentStatus.configured && (
                  <span>
                    {isEn
                      ? 'Balance top-up methods are being prepared. '
                      : 'Metode pengisian saldo sedang disiapkan. '}
                  </span>
                )}
                {isEn
                  ? 'Full ordering and deposit features will be available once activation is complete.'
                  : 'Seluruh fitur pemesanan dan deposit akan tersedia penuh setelah aktivasi selesai.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('order')}
            className="btn-press shrink-0 whitespace-nowrap rounded-xl border border-[#E2E6EE] dark:border-[#263044] bg-[#F4F6F9] dark:bg-[#151B27] px-3.5 py-2 text-xs font-semibold text-[#0C0F14] dark:text-white hover:border-[#F7931A] cursor-pointer"
          >
            {isEn ? 'View Order Flow' : 'Lihat Alur Order'}
          </button>
        </div>
      )}

      {/* TOP COMMAND BENTO: Obsidian Wallet Terminal (8) + Status Distribution Ring (4) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
        <section className="bn-vault-card relative flex flex-col justify-between overflow-hidden rounded-2xl p-6 sm:p-7 lg:col-span-8">
          <img
            src={heroVaultBgImg}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-full md:w-[70%] object-cover object-center opacity-[0.34] mix-blend-lighten"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0E14] via-[#0B0E14]/86 to-[#0B0E14]/45" />

          <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#9CA6B8]">
                <Wallet className="h-4 w-4 text-[#F7931A]" />
                <span>{isEn ? 'BitNokos Wallet Balance' : 'Saldo Wallet BitNokos'}</span>
              </div>
              <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-white tabular-nums sm:text-4xl lg:text-[2.6rem]">
                {formatIDR(summary.stats.balance)}
              </p>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-[#9CA6B8]">
                {isEn ? (
                  <>
                    Welcome back, <span className="font-semibold text-white">{summary.user.name}</span>. Manage virtual OTP orders, track incoming codes, and monitor balance history in one command view.
                  </>
                ) : (
                  <>
                    Selamat datang, <span className="font-semibold text-white">{summary.user.name}</span>. Kelola pesanan nomor virtual, pantau kode OTP masuk, dan cek mutasi wallet dalam satu layar.
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 sm:flex-col sm:items-stretch shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('order')}
                className="btn-press bn-amber-glow inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#F7931A] px-5 text-sm font-bold text-[#07080B] hover:bg-[#FFA436] cursor-pointer whitespace-nowrap"
              >
                <ShoppingCart className="h-4 w-4" />
                Order Nokos
              </button>
              <button
                type="button"
                onClick={() => onNavigate('deposit')}
                className="btn-press inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-5 text-sm font-semibold text-white hover:border-[#F7931A]/60 hover:bg-white/[0.11] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4 text-[#F7931A]" />
                {isEn ? 'Top Up Balance' : 'Deposit Saldo'}
              </button>
            </div>
          </div>

          {/* Bottom Inline Telemetry Strip inside Wallet Hero */}
          <div className="relative z-10 mt-7 grid grid-cols-2 gap-4 border-t border-white/[0.1] pt-5 sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-medium text-[#8F99AC]">{isEn ? 'Active Orders' : 'Pesanan Aktif'}</p>
              <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                {summary.stats.activeOrders}
              </p>
            </div>
            <div className="sm:border-l sm:border-white/[0.1] sm:pl-4">
              <p className="text-[11px] font-medium text-[#8F99AC]">{isEn ? 'Completed' : 'Selesai'}</p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-400 tabular-nums">
                {summary.stats.completedOrders}
              </p>
            </div>
            <div className="sm:border-l sm:border-white/[0.1] sm:pl-4">
              <p className="text-[11px] font-medium text-[#8F99AC]">{isEn ? '7-Day Orders' : 'Order 7 Hari'}</p>
              <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                {total7DayOrders}
              </p>
            </div>
            <div className="sm:border-l sm:border-white/[0.1] sm:pl-4">
              <p className="text-[11px] font-medium text-[#8F99AC]">{isEn ? 'Referral Bonus' : 'Bonus Referral'}</p>
              <p className="mt-1 font-mono text-lg font-bold text-[#F7931A] tabular-nums">
                {formatIDR(summary.stats.bonusBalance)}
              </p>
            </div>
          </div>
        </section>

        {/* Order Status Distribution Donut Ring Card */}
        <div className="bn-metric-card flex flex-col justify-between rounded-2xl p-5 sm:p-6 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0C0F14] dark:text-white">
                {isEn ? 'Order Distribution' : 'Distribusi Pesanan'}
              </h2>
              <p className="mt-0.5 text-[11px] text-[#525B6B] dark:text-[#8F99AC]">
                {isEn ? 'Live status breakdown' : 'Ringkasan status transaksi'}
              </p>
            </div>
            <Layers className="h-4 w-4 text-[#F7931A]" />
          </div>

          <div className="my-4">
            <OrderStatusDonut
              active={summary.stats.activeOrders}
              completed={summary.stats.completedOrders}
              cancelled={summary.stats.cancelledOrders}
              expired={summary.stats.expiredOrders}
              lang={lang}
            />
          </div>

          <button
            type="button"
            onClick={() => onNavigate('active')}
            className="btn-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2E6EE] dark:border-[#242E40] bg-[#F4F6F9] dark:bg-[#141A25] py-2 text-xs font-semibold text-[#0C0F14] dark:text-white hover:border-[#F7931A] cursor-pointer"
          >
            {isEn ? 'Open OTP Inbox' : 'Buka Kotak OTP'}
            <ArrowRight className="h-3.5 w-3.5 text-[#F7931A]" />
          </button>
        </div>
      </div>

      {/* 4-COLUMN PRECISION KPI STRIP WITH INLINE SPARKLINES */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="bn-metric-card card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#525B6B] dark:text-[#9CA6B8]">
            <span>{isEn ? 'OTP Inbox' : 'Kotak OTP Aktif'}</span>
            <Clock className="h-4 w-4 text-[#F7931A]" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div>
              <p className="font-mono text-2xl font-bold text-[#0C0F14] dark:text-white tabular-nums">
                {summary.stats.activeOrders}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('active')}
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#F7931A] hover:underline cursor-pointer"
              >
                {isEn ? 'Monitor now' : 'Pantau sekarang'}
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
            <KpiSparkline values={orderSeries} color="#F7931A" />
          </div>
        </div>

        <div className="bn-metric-card card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#525B6B] dark:text-[#9CA6B8]">
            <span>{isEn ? 'Completed Orders' : 'Pesanan Selesai'}</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div>
              <p className="font-mono text-2xl font-bold text-[#0C0F14] dark:text-white tabular-nums">
                {summary.stats.completedOrders}
              </p>
              <p className="mt-1.5 text-[11px] text-[#525B6B] dark:text-[#8F99AC] tabular-nums">
                {isEn ? 'Success:' : 'Rasio:'}{' '}
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  {successRate}%
                </span>
              </p>
            </div>
            <KpiSparkline values={orderSeries} color="#10B981" />
          </div>
        </div>

        <div className="bn-metric-card card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#525B6B] dark:text-[#9CA6B8]">
            <span>{isEn ? '7-Day Spending' : 'Pengeluaran 7 Hari'}</span>
            <TrendingUp className="h-4 w-4 text-[#F7931A]" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-mono text-xl font-bold text-[#0C0F14] dark:text-white tabular-nums">
                {formatIDR(total7DaySpend)}
              </p>
              <p className="mt-1.5 text-[11px] text-[#525B6B] dark:text-[#8F99AC] tabular-nums">
                {total7DayOrders} {isEn ? 'orders total' : 'transaksi'}
              </p>
            </div>
            <KpiSparkline values={spendSeries} color="#F7931A" />
          </div>
        </div>

        <div className="bn-metric-card card-hover rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#525B6B] dark:text-[#9CA6B8]">
            <span>{isEn ? 'Verified Deposits' : 'Deposit Terverifikasi'}</span>
            <ShieldCheck className="h-4 w-4 text-[#38BDF8]" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-mono text-xl font-bold text-[#0C0F14] dark:text-white tabular-nums">
                {formatIDR(summary.stats.totalDepositPaid)}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('deposit')}
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#F7931A] hover:underline cursor-pointer"
              >
                {isEn ? 'Manage deposits' : 'Kelola deposit'}
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
            <KpiSparkline values={spendSeries.map((v, i) => v + (i === 6 ? summary.stats.totalDepositPaid * 0.1 : 0))} color="#38BDF8" />
          </div>
        </div>
      </div>

      {/* ANALYTICS ROW: Interactive 7-Day AreaChart (8) + Quick Launch Matrix & Account (4) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
        <div className="bn-metric-card flex flex-col justify-between rounded-2xl p-5 sm:p-6 lg:col-span-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#F7931A]" />
                <h2 className="text-base font-bold text-[#0C0F14] dark:text-white">
                  {isEn ? '7-Day Transaction Activity' : 'Analitik Transaksi 7 Hari'}
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#525B6B] dark:text-[#8F99AC]">
                {isEn
                  ? 'Live chart from your BitNokos account history'
                  : 'Grafik interaktif langsung dari data transaksi akun Anda'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-[#E2E6EE] bg-[#F4F6F9] p-0.5 dark:border-[#242E40] dark:bg-[#0B0E14]">
                <button
                  type="button"
                  onClick={() => setChartMetric('orders')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    chartMetric === 'orders'
                      ? 'bg-[#FFFFFF] text-[#0C0F14] shadow-xs dark:bg-[#1A2130] dark:text-white'
                      : 'text-[#525B6B] dark:text-[#8F99AC]'
                  }`}
                >
                  {isEn ? 'Orders' : 'Pesanan'}
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('spend')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    chartMetric === 'spend'
                      ? 'bg-[#FFFFFF] text-[#0C0F14] shadow-xs dark:bg-[#1A2130] dark:text-white'
                      : 'text-[#525B6B] dark:text-[#8F99AC]'
                  }`}
                >
                  {isEn ? 'Spend' : 'Nominal'}
                </button>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                aria-label={isEn ? 'Reload statistics' : 'Muat ulang statistik'}
                className="rounded-lg border border-[#E2E6EE] dark:border-[#242E40] bg-[#FFFFFF] dark:bg-[#141A25] p-2 text-[#525B6B] dark:text-[#9CA6B8] hover:border-[#F7931A] hover:text-[#F7931A] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-5">
            <ActivityAreaChart data={summary.trend} metric={chartMetric} lang={lang} />
          </div>

          {!hasAnyOrders && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E6EE] dark:border-[#1F2737] bg-[#F4F6F9]/80 dark:bg-[#0B0E14]/70 px-4 py-2.5">
              <p className="text-xs text-[#525B6B] dark:text-[#9CA6B8]">
                {isEn
                  ? 'Start your first virtual number order to populate live transaction spikes.'
                  : 'Mulai pesanan nomor virtual pertama Anda untuk melihat pergerakan grafik secara langsung.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('order')}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-[#F7931A] px-3 py-1.5 text-xs font-bold text-[#07080B] hover:bg-[#FFA436] cursor-pointer whitespace-nowrap"
              >
                {isEn ? 'Order Now' : 'Pesan Sekarang'}
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {/* Right Stack: Quick Launch Matrix + Compact Account Profile */}
        <div className="flex flex-col gap-5 lg:col-span-4">
          <div className="bn-metric-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0C0F14] dark:text-white">
                {isEn ? 'Quick Launch' : 'Akses Cepat Layanan'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('order')}
                className="text-[11px] font-semibold text-[#F7931A] hover:underline cursor-pointer"
              >
                {isEn ? 'Catalog' : 'Katalog'}
              </button>
            </div>
            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              {QUICK_SERVICES.map((svc) => (
                <button
                  key={svc.name}
                  type="button"
                  onClick={() => onNavigate('order')}
                  className="btn-press group flex items-center gap-2.5 rounded-xl border border-[#E2E6EE] dark:border-[#1F2737] bg-[#F4F6F9]/80 dark:bg-[#0B0E14]/80 p-2.5 text-left hover:border-[#F7931A] cursor-pointer"
                >
                  <ServiceIcon name={svc.name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#0C0F14] dark:text-white group-hover:text-[#F7931A]">
                      {svc.name}
                    </p>
                    <p className="truncate text-[10px] text-[#525B6B] dark:text-[#8F99AC]">
                      {isEn ? svc.tagEn : svc.tagId}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="bn-metric-card flex flex-1 flex-col justify-between rounded-2xl p-5">
            <div>
              <h2 className="text-sm font-bold text-[#0C0F14] dark:text-white">
                {isEn ? 'Account Identity' : 'Identitas Akun'}
              </h2>
              <dl className="mt-3 divide-y divide-[#E2E6EE] dark:divide-[#1F2737] text-xs">
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-[#525B6B] dark:text-[#8F99AC]">{isEn ? 'Name' : 'Nama'}</dt>
                  <dd className="truncate font-semibold text-[#0C0F14] dark:text-white">{summary.user.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-[#525B6B] dark:text-[#8F99AC]">{isEn ? 'Referral' : 'Kode Referral'}</dt>
                  <dd className="flex items-center gap-1.5">
                    <span className="rounded-md border border-[#E2E6EE] dark:border-[#263044] bg-[#F4F6F9] dark:bg-[#141A25] px-2 py-0.5 font-mono font-bold text-[#0C0F14] dark:text-white">
                      {summary.user.referralCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyReferral}
                      aria-label={isEn ? 'Copy referral code' : 'Salin kode referral'}
                      className="rounded-md p-1 text-[#525B6B] dark:text-[#9CA6B8] hover:text-[#F7931A] cursor-pointer"
                    >
                      {copiedRef ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-[#525B6B] dark:text-[#8F99AC]">{isEn ? 'Role' : 'Peran'}</dt>
                  <dd className="font-semibold capitalize text-[#0C0F14] dark:text-white">{summary.user.role}</dd>
                </div>
              </dl>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="btn-press mt-4 w-full rounded-xl border border-[#E2E6EE] dark:border-[#242E40] bg-[#FFFFFF] dark:bg-[#141A25] py-2 text-xs font-semibold text-[#0C0F14] dark:text-white hover:border-[#F7931A] cursor-pointer"
            >
              {isEn ? 'Manage Profile & Security' : 'Kelola Profil & Keamanan'}
            </button>
          </div>
        </div>
      </div>

      {/* BOTTOM ROW: Recent Orders Table (7) + Notifications Timeline (5) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="bn-metric-card rounded-2xl p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0C0F14] dark:text-white">
              {isEn ? 'Recent Orders' : 'Pesanan Terbaru'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-[#F7931A] hover:underline cursor-pointer"
            >
              {isEn ? 'View all' : 'Lihat semua'}
            </button>
          </div>

          {summary.recentOrders.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[#E2E6EE] dark:border-[#242E40] bg-[#F4F6F9]/70 dark:bg-[#0B0E14]/60 p-7 text-center">
              <p className="text-sm font-semibold text-[#0C0F14] dark:text-white">
                {isEn ? 'No orders yet' : 'Belum ada pesanan'}
              </p>
              <p className="mt-1 text-xs text-[#525B6B] dark:text-[#8F99AC]">
                {isEn
                  ? 'Virtual number orders you create will appear here.'
                  : 'Pesanan nomor virtual yang Anda buat akan tampil di sini.'}
              </p>
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[490px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EE] dark:border-[#1F2737] text-xs font-medium text-[#525B6B] dark:text-[#8F99AC]">
                    <th className="py-2.5 pr-4">{isEn ? 'Service' : 'Layanan'}</th>
                    <th className="py-2.5 pr-4">{isEn ? 'Number' : 'Nomor'}</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EE] dark:divide-[#1F2737]">
                  {summary.recentOrders.map((order) => (
                    <tr
                      key={order.id}
                      className="transition-colors hover:bg-[#F4F6F9]/70 dark:hover:bg-[#151B27]/70"
                    >
                      <td className="py-3 pr-4">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <ServiceIcon name={order.serviceName} size="xs" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#0C0F14] dark:text-white">
                              {order.serviceName}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#525B6B] dark:text-[#8F99AC]">
                              <CountryFlag isoCode={order.countryCode} name={order.countryName} size="xs" />
                              <span className="truncate">{order.countryName}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-[#525B6B] dark:text-[#A3ADBF] tabular-nums">
                        {order.phoneNumber}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            ORDER_STATUS_CLASS[order.status] ??
                            'bg-[#F4F6F9] dark:bg-[#171E2C] text-[#525B6B] dark:text-[#9CA6B8] border-[#E2E6EE] dark:border-[#263044]'
                          }`}
                        >
                          {ORDER_STATUS_LABEL[lang][order.status] ?? order.status}
                        </span>
                      </td>
                      <td className="py-3 text-right font-mono text-xs font-bold text-[#0C0F14] dark:text-white tabular-nums">
                        {formatIDR(order.totalPrice)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bn-metric-card rounded-2xl p-5 sm:p-6 lg:col-span-5">
          <h2 className="text-base font-bold text-[#0C0F14] dark:text-white">
            {isEn ? 'Notifications' : 'Notifikasi'}
          </h2>
          {summary.notifications.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[#E2E6EE] dark:border-[#242E40] bg-[#F4F6F9]/70 dark:bg-[#0B0E14]/60 p-7 text-center text-xs text-[#525B6B] dark:text-[#8F99AC]">
              {isEn ? 'No new notifications.' : 'Tidak ada notifikasi baru.'}
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-[#E2E6EE] dark:divide-[#1F2737]">
              {summary.notifications.slice(0, 4).map((n) => (
                <li key={n.id} className="py-3 first:pt-1 last:pb-1">
                  <p className="text-sm font-semibold text-[#0C0F14] dark:text-white">{n.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">{n.body}</p>
                  <p className="mt-1 text-[11px] text-[#7C8596] tabular-nums">
                    {formatDateTime(n.createdAt, lang)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
