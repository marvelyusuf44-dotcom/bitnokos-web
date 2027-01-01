import { useCallback, useEffect, useMemo, useState } from 'react';
import { History, Search, X } from 'lucide-react';
import type { NokosOrder, OrderStatus, User } from '../../types';
import { formatDateTime, formatIDR } from '../../lib/api';
import { fetchFirestoreOrders } from '../../lib/firestore-data';
import { CountryFlag, PaginationBar, ServiceIcon } from '../CatalogIcons';

const PAGE_SIZE = 10;

type FilterTab = 'all' | OrderStatus;

const STATUS_LABELS: Record<'id' | 'en', Record<FilterTab, string>> = {
  id: {
    all: 'Semua',
    active: 'Aktif',
    completed: 'Selesai',
    cancelled: 'Dibatalkan',
    expired: 'Kedaluwarsa',
  },
  en: {
    all: 'All',
    active: 'Active',
    completed: 'Completed',
    cancelled: 'Cancelled',
    expired: 'Expired',
  },
};

const TAB_KEYS: FilterTab[] = ['all', 'active', 'completed', 'cancelled', 'expired'];

export function OrderHistoryView({ user, lang }: { user: User; lang: 'id' | 'en' }) {
  const isEn = lang === 'en';
  const [filter, setFilter] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [allOrders, setAllOrders] = useState<NokosOrder[]>([]);
  const [selected, setSelected] = useState<NokosOrder | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const all = await fetchFirestoreOrders(user.id);
      setAllOrders(all);
    } catch {
      setAllOrders([]);
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const counts = useMemo(() => {
    const map: Record<FilterTab, number> = {
      all: allOrders.length,
      active: 0,
      completed: 0,
      cancelled: 0,
      expired: 0,
    };
    for (const o of allOrders) {
      map[o.status] = (map[o.status] ?? 0) + 1;
    }
    return map;
  }, [allOrders]);

  const visibleOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allOrders.filter((o) => {
      if (filter !== 'all' && o.status !== filter) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.serviceName.toLowerCase().includes(q) ||
        o.countryName.toLowerCase().includes(q) ||
        o.phoneNumber.toLowerCase().includes(q)
      );
    });
  }, [allOrders, filter, search]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(visibleOrders.length / PAGE_SIZE)));
  const pagedOrders = visibleOrders.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#ECEEF2] p-1">
          {TAB_KEYS.map((tabKey) => {
            const active = filter === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => {
                  setFilter(tabKey);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0C0F14] text-white dark:bg-[#F7931A] dark:text-[#07080B]'
                    : 'text-[#595959] dark:text-[#9CA6B8] hover:text-[#171717] dark:hover:text-white'
                }`}
              >
                <span>{STATUS_LABELS[lang][tabKey]}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-[#F7931A]' : 'text-[#929292] dark:text-[#7C869B]'
                  }`}
                >
                  {counts[tabKey]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929292] dark:text-[#7C869B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={isEn ? 'Search ID, service, or number...' : 'Cari ID, layanan, atau nomor...'}
            className="w-full min-h-[40px] rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] pl-9 pr-3 text-sm text-[#171717] dark:text-[#F4F6FA] placeholder:text-[#929292] dark:placeholder:text-[#667085] dark:text-[#7C869B] focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] overflow-hidden">
        {loading ? (
          <div className="h-44 animate-pulse bg-[#F6F7F9]/60 dark:bg-[#131823]/60" />
        ) : visibleOrders.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <History className="mx-auto h-8 w-8 text-[#929292] dark:text-[#7C869B]" />
            <h3 className="mt-3 text-sm font-bold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'No transaction history yet' : 'Belum ada riwayat transaksi'}
            </h3>
            <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
              {isEn
                ? 'All your orders in this category will be neatly recorded here with full details.'
                : 'Semua pesanan Anda untuk kategori ini akan tercatat rapi dan dapat dibuka rinciannya.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] text-left text-sm">
                <thead className="border-b border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] text-xs font-semibold text-[#595959] dark:text-[#9CA6B8]">
                  <tr>
                    <th className="px-5 py-3">{isEn ? 'Order ID' : 'ID Pesanan'}</th>
                    <th className="px-5 py-3">{isEn ? 'Service & Country' : 'Layanan & Negara'}</th>
                    <th className="px-5 py-3">{isEn ? 'Number' : 'Nomor'}</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3 text-right">{isEn ? 'Action' : 'Aksi'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {pagedOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-[#F6F7F9]/70 dark:hover:bg-[#1A2130]/70 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-xs font-medium text-[#171717] dark:text-[#F4F6FA]">
                        {order.id}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <ServiceIcon name={order.serviceName} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#171717] dark:text-[#F4F6FA]">{order.serviceName}</p>
                            <p className="flex items-center gap-1.5 text-xs text-[#595959] dark:text-[#9CA6B8]">
                              <CountryFlag name={order.countryName} size="xs" />
                              <span className="truncate">{order.countryName}</span>
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-[#595959] dark:text-[#9CA6B8] tabular-nums">
                        {order.phoneNumber}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
                        {STATUS_LABELS[lang][order.status] ?? order.status}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-bold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                        {formatIDR(order.totalPrice)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelected(order)}
                          className="text-xs font-semibold text-[#F7931A] hover:underline cursor-pointer"
                        >
                          {isEn ? 'Details' : 'Detail'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visibleOrders.length > PAGE_SIZE && (
              <div className="px-5 pb-4">
                <PaginationBar
                  page={safePage}
                  totalItems={visibleOrders.length}
                  pageSize={PAGE_SIZE}
                  onPageChange={setPage}
                  lang={lang}
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* Transaction Detail Modal */}
      {selected && (
        <div
          className="anim-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="anim-modal w-full max-w-md rounded-2xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] p-6">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#1F2633] pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <ServiceIcon name={selected.serviceName} size="md" />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#171717] dark:text-[#F4F6FA]">
                    {isEn ? 'Transaction Details' : 'Detail Transaksi'}
                  </h3>
                  <p className="truncate font-mono text-xs text-[#595959] dark:text-[#9CA6B8]">{selected.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-[#595959] dark:text-[#9CA6B8] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130] cursor-pointer"
                aria-label={isEn ? 'Close details' : 'Tutup detail'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-4 divide-y divide-[#E5E7EB] text-sm">
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Reference ID' : 'ID Referensi'}</dt>
                <dd className="font-mono text-xs text-[#171717] dark:text-[#F4F6FA]">{selected.supplierOrderId}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Service' : 'Layanan'}</dt>
                <dd className="font-medium text-[#171717] dark:text-[#F4F6FA]">{selected.serviceName}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Country / Operator' : 'Negara / Operator'}</dt>
                <dd className="flex items-center gap-1.5 font-medium text-[#171717] dark:text-[#F4F6FA]">
                  <CountryFlag name={selected.countryName} size="xs" />
                  <span>{selected.countryName} · {selected.operatorName}</span>
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Virtual Number' : 'Nomor Virtual'}</dt>
                <dd className="font-mono text-xs text-[#171717] dark:text-[#F4F6FA] tabular-nums">{selected.phoneNumber}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'OTP Code' : 'Kode OTP'}</dt>
                <dd className="font-mono font-bold text-[#171717] dark:text-[#F4F6FA] tabular-nums">{selected.otpCode ?? '-'}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#595959] dark:text-[#9CA6B8]">Status</dt>
                <dd className="font-semibold text-[#171717] dark:text-[#F4F6FA]">
                  {STATUS_LABELS[lang][selected.status] ?? selected.status}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#595959] dark:text-[#9CA6B8]">Total</dt>
                <dd className="font-mono font-bold text-[#F7931A] tabular-nums">{formatIDR(selected.totalPrice)}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Created At' : 'Waktu Buat'}</dt>
                <dd className="text-xs text-[#595959] dark:text-[#9CA6B8]">{formatDateTime(selected.createdAt, lang)}</dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="btn-press mt-5 w-full rounded-xl bg-[#111317] py-2.5 text-sm font-semibold text-white hover:bg-[#242934] cursor-pointer"
            >
              {isEn ? 'Close' : 'Tutup'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
