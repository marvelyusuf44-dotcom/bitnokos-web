import { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Globe2,
  Lock,
  MessageCircle,
  MessageSquare,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Timer,
  Users,
  Wallet,
} from 'lucide-react';
import heroSculptureImg from '../assets/images/blockchain_hero_sculpture_1798792703107.jpg';
import bentoMeshImg from '../assets/images/blockchain_global_mesh_1798792703782.jpg';
import bentoCubeImg from '../assets/images/bitcoin_node_cube_1798792703511.jpg';
import type { PublicConfig } from '../types';
import { formatIDR, formatTelegramUrl } from '../lib/api';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';
import { Reveal } from './Reveal';
import { CountryFlag, getServiceCategory, ServiceIcon } from './CatalogIcons';

interface LandingPageProps {
  config: PublicConfig | null;
  onNavigateAuth: (mode: 'login' | 'register' | 'admin-setup') => void;
}

const VALUE_STRIP = [
  {
    title: 'Nomor Virtual Sekali Pakai',
    desc: 'Lindungi nomor pribadi Anda saat mendaftar atau memverifikasi akun digital.',
  },
  {
    title: 'Multi Negara & Harga',
    desc: 'Pilih negara dan opsi harga sesuai ketersediaan stok serta anggaran Anda.',
  },
  {
    title: 'Kotak OTP Real-time',
    desc: 'Kode SMS verifikasi tampil otomatis setiap 5 detik langsung di dashboard.',
  },
  {
    title: 'Auto-Refund Tanpa OTP',
    desc: 'Saldo otomatis kembali ke wallet bila pesanan dibatalkan atau tidak menerima kode OTP.',
  },
];

const POPULAR_SHOWCASE = [
  'WhatsApp',
  'Telegram',
  'Google',
  'Shopee',
  'TikTok',
  'Instagram',
  'Gojek',
  'DANA',
];

const COUNTRY_SHOWCASE = [
  { iso: 'id', name: 'Indonesia', dial: '+62' },
  { iso: 'my', name: 'Malaysia', dial: '+60' },
  { iso: 'ph', name: 'Filipina', dial: '+63' },
  { iso: 'us', name: 'USA', dial: '+1' },
  { iso: 'gb', name: 'Inggris', dial: '+44' },
  { iso: 'br', name: 'Brasil', dial: '+55' },
  { iso: 'in', name: 'India', dial: '+91' },
  { iso: 'vn', name: 'Vietnam', dial: '+84' },
];

const PREVIEW_SERVICES = [
  { name: 'WhatsApp', sampleOtp: '482 917' },
  { name: 'Telegram', sampleOtp: '739 104' },
  { name: 'Google', sampleOtp: '615 280' },
  { name: 'Shopee', sampleOtp: '294 861' },
];

const PREVIEW_COUNTRIES = [
  { iso: 'id', name: 'Indonesia', sampleNumber: '+62 812 •••• 4821' },
  { iso: 'my', name: 'Malaysia', sampleNumber: '+60 11 •••• 9304' },
  { iso: 'ph', name: 'Filipina', sampleNumber: '+63 917 •••• 6512' },
  { iso: 'us', name: 'USA', sampleNumber: '+1 415 •••• 7289' },
];

const CATEGORIES = [
  {
    icon: MessageCircle,
    title: 'Pesan & Media Sosial',
    desc: 'Verifikasi akun komunikasi, komunitas, hingga kanal bisnis untuk memisahkan urusan pribadi dan kerja.',
    examples: 'Chat · Komunitas · Sosial Media',
  },
  {
    icon: ShoppingBag,
    title: 'Marketplace & Belanja',
    desc: 'Praktis untuk kebutuhan registrasi akun toko, verifikasi pembeli baru, maupun manajemen akun operasional.',
    examples: 'E-Commerce · Retail · Logistik',
  },
  {
    icon: Wallet,
    title: 'Layanan Digital & Langganan',
    desc: 'Cocok untuk uji coba aplikasi, platform produktivitas, tools kerja tim, hingga layanan hiburan online.',
    examples: 'SaaS · Streaming · Cloud App',
  },
  {
    icon: Building2,
    title: 'Kebutuhan Bisnis & Tim',
    desc: 'Kelola banyak verifikasi akun secara terstruktur dari satu dashboard dengan riwayat transaksi yang rapi.',
    examples: 'QA Testing · Agensi · Reseller',
  },
];

