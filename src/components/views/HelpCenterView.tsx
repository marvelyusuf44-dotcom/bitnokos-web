import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, MessageSquare, Send } from 'lucide-react';
import type { SupportTicket, User } from '../../types';
import { formatDateTime, formatTelegramUrl } from '../../lib/api';
import {
  addFirestoreTicketReply,
  createFirestoreTicket,
  fetchFirestoreTickets,
} from '../../lib/firestore-data';

const FAQS: Record<'id' | 'en', { q: string; a: string }[]> = {
  id: [
    {
      q: 'Bagaimana cara memesan nomor virtual di BitNokos?',
      a: 'Masuk ke menu Order Nokos dalam satu halaman ringkas: pilih layanan (lengkap dengan ikon & pagination 10 item), pilih negara dengan bendera, lalu pilih harga terbaik sebelum konfirmasi pesanan.',
    },
    {
      q: 'Mengapa saldo belum bertambah setelah membuka tagihan deposit?',
      a: 'Saldo hanya bertambah setelah pembayaran Anda selesai dan terverifikasi. Pastikan nominal transfer sesuai dengan total tagihan yang ditampilkan sebelum batas waktu berakhir.',
    },
    {
      q: 'Apa yang harus dilakukan jika OTP belum masuk?',
      a: 'Pantau halaman Kotak OTP karena sistem memeriksa OTP otomatis. Anda juga dapat menekan tombol Cek OTP secara manual, atau gunakan opsi kirim ulang dan batalkan bila tersedia pada pesanan tersebut.',
    },
  ],
  en: [
    {
      q: 'How do I order a virtual number on BitNokos?',
      a: 'Open Order Nokos: pick a service, select a country, and choose the best available pricing option before confirming your order.',
    },
    {
      q: 'Why hasn’t my balance updated after creating a deposit invoice?',
      a: 'Your balance is only credited after payment is completed and verified. Make sure you transfer the exact total shown before the invoice expires.',
    },
    {
      q: 'What should I do if the OTP code has not arrived?',
      a: 'Watch the OTP Inbox — the system checks automatically every 5 seconds. You can also press Check OTP manually, resend the OTP, or cancel if no OTP has arrived yet.',
    },
  ],
};

