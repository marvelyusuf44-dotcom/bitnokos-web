import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Globe,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import type {
  SupplierCountry,
  SupplierProduct,
  SupplierService,
  SupplierStatus,
} from '../../types';
import { apiRequest, ApiError, formatIDR } from '../../lib/api';
import {
  CountryFlag,
  getServiceCategory,
  PaginationBar,
  POPULAR_COUNTRY_HINTS,
  POPULAR_SERVICE_HINTS,
  resolveCountryIso,
  ServiceIcon,
} from '../CatalogIcons';

const PAGE_SIZE = 10;

interface OrderNokosViewProps {
  lang: 'id' | 'en';
  markupType: 'percentage' | 'fixed';
  markupValue: number;
  userBalance: number;
  onOrderCreated: () => void;
  onNavigateDeposit: () => void;
}

interface SupplierListResponse<T> {
  ok: boolean;
  connected: boolean;
  code: string;
  message: string;
  data: T[];
}

export function OrderNokosView({
  lang,
  markupType,
  markupValue,
  userBalance,
  onOrderCreated,
  onNavigateDeposit,
}: OrderNokosViewProps) {
  const isEn = lang === 'en';
  const [status, setStatus] = useState<SupplierStatus | null>(null);

  const [services, setServices] = useState<SupplierService[]>([]);
  const [countries, setCountries] = useState<SupplierCountry[]>([]);
  const [products, setProducts] = useState<SupplierProduct[]>([]);

  const [serviceSearch, setServiceSearch] = useState('');
  const [countrySearch, setCountrySearch] = useState('');

  const [servicePage, setServicePage] = useState(1);
  const [countryPage, setCountryPage] = useState(1);
  const [productPage, setProductPage] = useState(1);

  const [selectedService, setSelectedService] = useState<SupplierService | null>(null);
  const [selectedCountry, setSelectedCountry] = useState<SupplierCountry | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<SupplierProduct | null>(null);

  const [loading, setLoading] = useState(false);
  const [searchingServices, setSearchingServices] = useState(false);
  const [loadingCountries, setLoadingCountries] = useState(false);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'info' | 'success'; message: string } | null>(null);

  const countrySectionRef = useRef<HTMLElement | null>(null);
  const offerSectionRef = useRef<HTMLElement | null>(null);

  const loadServices = useCallback(async (searchQuery?: string) => {
    setSearchingServices(true);
    try {
      const qs = searchQuery && searchQuery.trim() ? `?search=${encodeURIComponent(searchQuery.trim())}` : '';
      const svc = await apiRequest<SupplierListResponse<SupplierService>>(`/api/supplier/services${qs}`);
      setServices(svc.data ?? []);
      setServicePage(1);
      if (!svc.ok && svc.message) {
        setFeedback({ type: 'error', message: svc.message });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : isEn ? 'Failed to load services.' : 'Gagal memuat daftar layanan.',
      });
    } finally {
      setSearchingServices(false);
    }
  }, [isEn]);

  const loadSupplierData = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const [st, svc] = await Promise.all([
        apiRequest<SupplierStatus>('/api/supplier/status'),
        apiRequest<SupplierListResponse<SupplierService>>('/api/supplier/services'),
      ]);
      setStatus(st);
      setServices(svc.data ?? []);
      setServicePage(1);
      if (!svc.ok && svc.message) {
        setFeedback({ type: 'error', message: svc.message });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : isEn ? 'Failed to load service catalog.' : 'Gagal memuat katalog layanan.',
      });
    } finally {
      setLoading(false);
    }
  }, [isEn]);

  useEffect(() => {
    loadSupplierData();
  }, [loadSupplierData]);

  // Debounced server-side search matching GET /s2/services?search=...
  useEffect(() => {
    if (!status?.connected) return;
    const trimmed = serviceSearch.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(() => {
      loadServices(trimmed);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [serviceSearch, status?.connected, loadServices]);

  const scrollToRef = (ref: { current: HTMLElement | null }) => {
    window.setTimeout(() => {
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
  };

  async function selectService(svc: SupplierService) {
    setSelectedService(svc);
    setSelectedCountry(null);
    setSelectedProduct(null);
    setProducts([]);
    setCountrySearch('');
    setFeedback(null);
    setLoadingCountries(true);
    scrollToRef(countrySectionRef);
    try {
      const res = await apiRequest<SupplierListResponse<SupplierCountry>>('/api/supplier/countries');
      setCountries(res.data ?? []);
      setCountryPage(1);
      setProductPage(1);
      if (!res.ok && res.message) {
        setFeedback({ type: 'error', message: res.message });
      }
    } catch (err) {
      setCountries([]);
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : isEn ? 'Failed to load countries.' : 'Gagal memuat daftar negara.',
      });
    } finally {
      setLoadingCountries(false);
    }
  }

  async function selectCountry(country: SupplierCountry) {
    if (!selectedService) return;
    setSelectedCountry(country);
    setSelectedProduct(null);
    setFeedback(null);
    setLoadingOffers(true);
    scrollToRef(offerSectionRef);
    try {
      const cId = country.countryId ?? Number(country.code);
      const pId = selectedService.platformId ?? Number(selectedService.code);
      const prodRes = await apiRequest<SupplierListResponse<SupplierProduct>>(
        `/api/supplier/products?country_id=${encodeURIComponent(String(cId))}&platform_id=${encodeURIComponent(String(pId))}`,
      ).catch(() => ({
        ok: false,
        connected: false,
        code: 'SUPPLIER_ERROR',
        message: '',
        data: [] as SupplierProduct[],
      }));
      setProducts(prodRes.data ?? []);
      setProductPage(1);
    } finally {
      setLoadingOffers(false);
    }
  }

  function handleQuickServiceClick(hint: string) {
    const exactMatch = services.find((s) => s.name.toLowerCase().includes(hint.toLowerCase()));
    if (exactMatch) {
      void selectService(exactMatch);
      return;
    }
    setServiceSearch(hint);
    setServicePage(1);
    if (status?.connected) {
      void loadServices(hint);
    }
  }

  function handleQuickCountryClick(match: RegExp, label: string) {
    const found = countries.find((c) => match.test(c.name) || match.test(c.isoCode));
    if (found) {
      void selectCountry(found);
      return;
    }
    setCountrySearch(label);
    setCountryPage(1);
  }

  function calcUnitPrice(basePrice: number | null | undefined): number {
    if (!basePrice || !Number.isFinite(basePrice)) return 0;
    const extra = markupType === 'percentage' ? Math.round((basePrice * markupValue) / 100) : markupValue;
    return basePrice + extra;
  }

  const cheapestInStockProductId = useMemo(() => {
    const inStock = products.filter((p) => p.stock > 0 && p.price > 0);
    if (inStock.length === 0) return null;
    return inStock.reduce((min, item) => (item.price < min.price ? item : min), inStock[0]).id;
  }, [products]);

  const cheapestProductPrice = useMemo(() => {
    const inStock = products.filter((p) => p.stock > 0 && p.price > 0);
    if (inStock.length > 0) return Math.min(...inStock.map((p) => p.price));
    return products.length > 0 ? products[0].price : 0;
  }, [products]);

  const baseUnitPrice =
    selectedProduct?.price ??
    (cheapestProductPrice > 0 ? cheapestProductPrice : selectedCountry?.price ?? 0);
  const finalUnitPrice = calcUnitPrice(baseUnitPrice);
  const isBalanceShort = finalUnitPrice > 0 && userBalance < finalUnitPrice;

  async function handleCheckout() {
    setFeedback(null);
    if (!selectedService || !selectedCountry) {
      setFeedback({
        type: 'error',
        message: isEn ? 'Please select a service and country first.' : 'Pilih layanan dan negara terlebih dahulu.',
      });
      return;
    }

    const countryId = selectedCountry.countryId ?? Number(selectedCountry.code);
    const platformId = selectedService.platformId ?? Number(selectedService.code);

    setSubmitting(true);
    try {
      const res = await apiRequest<{ success: boolean; order_id: string; phone: string; price: number }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          country_id: countryId,
          platform_id: platformId,
          service_name: selectedService.name,
          country_name: selectedCountry.name,
          product_id: selectedProduct?.id,
          price: selectedProduct?.price && selectedProduct.price > 0 ? selectedProduct.price : undefined,
        }),
      });
      setFeedback({
        type: 'success',
        message: isEn
          ? `Order ${res.order_id} created! Number: ${res.phone}.`
          : `Pesanan ${res.order_id} berhasil dibuat! Nomor: ${res.phone}.`,
      });
      onOrderCreated();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : isEn ? 'Failed to process order.' : 'Gagal memproses pesanan.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  const filteredServices = services.filter((s) =>
    s.name.toLowerCase().includes(serviceSearch.toLowerCase()) ||
    s.code.toLowerCase().includes(serviceSearch.toLowerCase()),
  );
  const filteredCountries = countries.filter((c) =>
    c.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
    c.isoCode.toLowerCase().includes(countrySearch.toLowerCase()) ||
    c.code.includes(countrySearch.trim()),
  );

  const safeServicePage = Math.min(servicePage, Math.max(1, Math.ceil(filteredServices.length / PAGE_SIZE)));
  const pagedServices = filteredServices.slice((safeServicePage - 1) * PAGE_SIZE, safeServicePage * PAGE_SIZE);

  const safeCountryPage = Math.min(countryPage, Math.max(1, Math.ceil(filteredCountries.length / PAGE_SIZE)));
  const pagedCountries = filteredCountries.slice((safeCountryPage - 1) * PAGE_SIZE, safeCountryPage * PAGE_SIZE);

  const safeProductPage = Math.min(productPage, Math.max(1, Math.ceil(products.length / PAGE_SIZE)));
  const pagedProducts = products.slice((safeProductPage - 1) * PAGE_SIZE, safeProductPage * PAGE_SIZE);

  const isConnected = Boolean(status?.connected);
  const orderLiveEnabled = Boolean(status?.orderLiveEnabled);

  return (
    <div className="space-y-6">
      {/* Subtle Live Mode / Testing Gate Notice */}
      {status && (!status.connected || !status.orderLiveEnabled) && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F7931A]" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
                {status.connected
                  ? isEn
                    ? 'Catalog Active — Test Mode Ordering'
                    : 'Katalog Aktif — Pemesanan Mode Uji'
                  : isEn
                    ? 'Service Catalog Being Prepared'
                    : 'Katalog Layanan Sedang Disiapkan'}
              </p>
              <p className="mt-0.5 text-xs text-[#595959] dark:text-[#9CA6B8]">
                {status.connected
                  ? isEn
                    ? 'Browse services, countries, pricing, and stock live. Live ordering will open shortly.'
                    : 'Telusuri layanan, negara, harga, dan stok secara langsung. Tombol beli nomor akan segera dibuka.'
                  : isEn
                    ? 'Refreshing service and country lists. Please try again in a moment.'
                    : 'Daftar layanan dan negara sedang dimuat ulang. Silakan coba kembali sebentar lagi.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadSupplierData}
            disabled={loading}
            className="btn-press inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] px-3.5 py-2 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#EBEDF0] cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isEn ? 'Reload' : 'Muat Ulang'}
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`anim-panel rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/12 text-red-700 dark:text-red-300'
              : feedback.type === 'success'
                ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/12 text-emerald-800'
                : 'border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] text-[#171717] dark:text-[#F4F6FA]'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Single-Page Progressive Flow + Sticky Obsidian Vault Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-5 lg:col-span-8">
          {/* Progress Indicator Line (Compact, Clean, Unboxed) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-xs">
            <span className={`font-semibold ${selectedService ? 'text-[#171717] dark:text-[#F4F6FA]' : 'text-[#F7931A]'}`}>
              {isEn ? '01. Service' : '01. Layanan'}
              {selectedService && (
                <span className="ml-1.5 text-emerald-600" aria-label={isEn ? 'selected' : 'terpilih'}>
                  <Check className="inline h-3.5 w-3.5" />
                </span>
              )}
            </span>
            <span aria-hidden="true" className="text-[#CBD5E1]">/</span>
            <span
              className={`font-semibold ${
                selectedCountry
                  ? 'text-[#171717] dark:text-[#F4F6FA]'
                  : selectedService
                    ? 'text-[#F7931A]'
                    : 'text-[#929292] dark:text-[#7C869B]'
              }`}
            >
              {isEn ? '02. Country' : '02. Negara'}
              {selectedCountry && (
                <span className="ml-1.5 text-emerald-600" aria-label={isEn ? 'selected' : 'terpilih'}>
                  <Check className="inline h-3.5 w-3.5" />
                </span>
              )}
            </span>
            <span aria-hidden="true" className="text-[#CBD5E1]">/</span>
            <span
              className={`font-semibold ${
                selectedCountry ? 'text-[#F7931A]' : 'text-[#929292] dark:text-[#7C869B]'
              }`}
            >
              {isEn ? '03. Price & Stock' : '03. Harga & Stok'}
            </span>
          </div>

          {/* SECTION 01: PILIH LAYANAN */}
          <section className="rounded-xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold tracking-tight text-[#171717] dark:text-[#F4F6FA]">
                  {isEn ? '01. Choose Service' : '01. Pilih Layanan'}
                </h2>
                <p className="mt-0.5 text-xs text-[#595959] dark:text-[#9CA6B8]">
                  {isEn
                    ? 'Pick a popular app below or search for the platform you need.'
                    : 'Pilih aplikasi populer di bawah atau cari nama platform tujuan Anda.'}
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929292] dark:text-[#7C869B]" />
                <input
                  type="search"
                  value={serviceSearch}
                  onChange={(e) => {
                    const next = e.target.value;
                    setServiceSearch(next);
                    setServicePage(1);
                    if (!next.trim() && status?.connected) {
                      void loadServices('');
                    }
                  }}
                  placeholder={isEn ? 'Search apps...' : 'Cari aplikasi...'}
                  className="w-full min-h-[40px] rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] pl-9 pr-8 text-sm text-[#171717] dark:text-[#F4F6FA] placeholder:text-[#929292] dark:placeholder:text-[#667085] dark:text-[#7C869B] focus:border-[#F7931A] focus:bg-[#FFFFFF] dark:bg-[#0F1218] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20"
                />
                {serviceSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setServiceSearch('');
                      setServicePage(1);
                      if (status?.connected) void loadServices('');
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#929292] dark:text-[#7C869B] hover:text-[#171717] dark:hover:text-white cursor-pointer"
                    aria-label={isEn ? 'Clear service search' : 'Hapus pencarian layanan'}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Popular Service Quick Picks */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {POPULAR_SERVICE_HINTS.map((hint) => {
                const isSelected = Boolean(
                  selectedService?.name.toLowerCase().includes(hint.toLowerCase()),
                );
                return (
                  <button
                    key={hint}
                    type="button"
                    onClick={() => handleQuickServiceClick(hint)}
                    className={`btn-press inline-flex min-h-[36px] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-[#F7931A] bg-[#FFF6EB] dark:bg-[#F7931A]/12 text-[#171717] dark:text-[#F4F6FA]'
                        : 'border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] text-[#595959] dark:text-[#9CA6B8] hover:border-[#F7931A] hover:text-[#171717] dark:hover:text-white'
                    }`}
                  >
                    <ServiceIcon name={hint} size="xs" />
                    <span>{hint}</span>
                  </button>
                );
              })}
            </div>

            {/* Selected Service Strip (when scrolled or picked) */}
            {selectedService && (
              <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#E5E7EB] dark:border-[#1F2633] pt-4 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  <ServiceIcon name={selectedService.name} size="sm" />
                  <div className="min-w-0">
                    <span className="text-[#595959] dark:text-[#9CA6B8]">{isEn ? 'Selected: ' : 'Dipilih: '}</span>
                    <strong className="text-[#171717] dark:text-[#F4F6FA]">{selectedService.name}</strong>
                    <span className="ml-1.5 text-[#929292] dark:text-[#7C869B]">· {getServiceCategory(selectedService.name)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedService(null);
                    setSelectedCountry(null);
                    setSelectedProduct(null);
                  }}
                  className="shrink-0 font-semibold text-[#F7931A] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {isEn ? 'Change' : 'Ganti'}
                </button>
              </div>
            )}

            {/* Service Grid (10 per page, zero nested scroll traps) */}
            <div className="mt-4 border-t border-[#E5E7EB] dark:border-[#1F2633] pt-4">
              {loading || searchingServices ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="h-[64px] animate-pulse rounded-xl bg-[#F6F7F9] dark:bg-[#131823]" />
                  ))}
                </div>
              ) : filteredServices.length === 0 ? (
                <div className="rounded-xl bg-[#F6F7F9] dark:bg-[#131823] px-6 py-10 text-center">
                  <Layers className="mx-auto h-7 w-7 text-[#929292] dark:text-[#7C869B]" />
                  <h3 className="mt-2.5 text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
                    {isConnected
                      ? isEn
                        ? 'Service not found'
                        : 'Layanan tidak ditemukan'
                      : isEn
                        ? 'Service data not available yet'
                        : 'Data layanan belum tersedia'}
                  </h3>
                  <p className="mx-auto mt-1 max-w-sm text-xs text-[#595959] dark:text-[#9CA6B8]">
                    {isConnected
                      ? isEn
                        ? 'Try another keyword like WhatsApp, Telegram, Google, or Shopee.'
                        : 'Coba kata kunci lain seperti WhatsApp, Telegram, Google, atau Shopee.'
                      : isEn
                        ? 'The service catalog is being prepared. Please reload in a moment.'
                        : 'Katalog layanan sedang disiapkan. Silakan muat ulang beberapa saat lagi.'}
                  </p>
                </div>
              ) : (
                <>
                  <div key={safeServicePage} className="anim-panel grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {pagedServices.map((svc) => {
                      const active = selectedService?.code === svc.code;
                      return (
                        <button
                          key={svc.code}
                          type="button"
                          onClick={() => void selectService(svc)}
                          className={`card-hover flex min-h-[64px] items-center justify-between gap-3 rounded-xl border p-3 text-left cursor-pointer ${
                            active
                              ? 'border-[#F7931A] bg-[#FFF6EB] dark:bg-[#F7931A]/12'
                              : 'border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] hover:border-[#F7931A] hover:bg-[#F6F7F9]/60 dark:hover:bg-[#1A2130]/60'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <ServiceIcon name={svc.name} />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">{svc.name}</p>
                              <p className="truncate text-[11px] text-[#595959] dark:text-[#9CA6B8]">
                                {getServiceCategory(svc.name)}
                              </p>
                            </div>
                          </div>
                          {svc.minPrice !== null ? (
                            <span className="shrink-0 text-right">
                              <span className="block text-[10px] text-[#929292] dark:text-[#7C869B]">{isEn ? 'From' : 'Mulai'}</span>
                              <span className="font-mono text-xs font-bold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                                {formatIDR(calcUnitPrice(svc.minPrice))}
                              </span>
                            </span>
                          ) : (
                            <ArrowRight className={`h-4 w-4 shrink-0 ${active ? 'text-[#F7931A]' : 'text-[#929292] dark:text-[#7C869B]'}`} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <PaginationBar
                    page={safeServicePage}
                    totalItems={filteredServices.length}
                    pageSize={PAGE_SIZE}
                    onPageChange={setServicePage}
                    lang={lang}
                  />
                </>
              )}
            </div>
          </section>

          {/* SECTION 02: PILIH NEGARA (Progressive Reveal) */}
          {selectedService && (
            <section
              ref={countrySectionRef}
              className="anim-panel scroll-mt-20 rounded-xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] p-5 sm:p-6"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold tracking-tight text-[#171717] dark:text-[#F4F6FA]">
                    {isEn ? '02. Choose Country' : '02. Pilih Negara'}
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#595959] dark:text-[#9CA6B8]">
                    <ServiceIcon name={selectedService.name} size="xs" />
                    <span>
                      {isEn ? 'For ' : 'Untuk '}
                      <strong className="text-[#171717] dark:text-[#F4F6FA]">{selectedService.name}</strong>
                    </span>
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929292] dark:text-[#7C869B]" />
                  <input
                    type="search"
                    value={countrySearch}
                    onChange={(e) => {
                      setCountrySearch(e.target.value);
                      setCountryPage(1);
                    }}
                    placeholder={isEn ? 'Search countries...' : 'Cari negara...'}
                    className="w-full min-h-[40px] rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] pl-9 pr-8 text-sm text-[#171717] dark:text-[#F4F6FA] placeholder:text-[#929292] dark:placeholder:text-[#667085] dark:text-[#7C869B] focus:border-[#F7931A] focus:bg-[#FFFFFF] dark:bg-[#0F1218] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20"
                  />
                  {countrySearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setCountrySearch('');
                        setCountryPage(1);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#929292] dark:text-[#7C869B] hover:text-[#171717] dark:hover:text-white cursor-pointer"
                      aria-label={isEn ? 'Clear country search' : 'Hapus pencarian negara'}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Popular Country Quick Picks */}
              {!loadingCountries && countries.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {POPULAR_COUNTRY_HINTS.map((item) => {
                    const isSelected = Boolean(
                      selectedCountry &&
                        (item.match.test(selectedCountry.name) || item.match.test(selectedCountry.isoCode)),
                    );
                    return (
                      <button
                        key={item.iso}
                        type="button"
                        onClick={() => handleQuickCountryClick(item.match, item.label)}
                        className={`btn-press inline-flex min-h-[34px] items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          isSelected
                            ? 'border-[#F7931A] bg-[#FFF6EB] dark:bg-[#F7931A]/12 text-[#171717] dark:text-[#F4F6FA]'
                            : 'border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] text-[#595959] dark:text-[#9CA6B8] hover:border-[#F7931A] hover:text-[#171717] dark:hover:text-white'
                        }`}
                      >
                        <CountryFlag isoCode={item.iso} name={item.label} size="xs" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-4 border-t border-[#E5E7EB] dark:border-[#1F2633] pt-2">
                {loadingCountries ? (
                  <div className="space-y-2 py-2">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div key={i} className="h-14 animate-pulse rounded-lg bg-[#F6F7F9] dark:bg-[#131823]" />
                    ))}
                  </div>
                ) : filteredCountries.length === 0 ? (
                  <div className="rounded-xl bg-[#F6F7F9] dark:bg-[#131823] px-6 py-10 text-center my-2">
                    <Globe className="mx-auto h-7 w-7 text-[#929292] dark:text-[#7C869B]" />
                    <p className="mt-2 text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
                      {isEn ? 'Country not found' : 'Negara tidak ditemukan'}
                    </p>
                    <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
                      {isEn
                        ? 'Try another keyword like Indonesia, Malaysia, or USA.'
                        : 'Coba kata kunci lain seperti Indonesia, Malaysia, atau USA.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div key={safeCountryPage} className="anim-panel divide-y divide-[#E5E7EB]">
                      {pagedCountries.map((country) => {
                        const active = selectedCountry?.code === country.code;
                        return (
                          <button
                            key={country.code}
                            type="button"
                            onClick={() => void selectCountry(country)}
                            className={`flex w-full min-h-[56px] items-center justify-between gap-4 px-2.5 py-2.5 text-left transition-colors cursor-pointer ${
                              active ? 'bg-[#FFF6EB] dark:bg-[#F7931A]/12' : 'hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <CountryFlag isoCode={country.isoCode} name={country.name} />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">
                                  {country.name}
                                </p>
                                <p className="text-[11px] text-[#595959] dark:text-[#9CA6B8] tabular-nums">
                                  {(resolveCountryIso(country.isoCode, country.name) ?? country.isoCode ?? '').toUpperCase() || 'INTL'}
                                  {country.stock > 0
                                    ? ` · ${country.stock.toLocaleString(isEn ? 'en-US' : 'id-ID')} ${isEn ? 'in stock' : 'stok'}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {country.price > 0 && (
                                <span className="font-mono text-sm font-bold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                                  {formatIDR(calcUnitPrice(country.price))}
                                </span>
                              )}
                              {active && <Check className="h-4 w-4 text-[#F7931A]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <PaginationBar
                      page={safeCountryPage}
                      totalItems={filteredCountries.length}
                      pageSize={PAGE_SIZE}
                      onPageChange={setCountryPage}
                      lang={lang}
                    />
                  </>
                )}
              </div>
            </section>
          )}

          {/* SECTION 03: PILIHAN HARGA & STOK */}
          {selectedService && selectedCountry && (
            <section
              ref={offerSectionRef}
              className="anim-panel scroll-mt-20 rounded-xl border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold tracking-tight text-[#171717] dark:text-[#F4F6FA]">
                    {isEn ? '03. Price & Stock Options' : '03. Pilihan Harga & Stok'}
                  </h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#595959] dark:text-[#9CA6B8]">
                    <ServiceIcon name={selectedService.name} size="xs" />
                    <strong className="text-[#171717] dark:text-[#F4F6FA]">{selectedService.name}</strong>
                    <span aria-hidden="true">·</span>
                    <CountryFlag isoCode={selectedCountry.isoCode} name={selectedCountry.name} size="xs" />
                    <strong className="text-[#171717] dark:text-[#F4F6FA]">{selectedCountry.name}</strong>
                  </p>
                </div>
              </div>

              {/* Recommended Auto Option */}
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className={`card-hover flex w-full items-center justify-between gap-4 rounded-xl border p-4 text-left cursor-pointer ${
                  !selectedProduct
                    ? 'border-[#F7931A] bg-[#FFF6EB] dark:bg-[#F7931A]/12'
                    : 'border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-bold text-[#171717] dark:text-[#F4F6FA]">
                      {isEn ? 'Auto Best Price' : 'Otomatis Termurah'}
                    </span>
                    <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                    <span className="text-xs font-semibold text-[#F7931A]">
                      {isEn ? 'Recommended' : 'Direkomendasikan'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#595959] dark:text-[#9CA6B8]">
                    {isEn
                      ? 'Automatically picks the lowest-priced available stock when you place the order.'
                      : 'Sistem memilihkan stok aktif dengan harga paling hemat saat tombol pesan ditekan.'}
                  </p>
                </div>
                {cheapestProductPrice > 0 && (
                  <span className="shrink-0 font-mono text-sm font-bold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                    {formatIDR(calcUnitPrice(cheapestProductPrice))}
                  </span>
                )}
              </button>

              {loadingOffers ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div key={i} className="h-[88px] animate-pulse rounded-xl bg-[#F6F7F9] dark:bg-[#131823]" />
                  ))}
                </div>
              ) : (
                <>
                  {/* Price & Stock Tile Grid */}
                  {products.length > 0 ? (
                    <div>
                      <div className="mb-2.5 flex items-center justify-between text-xs">
                        <h3 className="font-semibold text-[#171717] dark:text-[#F4F6FA]">
                          {isEn ? 'Price & Stock Options' : 'Pilihan Harga & Stok'}
                        </h3>
                        <span className="font-mono text-[#595959] dark:text-[#9CA6B8] tabular-nums">
                          {products.length} {isEn ? 'options' : 'opsi'}
                        </span>
                      </div>
                      <div key={safeProductPage} className="anim-panel grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {pagedProducts.map((prod) => {
                          const soldOut = prod.stock <= 0;
                          const isCheapest = prod.id === cheapestInStockProductId;
                          const active = selectedProduct?.id === prod.id;
                          return (
                            <button
                              key={prod.id}
                              type="button"
                              disabled={soldOut}
                              onClick={() => setSelectedProduct(prod)}
                              className={`card-hover flex min-h-[104px] flex-col justify-between rounded-xl border p-3 text-left transition-colors ${
                                soldOut
                                  ? 'cursor-not-allowed border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] opacity-55'
                                  : active
                                    ? 'cursor-pointer border-[#F7931A] bg-[#FFF6EB] dark:bg-[#F7931A]/12'
                                    : 'cursor-pointer border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] hover:border-[#F7931A] hover:bg-[#F6F7F9]/60 dark:hover:bg-[#1A2130]/60'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <ServiceIcon name={selectedService.name} size="sm" />
                                <span
                                  className={`text-[11px] font-semibold tabular-nums ${
                                    soldOut
                                      ? 'text-red-600 dark:text-red-400'
                                      : isCheapest
                                        ? 'text-[#F7931A]'
                                        : 'text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  {soldOut
                                    ? isEn
                                      ? 'Sold out'
                                      : 'Habis'
                                    : `${prod.stock.toLocaleString(isEn ? 'en-US' : 'id-ID')} ${isEn ? 'left' : 'stok'}`}
                                </span>
                              </div>
                              <div className="mt-2.5 min-w-0">
                                <p className="truncate text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
                                  {prod.operatorName || prod.name}
                                </p>
                                <div className="mt-1 flex items-baseline justify-between gap-1">
                                  <span className="font-mono text-sm font-bold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
                                    {formatIDR(calcUnitPrice(prod.price))}
                                  </span>
                                  {isCheapest && !soldOut && (
                                    <span className="text-[10px] font-semibold text-[#F7931A]">
                                      {isEn ? 'Best price' : 'Termurah'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <PaginationBar
                        page={safeProductPage}
                        totalItems={products.length}
                        pageSize={PAGE_SIZE}
                        onPageChange={setProductPage}
                        lang={lang}
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-[#595959] dark:text-[#9CA6B8]">
                      {isEn
                        ? 'You can order this country directly using Auto Best Price.'
                        : 'Anda dapat langsung memesan negara ini dengan mode Otomatis Termurah (operator acak tersedia otomatis).'}
                    </p>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        {/* Right Sticky Summary: Signature Bitcoin-Inspired Obsidian Vault Card */}
        <aside className="bn-vault-card overflow-hidden rounded-2xl p-5 sm:p-6 lg:sticky lg:top-20 lg:col-span-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <h3 className="text-sm font-bold text-white tracking-tight">
                {isEn ? 'Order Summary' : 'Ringkasan Pesanan'}
              </h3>
              <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                {isEn ? 'Final price shown before confirmation' : 'Harga final tampil sebelum konfirmasi'}
              </p>
            </div>
            <ShieldCheck className="h-5 w-5 text-[#F7931A]" />
          </div>

          <dl className="mt-4 divide-y divide-white/10 text-xs">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#9CA3AF]">{isEn ? 'Service' : 'Layanan'}</dt>
              <dd className="flex min-w-0 items-center gap-2 font-semibold text-white">
                {selectedService && <ServiceIcon name={selectedService.name} size="xs" />}
                <span className="truncate">{selectedService?.name ?? (isEn ? 'Not selected' : 'Belum dipilih')}</span>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#9CA3AF]">{isEn ? 'Country' : 'Negara'}</dt>
              <dd className="flex min-w-0 items-center gap-2 font-semibold text-white">
                {selectedCountry && (
                  <CountryFlag isoCode={selectedCountry.isoCode} name={selectedCountry.name} size="xs" />
                )}
                <span className="truncate">{selectedCountry?.name ?? (isEn ? 'Not selected' : 'Belum dipilih')}</span>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[#9CA3AF]">{isEn ? 'Option' : 'Opsi'}</dt>
              <dd className="truncate font-medium text-white">
                {selectedProduct
                  ? selectedProduct.operatorName || selectedProduct.name
                  : isEn
                    ? 'Auto Best Price'
                    : 'Otomatis Termurah'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3.5">
              <dt className="text-sm font-bold text-white">{isEn ? 'Total Price' : 'Total Harga'}</dt>
              <dd className="font-mono text-lg font-bold text-[#F7931A] tabular-nums">
                {finalUnitPrice > 0 ? formatIDR(finalUnitPrice) : 'Rp 0'}
              </dd>
            </div>
          </dl>

          {/* Wallet Readout inside Vault */}
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3">
            <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
              <Wallet className="h-3.5 w-3.5 text-[#F7931A]" />
              <span>{isEn ? 'Your Balance' : 'Saldo Anda'}</span>
            </div>
            <span className="font-mono text-xs font-bold text-white tabular-nums">
              {formatIDR(userBalance)}
            </span>
          </div>

          {isBalanceShort && (
            <p className="mt-2.5 text-[11px] leading-relaxed text-[#FBBF24]">
              {isEn
                ? 'Insufficient balance for this order. Please top up first.'
                : 'Saldo belum mencukupi untuk pesanan ini. Silakan isi saldo terlebih dahulu.'}
            </p>
          )}

          <button
            type="button"
            onClick={handleCheckout}
            disabled={!orderLiveEnabled || !selectedService || !selectedCountry || submitting}
            className="btn-press bn-amber-glow mt-4 w-full min-h-[44px] rounded-xl bg-[#F7931A] px-5 py-2.5 text-sm font-bold text-[#111317] hover:bg-[#FFA436] disabled:bg-white/10 disabled:text-[#9CA3AF] disabled:shadow-none disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting
              ? isEn
                ? 'Processing Order...'
                : 'Memproses Order...'
              : !orderLiveEnabled
                ? isEn
                  ? 'Opening Soon (Test Mode)'
                  : 'Segera Dibuka (Mode Uji)'
                : !selectedService
                  ? isEn
                    ? 'Select a Service First'
                    : 'Pilih Layanan Dulu'
                  : !selectedCountry
                    ? isEn
                      ? 'Select a Country First'
                      : 'Pilih Negara Dulu'
                    : isEn
                      ? 'Order Now'
                      : 'Pesan Sekarang'}
          </button>

          <button
            type="button"
            onClick={onNavigateDeposit}
            className="btn-press mt-2.5 w-full min-h-[40px] rounded-xl border border-white/15 bg-transparent py-2 text-xs font-semibold text-white hover:bg-white/[0.06] cursor-pointer"
          >
            {isEn ? 'Top Up Balance' : 'Isi Saldo'}
          </button>

          <p className="mt-4 text-[11px] leading-relaxed text-[#9CA3AF]">
            {isEn
              ? 'If no OTP arrives within 20 minutes or you cancel before receiving an OTP, your balance is refunded automatically.'
              : 'Jika OTP tidak masuk hingga batas waktu 20 menit atau pesanan dibatalkan sebelum OTP diterima, saldo otomatis kembali utuh.'}
          </p>
        </aside>
      </div>
    </div>
  );
}