const WALKTHROUGH_STEPS = [
  {
    id: 0,
    number: '01',
    title: 'Pilih Layanan & Aplikasi',
    summary: 'Klik pintasan aplikasi populer atau ketik nama platform pada kolom pencarian cepat.',
    detail:
      'Semua layanan ditampilkan lengkap dengan ikon brand yang tajam, kategori singkat, dan navigasi 10 item per halaman agar mudah dipindai dari ponsel maupun desktop.',
    previewHeading: 'Katalog Layanan Cepat',
    previewRows: [
      { label: 'Navigasi katalog', value: '10 item per halaman' },
      { label: 'Pintasan cepat', value: 'Aplikasi & negara populer' },
      { label: 'Filter layanan', value: 'Pencarian instan & kategori' },
    ],
  },
  {
    id: 1,
    number: '02',
    title: 'Pilih Negara & Bandingkan Stok',
    summary: 'Tentukan asal negara nomor virtual dan periksa ketersediaan stok langsung.',
    detail:
      'Layar pemesanan menyatu dalam satu halaman progresif. Anda dapat melihat pilihan layanan sekaligus mengganti negara tanpa bolak-balik berpindah halaman.',
    previewHeading: 'Pemilihan Negara Presisi',
    previewRows: [
      { label: 'Cakupan wilayah', value: 'Lokal & internasional' },
      { label: 'Filter negara', value: 'Cari nama atau kode ISO' },
      { label: 'Informasi stok', value: 'Tampil transparan' },
    ],
  },
  {
    id: 2,
    number: '03',
    title: 'Pilih Harga atau Otomatis Hemat',
    summary: 'Biarkan sistem mencarikan stok termurah yang siap pakai, atau pilih opsi harga favorit.',
    detail:
      'Setiap opsi harga dan stok ditampilkan dalam grid kartu yang ringkas. Total harga pasti dan ketersediaan stok selalu terlihat jelas di Ringkasan Pesanan sebelum Anda konfirmasi.',
    previewHeading: 'Ringkasan Transparan',
    previewRows: [
      { label: 'Opsi rekomendasi', value: 'Otomatis termurah' },
      { label: 'Opsi lanjutan', value: 'Grid harga & stok' },
      { label: 'Perlindungan saldo', value: 'Otomatis refund bila batal' },
    ],
  },
  {
    id: 3,
    number: '04',
    title: 'Pantau & Salin di Kotak OTP',
    summary: 'Nomor virtual langsung aktif dan kode SMS diverifikasi otomatis tiap 5 detik.',
    detail:
      'Salin nomor dalam satu ketukan, tempel ke aplikasi tujuan, lalu pantau kode OTP yang masuk di panel khusus Kotak OTP lengkap dengan tombol resend gratis dan pembatalan sesuai ketentuan.',
    previewHeading: 'Panel Kotak OTP',
    previewRows: [
      { label: 'Pembaruan otomatis', value: 'Tiap 5 detik' },
      { label: 'Kirim ulang OTP', value: 'Gratis setelah OTP pertama' },
      { label: 'Arsip transaksi', value: 'Tersimpan di Riwayat' },
    ],
  },
];

const FAQS = [
  {
    q: 'Apa itu BitNokos dan nomor virtual OTP (NOKOS)?',
    a: 'BitNokos adalah platform layanan digital penyedia nomor virtual sementara (NOKOS) untuk menerima kode verifikasi SMS / OTP. Layanan ini membantu Anda memisahkan nomor pribadi dari aktivitas registrasi aplikasi, pengelolaan akun bisnis, atau pengujian layanan digital.',
  },
  {
    q: 'Apakah saya harus membeli kartu SIM fisik?',
    a: 'Tidak. Seluruh proses berlangsung 100% secara online melalui dashboard BitNokos — mulai dari pengisian saldo, pemilihan layanan dan negara, hingga penerimaan kode OTP.',
  },
  {
    q: 'Bagaimana cara mengisi saldo akun di BitNokos?',
    a: 'Anda dapat mengisi saldo kapan saja melalui menu Deposit di dashboard. Cukup pilih nominal yang diinginkan, selesaikan pembayaran sesuai instruksi yang tampil, lalu saldo akan masuk ke wallet akun Anda untuk memesan layanan.',
  },
  {
    q: 'Berapa lama kode OTP biasanya masuk?',
    a: 'Sebagian besar kode OTP diterima dalam hitungan detik hingga beberapa menit selama masa aktif nomor berjalan. Sistem kami memeriksa pesan masuk secara otomatis setiap 5 detik, dan Anda juga dapat menekan tombol Cek OTP secara manual.',
  },
  {
    q: 'Bagaimana jika nomor tidak menerima OTP hingga waktu habis?',
    a: 'Anda dapat membatalkan pesanan yang belum menerima OTP sesuai jeda yang berlaku, atau menunggu batas waktu 20 menit berakhir. Pesanan yang batal atau kedaluwarsa tanpa OTP akan otomatis mengembalikan saldo ke akun Anda.',
  },
  {
    q: 'Apakah saldo yang sudah masuk dapat ditarik tunai?',
    a: 'Tidak. Saldo wallet internal BitNokos khusus digunakan untuk transaksi layanan di dalam platform dan tidak dapat ditarik kembali ke rekening bank atau e-wallet. Kami menyarankan mengisi saldo sesuai kebutuhan.',
  },
  {
    q: 'Apakah nomor virtual ini bersifat permanen?',
    a: 'Tidak. Nomor virtual dirancang khusus untuk kebutuhan verifikasi OTP sementara. Hindari menggunakan nomor sementara untuk menyimpan aset keuangan pribadi jangka panjang yang memerlukan akses pemulihan permanen.',
  },
  {
    q: 'Bagaimana jika saya mengalami kendala saat transaksi?',
    a: 'Buka menu Pusat Bantuan di dashboard untuk membuat tiket bantuan lengkap dengan riwayat balasannya, atau langsung menghubungi tim dukungan resmi kami melalui Telegram.',
  },
];