export function HelpCenterView({
  user,
  telegramSupport,
  lang,
}: {
  user: User;
  telegramSupport: string;
  lang: 'id' | 'en';
}) {
  const isEn = lang === 'en';
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'order' | 'deposit' | 'referral' | 'account' | 'other'>('order');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [expandedTicket, setExpandedTicket] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const loadTickets = useCallback(async () => {
    try {
      const items = await fetchFirestoreTickets(user.id);
      setTickets(items);
    } catch {
      setTickets([]);
    }
  }, [user.id]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  async function handleSubmitTicket(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await createFirestoreTicket({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        subject,
        category,
        message,
      });
      setSubject('');
      setMessage('');
      setFeedback({
        type: 'ok',
        text: isEn
          ? 'Support ticket submitted. Our team will follow up shortly.'
          : 'Tiket bantuan berhasil dikirim. Tim kami akan segera menindaklanjuti.',
      });
      await loadTickets();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Failed to submit ticket.' : 'Gagal mengirim tiket.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReply(ticketId: string) {
    if (!replyText.trim()) return;
    try {
      await addFirestoreTicketReply({
        ticketId,
        authorId: user.id,
        authorName: user.name,
        authorRole: 'customer',
        message: replyText,
      });
      setReplyText('');
      await loadTickets();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Failed to send reply.' : 'Gagal mengirim balasan.',
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* FAQ & Guide */}
        <div className="space-y-6 lg:col-span-6">
          <div className="bn-light-panel rounded-2xl p-5 sm:p-6">
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
              {isEn ? 'How to Order' : 'Panduan Pembelian'}
            </h2>
            <ol className="mt-4 space-y-2.5 text-sm text-[#595959] dark:text-[#9CA6B8]">
              <li>
                <span className="font-mono font-semibold text-[#F7931A]">01.</span>{' '}
                {isEn ? 'Top up your balance from the Deposit menu.' : 'Isi saldo akun melalui menu Deposit.'}
              </li>
              <li>
                <span className="font-mono font-semibold text-[#F7931A]">02.</span>{' '}
                {isEn ? 'Open Order Nokos and pick a service, country, and price option.' : 'Buka Order Nokos lalu pilih layanan, negara, dan opsi harga.'}
              </li>
              <li>
                <span className="font-mono font-semibold text-[#F7931A]">03.</span>{' '}
                {isEn ? 'Review the summary and press Order Now.' : 'Periksa ringkasan harga dan tekan Pesan Sekarang.'}
              </li>
              <li>
                <span className="font-mono font-semibold text-[#F7931A]">04.</span>{' '}
                {isEn ? 'Track and copy incoming OTP codes in the OTP Inbox.' : 'Pantau dan salin kode OTP masuk di halaman Kotak OTP.'}
              </li>
            </ol>
          </div>

          <div className="bn-light-panel rounded-2xl p-5 sm:p-6">
            <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">FAQ</h2>
            <div className="mt-3 divide-y divide-[#E4E7EC] dark:divide-[#1F2633]">
              {FAQS[lang].map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 py-3.5 text-left text-sm font-semibold text-[#171717] dark:text-[#F4F6FA] transition-colors hover:text-[#F7931A] cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown className={`h-4 w-4 shrink-0 text-[#929292] dark:text-[#7C869B] transition-transform duration-300 ${isOpen ? 'rotate-180 text-[#F7931A]' : ''}`} />
                    </button>
                    <div className="anim-accordion" data-open={isOpen}>
                      <div className="anim-accordion-inner">
                        <p className="pb-3.5 text-xs leading-relaxed text-[#595959] dark:text-[#9CA6B8]">{item.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bn-vault-card flex items-center justify-between gap-4 rounded-2xl p-5 sm:p-6">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white">
                {isEn ? 'Official Telegram Support' : 'Kontak Telegram Resmi'}
              </h3>
              <p className="mt-0.5 truncate font-mono text-xs text-[#9CA3AF]">{telegramSupport}</p>
            </div>
            <a
              href={formatTelegramUrl(telegramSupport)}
              target="_blank"
              rel="noreferrer"
              className="btn-press bn-amber-glow inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#F7931A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#DF810E] whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {isEn ? 'Contact' : 'Hubungi'}
            </a>
          </div>
        </div>

        {/* Ticket Form */}
        <form
          onSubmit={handleSubmitTicket}
          className="bn-light-panel h-fit rounded-2xl p-5 sm:p-6 space-y-4 lg:col-span-6"
        >
          <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
            {isEn ? 'Submit a Support Ticket' : 'Kirim Tiket Bantuan'}
          </h2>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]" htmlFor="tkt-subject">
              {isEn ? 'Subject' : 'Judul Kendala'}
            </label>
            <input
              id="tkt-subject"
              type="text"
              required
              minLength={4}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={isEn ? 'e.g. Question about deposit confirmation' : 'Contoh: Pertanyaan terkait deposit saldo'}
              className="w-full min-h-[42px] rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] px-3.5 text-sm focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]" htmlFor="tkt-cat">
              {isEn ? 'Category' : 'Kategori'}
            </label>
            <select
              id="tkt-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as typeof category)}
              className="w-full min-h-[42px] rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] px-3.5 text-sm focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20"
            >
              <option value="order">{isEn ? 'Nokos Order' : 'Pesanan Nokos'}</option>
              <option value="deposit">{isEn ? 'Balance Deposit' : 'Deposit Saldo'}</option>
              <option value="referral">Referral</option>
              <option value="account">{isEn ? 'Account & Security' : 'Akun & Keamanan'}</option>
              <option value="other">{isEn ? 'Other' : 'Lainnya'}</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]" htmlFor="tkt-msg">
              {isEn ? 'Description' : 'Deskripsi'}
            </label>
            <textarea
              id="tkt-msg"
              required
              minLength={10}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={isEn ? 'Briefly describe your issue or question...' : 'Jelaskan kendala atau pertanyaan Anda secara singkat dan jelas...'}
              className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] p-3.5 text-sm focus:border-[#F7931A] focus:outline-none focus:ring-2 focus:ring-[#F7931A]/20"
            />
          </div>

          {feedback && (
            <p className={`text-xs font-medium ${feedback.type === 'ok' ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
              {feedback.text}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-press bn-amber-glow inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#F7931A] px-5 text-sm font-semibold text-white hover:bg-[#DF810E] disabled:opacity-60 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {submitting
              ? isEn
                ? 'Sending...'
                : 'Mengirim...'
              : isEn
                ? 'Submit Ticket'
                : 'Kirim Tiket'}
          </button>
        </form>
      </div>

      {/* Ticket History */}
      <div className="bn-light-panel rounded-2xl overflow-hidden">
        <div className="border-b border-[#E4E7EC] dark:border-[#1F2633] px-5 py-4">
          <h2 className="text-base font-semibold text-[#171717] dark:text-[#F4F6FA]">
            {isEn ? 'Support Ticket History' : 'Riwayat Tiket Bantuan'}
          </h2>
        </div>

        {tickets.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#595959] dark:text-[#9CA6B8]">
            {isEn ? 'No support tickets created yet.' : 'Belum ada tiket bantuan yang dibuat.'}
          </div>
        ) : (
          <div className="divide-y divide-[#E4E7EC] dark:divide-[#1F2633]">
            {tickets.map((t) => {
              const open = expandedTicket === t.id;
              return (
                <div key={t.id} className="px-5 py-4">
                  <button
                    type="button"
                    onClick={() => setExpandedTicket(open ? null : t.id)}
                    className="flex w-full items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#171717] dark:text-[#F4F6FA]">{t.subject}</p>
                      <p className="mt-0.5 text-xs text-[#595959] dark:text-[#9CA6B8]">
                        <span className="font-mono">{t.id}</span> · {t.category} · {formatDateTime(t.createdAt, lang)}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold capitalize text-[#F7931A]">
                      {t.status}
                    </span>
                  </button>

                  {open && (
                    <div className="mt-4 space-y-3 border-t border-[#E4E7EC] dark:border-[#1F2633] pt-4">
                      <div className="rounded-xl bg-[#F5F6F8] dark:bg-[#131823] p-3 text-sm text-[#171717] dark:text-[#F4F6FA]">
                        {t.message}
                      </div>
                      {t.replies.map((r) => (
                        <div
                          key={r.id}
                          className={`rounded-xl p-3 text-sm ${
                            r.authorRole === 'admin'
                              ? 'border border-[#F7931A]/30 bg-[#FFF6EB] dark:bg-[#F7931A]/12'
                              : 'bg-[#F5F6F8] dark:bg-[#131823]'
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#171717] dark:text-[#F4F6FA]">
                            {r.authorName} · <span className="font-normal text-[#595959] dark:text-[#9CA6B8]">{formatDateTime(r.createdAt, lang)}</span>
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-[#171717] dark:text-[#F4F6FA]">{r.message}</p>
                        </div>
                      ))}

                      {t.status !== 'closed' && (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder={isEn ? 'Write a reply...' : 'Tulis balasan...'}
                            className="flex-1 min-h-[40px] rounded-xl border border-[#E4E7EC] dark:border-[#1F2633] px-3 text-sm focus:border-[#F7931A] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleReply(t.id)}
                            className="btn-press rounded-xl bg-[#0C0E13] px-4 text-xs font-semibold text-white hover:bg-[#1F2430] cursor-pointer"
                          >
                            {isEn ? 'Reply' : 'Balas'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