export function LandingPage({ config, onNavigateAuth }: LandingPageProps) {
  const [activeStep, setActiveStep] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [previewServiceIdx, setPreviewServiceIdx] = useState(0);
  const [previewCountryIdx, setPreviewCountryIdx] = useState(0);
  const [copiedDemo, setCopiedDemo] = useState(false);

  const telegram = config?.telegramSupport ?? '@bitnokos_support';
  const currentWalkthrough = WALKTHROUGH_STEPS[activeStep] ?? WALKTHROUGH_STEPS[0];
  const referralEnabled = config?.referralEnabled ?? true;
  const referralBonusLabel =
    (config?.referralBonusType ?? 'percentage') === 'percentage'
      ? `${config?.referralBonusValue ?? 5}%`
      : formatIDR(config?.referralBonusValue ?? 0);

  const activePreviewService = PREVIEW_SERVICES[previewServiceIdx] ?? PREVIEW_SERVICES[0];
  const activePreviewCountry = PREVIEW_COUNTRIES[previewCountryIdx] ?? PREVIEW_COUNTRIES[0];

  function handleDemoCopy() {
    setCopiedDemo(true);
    window.setTimeout(() => setCopiedDemo(false), 1200);
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0C0F14] dark:bg-[#07080B] dark:text-[#F4F6FA] transition-colors">
      {/* Strict 3-Zone Architectural Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E6EE]/90 bg-[#FFFFFF]/88 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#07080B]/88">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-5 sm:px-8">
          <a
            href="#top"
            className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F7931A]"
          >
            <BrandMark size="md" tone="auto" />
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#525B6B] dark:text-[#9CA6B8] md:flex">
            <a href="#katalog" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0C0F14] dark:hover:text-white">
              Layanan
            </a>
            <a href="#keunggulan" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0C0F14] dark:hover:text-white">
              Keunggulan
            </a>
            <a href="#cara-kerja" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0C0F14] dark:hover:text-white">
              Cara Kerja
            </a>
            <a href="#faq" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#0C0F14] dark:hover:text-white">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle variant="icon" />
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="btn-press inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-[#F7931A] px-4 py-2 text-sm font-bold text-[#07080B] hover:bg-[#FFA436] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F7931A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF] dark:focus-visible:ring-offset-[#07080B]"
            >
              Masuk / Daftar
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {config?.announcement && (
          <div className="border-b border-[#F7931A]/25 bg-[#FFF6EB] dark:bg-[#11151E]">
            <div className="mx-auto max-w-6xl px-5 py-2.5 text-center text-xs sm:text-sm font-medium text-[#7C4103] dark:text-white/90 sm:px-8">
              {config.announcement}
            </div>
          </div>
        )}

        {/* Flagship Blockchain Architecture Hero */}
        <section className="bn-hero-surface relative overflow-hidden border-b border-[#E2E6EE] dark:border-white/[0.06]">
          <img
            src={heroSculptureImg}
            alt="Struktur rantai blok titanium BitNokos"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-full lg:w-[68%] object-cover object-center opacity-[0.16] dark:opacity-[0.58] mix-blend-multiply dark:mix-blend-lighten transition-opacity duration-300"
            referrerPolicy="no-referrer"
          />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#F6F7FA] via-[#F6F7FA]/88 to-[#F6F7FA]/30 dark:from-[#07080B] dark:via-[#07080B]/76 dark:to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#F6F7FA] to-transparent dark:from-[#07080B]"
            aria-hidden="true"
          />

          <div className="relative mx-auto max-w-6xl px-5 pt-14 pb-16 sm:px-8 lg:pt-20 lg:pb-20">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
              {/* Hero Copy */}
              <div className="lg:col-span-6 anim-enter">
                <p className="font-mono text-xs font-semibold tracking-wide text-[#C96F06] dark:text-[#F7931A]">
                  Platform Nomor Virtual OTP Indonesia
                </p>
                <h1 className="mt-4 max-w-2xl text-[clamp(2.3rem,4.5vw,3.65rem)] font-bold leading-[1.06] tracking-tight text-[#0C0F14] dark:text-[#F5F7FA] [text-wrap:balance]">
                  Verifikasi OTP presisi tinggi, cepat, dan aman tanpa kartu SIM fisik.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-[#525B6B] dark:text-[#A3ADBF]">
                  Dirancang dengan ketelitian arsitektur kriptografi modern untuk memisahkan nomor pribadi dari registrasi aplikasi dan kebutuhan akun digital Anda. Pilih layanan dan negara sesuai stok langsung, lalu pantau kode OTP real-time.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => onNavigateAuth('register')}
                    className="btn-press bn-amber-glow inline-flex min-h-[48px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-[#F7931A] px-6 py-2.5 text-sm font-bold text-[#07080B] hover:bg-[#FFA436] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F7931A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F7FA] dark:focus-visible:ring-offset-[#07080B]"
                  >
                    Mulai Sekarang
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <a
                    href="#katalog"
                    className="btn-press inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-xl border border-[#CBD2DF] bg-[#FFFFFF]/80 px-5 py-2.5 text-sm font-semibold text-[#0C0F14] hover:border-[#F7931A] hover:bg-[#FFFFFF] dark:border-white/15 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.09]"
                  >
                    Jelajahi Layanan
                  </a>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#525B6B] dark:text-[#9CA6B8]">
                  <span>100% online &amp; otomatis</span>
                  <span aria-hidden="true" className="text-[#CBD2DF] dark:text-white/25">·</span>
                  <span>Multi negara &amp; layanan</span>
                  <span aria-hidden="true" className="text-[#CBD2DF] dark:text-white/25">·</span>
                  <span>Auto-refund tanpa OTP</span>
                </div>
              </div>

              {/* Hero Right: Adaptive Blockchain OTP Console Preview */}
              <div className="lg:col-span-6 anim-enter" style={{ animationDelay: '100ms' }}>
                <div className="bn-console-glass relative overflow-hidden rounded-2xl p-5 sm:p-6">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#F7931A]/75 to-transparent" />
                  <div className="flex items-center justify-between border-b border-[#E2E6EE] pb-4 dark:border-white/10">
                    <div>
                      <p className="text-sm font-bold tracking-tight text-[#0C0F14] dark:text-white">
                        Kotak OTP BitNokos
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#525B6B] dark:text-[#9CA6B8]">
                        Pratinjau interaktif alur pemesanan &amp; kode masuk
                      </p>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#C96F06] dark:text-[#F7931A]">
                      Pratinjau
                    </span>
                  </div>

                  {/* Interactive Service Selector */}
                  <div className="mt-4">
                    <p className="mb-2 text-[11px] font-medium text-[#525B6B] dark:text-[#9CA6B8]">Pilih layanan</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {PREVIEW_SERVICES.map((svc, idx) => {
                        const active = previewServiceIdx === idx;
                        return (
                          <button
                            key={svc.name}
                            type="button"
                            onClick={() => setPreviewServiceIdx(idx)}
                            className={`btn-press flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'border-[#F7931A] bg-[#F7931A]/12 text-[#0C0F14] dark:bg-[#F7931A]/18 dark:text-white'
                                : 'border-[#E2E6EE] bg-[#FFFFFF]/70 text-[#525B6B] hover:border-[#CBD2DF] hover:text-[#0C0F14] dark:border-white/10 dark:bg-white/[0.03] dark:text-[#9CA6B8] dark:hover:border-white/20 dark:hover:text-white'
                            }`}
                          >
                            <ServiceIcon name={svc.name} size="xs" />
                            <span className="truncate">{svc.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interactive Country Selector */}
                  <div className="mt-4">
                    <p className="mb-2 text-[11px] font-medium text-[#525B6B] dark:text-[#9CA6B8]">Pilih negara</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {PREVIEW_COUNTRIES.map((cty, idx) => {
                        const active = previewCountryIdx === idx;
                        return (
                          <button
                            key={cty.iso}
                            type="button"
                            onClick={() => setPreviewCountryIdx(idx)}
                            className={`btn-press flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'border-[#F7931A] bg-[#F7931A]/12 text-[#0C0F14] dark:bg-[#F7931A]/18 dark:text-white'
                                : 'border-[#E2E6EE] bg-[#FFFFFF]/70 text-[#525B6B] hover:border-[#CBD2DF] hover:text-[#0C0F14] dark:border-white/10 dark:bg-white/[0.03] dark:text-[#9CA6B8] dark:hover:border-white/20 dark:hover:text-white'
                            }`}
                          >
                            <CountryFlag isoCode={cty.iso} name={cty.name} size="xs" />
                            <span className="truncate">{cty.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Simulated Vault OTP Display */}
                  <div
                    key={`${activePreviewService.name}-${activePreviewCountry.iso}`}
                    className="anim-panel mt-5 rounded-xl border border-[#1E2430] bg-[#0B0E14] p-4 text-white sm:p-5"
                  >
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="inline-flex items-center gap-2 font-semibold text-white">
                        <ServiceIcon name={activePreviewService.name} size="xs" />
                        <span>{activePreviewService.name}</span>
                        <span aria-hidden="true" className="text-white/25">·</span>
                        <CountryFlag isoCode={activePreviewCountry.iso} name={activePreviewCountry.name} size="xs" />
                        <span className="text-[#9CA6B8]">{activePreviewCountry.name}</span>
                      </span>
                      <span className="font-mono text-[#9CA6B8] tabular-nums">19:42</span>
                    </div>

                    <div className="mt-4 flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <span className="block text-[11px] text-[#9CA6B8]">Contoh nomor virtual</span>
                        <span className="mt-0.5 block font-mono text-sm font-semibold text-white tabular-nums">
                          {activePreviewCountry.sampleNumber}
                        </span>
                      </div>
                      <div className="sm:text-right">
                        <span className="block text-[11px] text-[#9CA6B8]">Contoh kode OTP</span>
                        <div className="mt-0.5 flex items-center gap-2 sm:justify-end">
                          <span className="font-mono text-2xl font-bold tracking-[0.22em] text-[#F7931A] tabular-nums">
                            {activePreviewService.sampleOtp}
                          </span>
                          <button
                            type="button"
                            onClick={handleDemoCopy}
                            aria-label="Contoh salin OTP"
                            className="rounded-lg border border-white/10 bg-white/[0.06] p-1.5 text-white hover:bg-white/[0.12] cursor-pointer"
                          >
                            {copiedDemo ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigateAuth('register')}
                    className="btn-press mt-4 flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#CBD2DF] bg-[#FFFFFF] text-xs font-semibold text-[#0C0F14] hover:border-[#F7931A] hover:bg-[#FFF6EB] dark:border-white/14 dark:bg-white/[0.04] dark:text-white dark:hover:border-[#F7931A] dark:hover:bg-[#F7931A]/12 cursor-pointer"
                  >
                    Buka Dashboard Lengkap
                    <ArrowRight className="h-3.5 w-3.5 text-[#F7931A]" />
                  </button>
                </div>
              </div>
            </div>

            {/* Full-width 4-Column Value Strip */}
            <div className="mt-14 grid grid-cols-1 gap-6 border-t border-[#E2E6EE] pt-10 dark:border-white/10 sm:grid-cols-2 lg:grid-cols-4">
              {VALUE_STRIP.map((item, idx) => (
                <Reveal key={item.title} delay={idx * 65} className="space-y-1.5">
                  <span className="font-mono text-xs font-semibold text-[#C96F06] dark:text-[#F7931A] tabular-nums">
                    0{idx + 1}.
                  </span>
                  <h2 className="text-sm font-bold text-[#0C0F14] dark:text-white">{item.title}</h2>
                  <p className="text-xs leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">{item.desc}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Popular Services & Countries Showcase */}
        <section id="katalog" className="bn-tech-grid border-b border-[#E2E6EE] py-16 dark:border-white/[0.06] sm:py-22">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <Reveal className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <p className="font-mono text-xs font-semibold text-[#C96F06] dark:text-[#F7931A]">
                  Layanan &amp; Negara Populer
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0C0F14] dark:text-[#F5F7FA] sm:text-3xl [text-wrap:balance]">
                  Akses cepat ke platform verifikasi yang paling sering digunakan
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">
                  Masuk ke dashboard untuk melihat harga dan stok terbaru secara langsung dari berbagai negara.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateAuth('register')}
                className="btn-press inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 self-start whitespace-nowrap rounded-xl bg-[#0C0F14] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D2330] dark:bg-[#F7931A] dark:text-[#07080B] dark:hover:bg-[#FFA436] sm:self-auto"
              >
                Lihat Semua Layanan
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </Reveal>

            <div className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {POPULAR_SHOWCASE.map((name, idx) => (
                <Reveal key={name} delay={idx * 45}>
                  <button
                    type="button"
                    onClick={() => onNavigateAuth('register')}
                    className="card-hover bn-light-panel group flex w-full items-center justify-between gap-3 rounded-xl p-4 text-left hover:border-[#F7931A] dark:hover:border-[#F7931A] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <ServiceIcon name={name} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#0C0F14] dark:text-white">{name}</p>
                        <p className="truncate text-[11px] text-[#525B6B] dark:text-[#8F99AC]">
                          {getServiceCategory(name)}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#7C8596] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[#F7931A]" />
                  </button>
                </Reveal>
              ))}
            </div>

            {/* Popular Country Flags Strip */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] px-5 py-4 dark:border-[#1F2633] dark:bg-[#0F1218]">
              <span className="text-xs font-semibold text-[#0C0F14] dark:text-white">Pilihan negara populer:</span>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
                {COUNTRY_SHOWCASE.map((cty) => (
                  <button
                    key={cty.iso}
                    type="button"
                    onClick={() => onNavigateAuth('register')}
                    className="inline-flex items-center gap-2 text-xs font-medium text-[#0C0F14] transition-colors hover:text-[#F7931A] dark:text-[#CBD2DF] dark:hover:text-[#F7931A] cursor-pointer whitespace-nowrap"
                  >
                    <CountryFlag isoCode={cty.iso} name={cty.name} size="sm" />
                    <span>{cty.name}</span>
                    <span className="font-mono text-[11px] text-[#7C8596] tabular-nums">{cty.dial}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric Blockchain Vault Bento Capabilities */}
        <section id="keunggulan" className="bg-[#F4F6F9] py-16 dark:bg-[#07080B] sm:py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <Reveal className="max-w-2xl">
              <p className="font-mono text-xs font-semibold text-[#C96F06] dark:text-[#F7931A]">Mengapa BitNokos</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0C0F14] dark:text-[#F5F7FA] sm:text-3xl [text-wrap:balance]">
                Arsitektur presisi berstandar teknologi finansial modern dalam antarmuka bersih.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8] sm:text-base">
                Kami merancang setiap detail—mulai dari alur pemilihan nomor, transparansi harga dan stok, hingga pengembalian dana otomatis—agar nyaman dipakai siapa saja.
              </p>
            </Reveal>

            <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Dominant Dark Blockchain Mesh Card */}
              <Reveal className="lg:col-span-7 flex">
                <div className="group relative flex min-h-[360px] w-full flex-col justify-end overflow-hidden rounded-2xl border border-[#202735] bg-[#090B10] text-white">
                  <img
                    src={bentoMeshImg}
                    alt="Visualisasi jaringan node global BitNokos"
                    className="absolute inset-0 h-full w-full object-cover opacity-85 transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#07080B] via-[#07080B]/55 to-transparent" />
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#F7931A]/70 to-transparent" />
                  <div className="relative p-7 sm:p-8">
                    <Globe2 className="h-6 w-6 text-[#F7931A]" />
                    <h3 className="mt-4 text-xl font-bold tracking-tight text-white sm:text-2xl">
                      Jaringan lintas negara dalam satu halaman progresif
                    </h3>
                    <p className="mt-2 max-w-lg text-sm leading-relaxed text-white/80">
                      Bandingkan negara, harga, dan stok secara berdampingan tanpa berpindah-pindah layar. Gunakan mode Otomatis Termurah bila ingin proses yang paling praktis.
                    </p>
                  </div>
                </div>
              </Reveal>

              {/* Right Cryptographic Cube Security Card */}
              <Reveal delay={80} className="lg:col-span-5 flex">
                <div className="group relative flex min-h-[360px] w-full flex-col justify-end overflow-hidden rounded-2xl border border-[#202735] bg-[#090B10] text-white">
                  <img
                    src={bentoCubeImg}
                    alt="Kubus keamanan kriptografi BitNokos"
                    className="absolute inset-0 h-full w-full object-cover opacity-90 transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#07080B] via-[#07080B]/48 to-transparent" />
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#F7931A]/70 to-transparent" />
                  <div className="relative p-7">
                    <Lock className="h-5 w-5 text-[#F7931A]" />
                    <h3 className="mt-3.5 text-lg font-bold text-white">
                      Privasi Nomor Utama Terjaga
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-white/80">
                      Pisahkan identitas nomor pribadi Anda dari registrasi aplikasi baru dan pengelolaan akun operasional.
                    </p>
                  </div>
                </div>
              </Reveal>

              {/* Bottom Feature Trio */}
              <Reveal delay={60} className="lg:col-span-4 flex">
                <div className="card-hover bn-light-panel w-full rounded-2xl p-6 sm:p-7">
                  <Timer className="h-5 w-5 text-[#F7931A]" />
                  <h3 className="mt-4 text-base font-bold text-[#0C0F14] dark:text-white">
                    Pemantauan OTP Real-time
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">
                    Status pesanan, sisa masa aktif nomor, dan kode SMS yang masuk diperbarui otomatis tiap 5 detik di panel Kotak OTP.
                  </p>
                </div>
              </Reveal>

              <Reveal delay={120} className="lg:col-span-4 flex">
                <div className="card-hover bn-light-panel w-full rounded-2xl p-6 sm:p-7">
                  <ReceiptText className="h-5 w-5 text-[#F7931A]" />
                  <h3 className="mt-4 text-base font-bold text-[#0C0F14] dark:text-white">
                    Auto-Refund &amp; Riwayat Jelas
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">
                    Harga dan stok tampil transparan sebelum pesan. Setiap pembelian, pembatalan, dan pengembalian saldo tercatat rapi di riwayat akun.
                  </p>
                </div>
              </Reveal>

              <Reveal delay={180} className="lg:col-span-4 flex">
                <div className="card-hover bn-light-panel w-full rounded-2xl p-6 sm:p-7">
                  <Users className="h-5 w-5 text-[#F7931A]" />
                  <h3 className="mt-4 text-base font-bold text-[#0C0F14] dark:text-white">
                    Program Bonus Referral
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">
                    {referralEnabled
                      ? `Bagikan tautan undangan unik Anda dan peroleh bonus ${referralBonusLabel} dari setiap deposit terverifikasi sesuai ketentuan.`
                      : 'Kelola tautan undangan dan pantau riwayat bonus langsung dari dashboard akun Anda.'}
                  </p>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Use Cases / Categories */}
        <section id="layanan" className="border-t border-[#E2E6EE] bg-[#FFFFFF] dark:border-white/[0.06] dark:bg-[#090B10]">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
            <Reveal className="max-w-2xl">
              <p className="font-mono text-xs font-semibold text-[#C96F06] dark:text-[#F7931A]">Kegunaan &amp; Solusi</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0C0F14] dark:text-[#F5F7FA] sm:text-3xl [text-wrap:balance]">
                Mendukung berbagai kebutuhan verifikasi akun modern
              </h2>
            </Reveal>

            <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {CATEGORIES.map((cat, idx) => {
                const Icon = cat.icon;
                return (
                  <Reveal key={cat.title} delay={idx * 70} className="border-t border-[#E2E6EE] pt-6 dark:border-[#1F2633]">
                    <Icon className="h-5 w-5 text-[#F7931A]" />
                    <h3 className="mt-4 text-base font-bold text-[#0C0F14] dark:text-white">{cat.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">{cat.desc}</p>
                    <p className="mt-3 text-xs font-medium text-[#7C8596]">{cat.examples}</p>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* Interactive 4-Step Walkthrough */}
        <section id="cara-kerja" className="border-t border-[#E2E6EE] bg-[#F4F6F9] py-16 dark:border-white/[0.06] dark:bg-[#07080B] sm:py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <Reveal className="max-w-2xl">
              <p className="font-mono text-xs font-semibold text-[#C96F06] dark:text-[#F7931A]">Cara Kerja</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0C0F14] dark:text-[#F5F7FA] sm:text-3xl [text-wrap:balance]">
                Empat langkah presisi dari pilih layanan hingga kode OTP masuk
              </h2>
            </Reveal>

            <div className="mt-10 grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
              <Reveal className="flex flex-col gap-2.5 lg:col-span-6">
                {WALKTHROUGH_STEPS.map((step) => {
                  const isActive = activeStep === step.id;
                  return (
                    <button
                      key={step.number}
                      type="button"
                      onClick={() => setActiveStep(step.id)}
                      className={`btn-press w-full cursor-pointer rounded-xl border p-5 text-left ${
                        isActive
                          ? 'border-[#F7931A] bg-[#FFFFFF] shadow-[0_10px_28px_-18px_rgba(247,147,26,0.45)] dark:bg-[#10141C]'
                          : 'border-[#E2E6EE] bg-transparent hover:bg-[#FFFFFF]/80 dark:border-[#1F2633] dark:hover:bg-[#0F1218]'
                      }`}
                    >
                      <div className="flex items-start gap-4">
                        <span
                          className={`pt-0.5 font-mono text-sm font-bold tabular-nums transition-colors ${
                            isActive ? 'text-[#F7931A]' : 'text-[#7C8596]'
                          }`}
                        >
                          {step.number}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-[#0C0F14] dark:text-white">{step.title}</h3>
                          <p className="mt-1 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">{step.summary}</p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </Reveal>

              <Reveal delay={100} className="lg:col-span-6">
                <div className="bn-vault-card flex h-full flex-col justify-between overflow-hidden rounded-2xl p-7 sm:p-8">
                  <div key={currentWalkthrough.id} className="anim-panel">
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <span className="font-mono text-xs font-semibold text-[#F7931A] tabular-nums">
                        Langkah {currentWalkthrough.number} / 04
                      </span>
                      <ShieldCheck className="h-4 w-4 text-[#F7931A]" />
                    </div>

                    <h3 className="mt-6 text-2xl font-bold tracking-tight text-white">
                      {currentWalkthrough.previewHeading}
                    </h3>
                    <p className="mt-3 text-sm leading-relaxed text-[#A3ADBF]">
                      {currentWalkthrough.detail}
                    </p>

                    <dl className="mt-7 divide-y divide-white/10 border-y border-white/10 text-sm">
                      {currentWalkthrough.previewRows.map((row) => (
                        <div key={row.label} className="flex items-center justify-between gap-4 py-3.5">
                          <dt className="text-[#9CA6B8]">{row.label}</dt>
                          <dd className="flex items-center gap-1.5 font-semibold text-white">
                            <CheckCircle2 className="h-4 w-4 text-[#F7931A]" />
                            <span>{row.value}</span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-xs text-[#9CA6B8]">
                      <Smartphone className="h-4 w-4 text-[#F7931A]" />
                      <span>Optimal di ponsel maupun desktop</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateAuth('register')}
                      className="btn-press inline-flex min-h-[42px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-[#F7931A] px-5 py-2 text-sm font-bold text-[#07080B] hover:bg-[#FFA436]"
                    >
                      Coba di Dashboard
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-[#E2E6EE] bg-[#FFFFFF] dark:border-white/[0.06] dark:bg-[#090B10]">
          <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8 sm:py-24">
            <Reveal className="text-center">
              <p className="font-mono text-xs font-semibold text-[#C96F06] dark:text-[#F7931A]">Pertanyaan Umum</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0C0F14] dark:text-[#F5F7FA] sm:text-3xl">
                Hal yang sering ditanyakan pelanggan
              </h2>
              <p className="mt-2 text-sm text-[#525B6B] dark:text-[#9CA6B8]">
                Penjelasan transparan seputar nomor virtual, alur pemesanan, refund otomatis, dan keamanan akun.
              </p>
            </Reveal>

            <Reveal delay={80} className="mt-10 divide-y divide-[#E2E6EE] border-y border-[#E2E6EE] dark:divide-[#1F2633] dark:border-[#1F2633]">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left text-sm font-semibold text-[#0C0F14] transition-colors hover:text-[#F7931A] dark:text-[#F4F6FA] dark:hover:text-[#F7931A] sm:text-base"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#525B6B] transition-transform duration-300 dark:text-[#9CA6B8] ${
                          isOpen ? 'rotate-180 text-[#F7931A] dark:text-[#F7931A]' : ''
                        }`}
                      />
                    </button>
                    <div className="anim-accordion" data-open={isOpen}>
                      <div className="anim-accordion-inner">
                        <p className="pb-5 text-sm leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">{item.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </Reveal>
          </div>
        </section>

        {/* Final Obsidian Blockchain CTA */}
        <section className="bg-[#F4F6F9] py-16 dark:bg-[#07080B] sm:py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <Reveal>
              <div className="bn-vault-card relative overflow-hidden rounded-2xl px-7 py-12 sm:px-12 sm:py-14">
                <img
                  src={heroSculptureImg}
                  alt="Latar arsitektural BitNokos"
                  className="pointer-events-none absolute inset-y-0 right-0 h-full w-full md:w-[60%] object-cover opacity-[0.28]"
                  referrerPolicy="no-referrer"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0E14] via-[#0B0E14]/88 to-transparent" />
                <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
                  <div className="max-w-xl">
                    <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl [text-wrap:balance]">
                      Siap mulai verifikasi akun dengan pengalaman yang lebih cepat dan presisi?
                    </h2>
                    <p className="mt-3 text-sm leading-relaxed text-[#A3ADBF] sm:text-base">
                      Buat akun gratis dalam hitungan detik dengan Google atau email, lalu kelola nomor virtual dan riwayat pesanan Anda dari satu dashboard modern.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigateAuth('register')}
                      className="btn-press bn-amber-glow inline-flex min-h-[46px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-[#F7931A] px-6 py-2.5 text-sm font-bold text-[#07080B] hover:bg-[#FFA436]"
                    >
                      Daftar Gratis
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <a
                      href={formatTelegramUrl(telegram)}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-press inline-flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-xl border border-white/20 bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
                    >
                      <MessageSquare className="h-4 w-4" />
                      Tanya CS Telegram
                    </a>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* Adaptive Architectural Footer */}
      <footer className="border-t border-[#E2E6EE] bg-[#FFFFFF] text-[#0C0F14] dark:border-[#1B2230] dark:bg-[#050608] dark:text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12 sm:px-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm space-y-4">
            <BrandMark size="sm" tone="auto" />
            <p className="text-xs leading-relaxed text-[#525B6B] dark:text-[#9CA6B8]">
              Platform layanan nomor virtual OTP untuk kebutuhan verifikasi akun digital yang cepat, transparan, dan mudah dikelola.
            </p>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-[#525B6B] dark:text-[#8F99AC]">Tema:</span>
              <ThemeToggle variant="segmented" />
            </div>
            <p className="text-xs text-[#7C8596] dark:text-[#6B7280]">
              © {new Date().getFullYear()} BitNokos. Hak cipta dilindungi.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 text-sm">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#0C0F14] dark:text-white">Navigasi</p>
              <ul className="space-y-2 text-xs text-[#525B6B] dark:text-[#9CA6B8]">
                <li><a href="#katalog" className="hover:text-[#F7931A]">Layanan</a></li>
                <li><a href="#keunggulan" className="hover:text-[#F7931A]">Keunggulan</a></li>
                <li><a href="#cara-kerja" className="hover:text-[#F7931A]">Cara Kerja</a></li>
                <li><a href="#faq" className="hover:text-[#F7931A]">FAQ</a></li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#0C0F14] dark:text-white">Akun</p>
              <ul className="space-y-2 text-xs text-[#525B6B] dark:text-[#9CA6B8]">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateAuth('login')}
                    className="cursor-pointer hover:text-[#F7931A]"
                  >
                    Masuk
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateAuth('register')}
                    className="cursor-pointer hover:text-[#F7931A]"
                  >
                    Buat Akun
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 col-span-2 sm:col-span-1">
              <p className="text-xs font-semibold text-[#0C0F14] dark:text-white">Bantuan</p>
              <a
                href={formatTelegramUrl(telegram)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-[#525B6B] transition-colors hover:text-[#F7931A] dark:text-[#9CA6B8]"
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#F7931A]" />
                <span>{telegram}</span>
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
