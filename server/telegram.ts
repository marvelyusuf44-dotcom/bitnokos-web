import type { DepositRecord, NokosOrder, PlatformSettings } from './types.ts';

const TELEGRAM_API_BASE = 'https://api.telegram.org';

export interface TelegramBotStatus {
  configured: boolean;
  envAdminChatConfigured: boolean;
  envChannelConfigured: boolean;
}

export function getTelegramBotStatus(): TelegramBotStatus {
  return {
    configured: Boolean((process.env.TELEGRAM_BOT_TOKEN ?? '').trim()),
    envAdminChatConfigured: Boolean((process.env.TELEGRAM_ADMIN_CHAT_ID ?? '').trim()),
    envChannelConfigured: Boolean((process.env.TELEGRAM_CHANNEL_ID ?? '').trim()),
  };
}

function getBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
}

function getPublicUrl(): string {
  const url = (process.env.APP_URL ?? 'https://bitnokos.biz.id').trim().replace(/\/+$/, '');
  return url || 'https://bitnokos.biz.id';
}

function resolveAdminChatId(settings?: Partial<PlatformSettings>): string {
  return (settings?.telegramAdminChatId ?? process.env.TELEGRAM_ADMIN_CHAT_ID ?? '').trim();
}

function resolveChannelId(settings?: Partial<PlatformSettings>): string {
  return (settings?.telegramChannelId ?? process.env.TELEGRAM_CHANNEL_ID ?? '').trim();
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatRupiah(amount: number): string {
  return `Rp ${Math.max(0, Math.round(Number(amount) || 0)).toLocaleString('id-ID')}`;
}

function formatWib(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date) + ' WIB'
  );
}

export function maskBuyerIdentity(name?: string | null, email?: string | null): string {
  const base = (name ?? '').trim() || (email ?? '').split('@')[0] || 'Pengguna';
  const clean = base.replace(/\s+/g, ' ').trim();
  if (clean.length <= 2) return `${clean[0] ?? '*'}***`;
  return `${clean.slice(0, 2)}${'*'.repeat(Math.min(4, Math.max(2, clean.length - 2)))}`;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

function buildDepositActionKeyboard(orderId: string): InlineKeyboardMarkup | undefined {
  const approveData = `dep_ok:${orderId}`;
  const rejectData = `dep_no:${orderId}`;
  if (Buffer.byteLength(approveData, 'utf8') > 64 || Buffer.byteLength(rejectData, 'utf8') > 64) {
    return undefined;
  }
  return {
    inline_keyboard: [
      [
        { text: '✅ Setujui Saldo', callback_data: approveData },
        { text: '❌ Tolak', callback_data: rejectData },
      ],
    ],
  };
}

export async function sendTelegramMessage(
  chatId: string,
  htmlText: string,
  replyMarkup?: InlineKeyboardMarkup,
): Promise<{ ok: boolean; error?: string }> {
  const token = getBotToken();
  const target = chatId.trim();
  if (!token) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN belum diisi di file .env server.' };
  }
  if (!target) {
    return { ok: false, error: 'Chat ID / Channel ID Telegram belum diisi.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: target,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.description || `Telegram API error (${res.status}).`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server Telegram.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function answerTelegramCallback(
  callbackQueryId: string,
  text: string,
  showAlert = false,
): Promise<void> {
  const token = getBotToken();
  if (!token) return;
  try {
    await fetch(`${TELEGRAM_API_BASE}/bot${token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text: text.slice(0, 190),
        show_alert: showAlert,
      }),
    });
  } catch {
    // non-fatal
  }
}

async function editTelegramMessageText(
  chatId: string | number,
  messageId: number,
  htmlText: string,
): Promise<void> {
  const token = getBotToken();
  if (!token) return;
  try {
    await fetch(`${TELEGRAM_API_BASE}/bot${token}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
  } catch {
    // non-fatal
  }
}

export function notifyAdminDepositCreated(
  settings: PlatformSettings,
  deposit: DepositRecord,
  buyer: { name?: string; email?: string },
): void {
  if (settings.telegramNotifyAdminDeposit === false) return;
  const chatId = resolveAdminChatId(settings);
  if (!getBotToken() || !chatId) return;

  const lines = [
    '🔔 <b>TAGIHAN DEPOSIT BARU</b>',
    '',
    `ID: <code>${escapeHtml(deposit.orderId)}</code>`,
    `Pelanggan: ${escapeHtml(buyer.name || '-')} (${escapeHtml(buyer.email || '-')})`,
    `Metode: ${escapeHtml(deposit.method || 'MANUAL')}`,
    `Saldo Masuk: <b>${escapeHtml(formatRupiah(deposit.amount))}</b>`,
    deposit.feeAmount > 0 ? `Biaya Admin: ${escapeHtml(formatRupiah(deposit.feeAmount))}` : '',
    `Total Transfer: <b>${escapeHtml(formatRupiah(deposit.payAmount))}</b>`,
    `Waktu: ${escapeHtml(formatWib(deposit.createdAt))}`,
    '',
    'Status: Menunggu pelanggan transfer.',
    'Jika mutasi sudah masuk, Anda bisa langsung klik tombol di bawah:',
  ].filter(Boolean);

  void sendTelegramMessage(chatId, lines.join('\n'), buildDepositActionKeyboard(deposit.orderId));
}

export function notifyAdminDepositConfirmed(
  settings: PlatformSettings,
  deposit: DepositRecord,
  buyer: { name?: string; email?: string },
): void {
  if (settings.telegramNotifyAdminDeposit === false) return;
  const chatId = resolveAdminChatId(settings);
  if (!getBotToken() || !chatId) return;

  const lines = [
    '🚨 <b>KONFIRMASI TRANSFER DEPOSIT</b>',
    '',
    `ID: <code>${escapeHtml(deposit.orderId)}</code>`,
    `Pelanggan: ${escapeHtml(buyer.name || '-')} (${escapeHtml(buyer.email || '-')})`,
    `Metode: ${escapeHtml(deposit.method || 'MANUAL')}`,
    `Total Ditransfer: <b>${escapeHtml(formatRupiah(deposit.payAmount))}</b>`,
    `Saldo yg Akan Masuk: ${escapeHtml(formatRupiah(deposit.amount))}`,
    deposit.senderNote ? `Catatan Pengirim: ${escapeHtml(deposit.senderNote)}` : '',
    `Waktu: ${escapeHtml(formatWib(deposit.customerConfirmedAt || deposit.updatedAt))}`,
    '',
    'Cek mutasi DANA Anda lalu klik tombol di bawah atau ACC lewat Panel Admin:',
    `${escapeHtml(getPublicUrl())}`,
  ].filter(Boolean);

  void sendTelegramMessage(chatId, lines.join('\n'), buildDepositActionKeyboard(deposit.orderId));
}

export function notifyChannelDepositCompleted(
  settings: PlatformSettings,
  deposit: DepositRecord,
  buyer: { name?: string; email?: string },
): void {
  if (settings.telegramNotifyChannelHistory === false) return;
  const channelId = resolveChannelId(settings);
  if (!getBotToken() || !channelId) return;

  const masked = maskBuyerIdentity(buyer.name, buyer.email);
  const shortId = deposit.orderId.slice(-8).toUpperCase();
  const lines = [
    '✅ <b>DEPOSIT SALDO BERHASIL</b>',
    '━━━━━━━━━━━━━━━━',
    `👤 Pengguna: <b>${escapeHtml(masked)}</b>`,
    `💰 Nominal: <b>${escapeHtml(formatRupiah(deposit.amount))}</b>`,
    `🧾 Ref: <code>#${escapeHtml(shortId)}</code>`,
    `🕒 Waktu: ${escapeHtml(formatWib(deposit.creditedAt || deposit.updatedAt))}`,
    '━━━━━━━━━━━━━━━━',
    `Order sekarang: ${escapeHtml(getPublicUrl())}`,
  ];

  void sendTelegramMessage(channelId, lines.join('\n'));
}

export function notifyChannelOrderCompleted(
  settings: PlatformSettings,
  order: NokosOrder,
  buyer: { name?: string; email?: string },
): void {
  if (settings.telegramNotifyChannelHistory === false) return;
  const channelId = resolveChannelId(settings);
  if (!getBotToken() || !channelId) return;

  const masked = maskBuyerIdentity(buyer.name, buyer.email);
  const shortId = order.id.slice(-8).toUpperCase();
  const lines = [
    '⚡ <b>ORDER NOKOS SELESAI</b>',
    '━━━━━━━━━━━━━━━━',
    `👤 Pembeli: <b>${escapeHtml(masked)}</b>`,
    `📱 Layanan: <b>${escapeHtml(order.serviceName)}</b>`,
    `🌍 Negara: ${escapeHtml(order.countryName)}`,
    `💳 Total: <b>${escapeHtml(formatRupiah(order.totalPrice))}</b>`,
    `🧾 Ref: <code>#${escapeHtml(shortId)}</code>`,
    `🕒 Waktu: ${escapeHtml(formatWib(order.updatedAt))}`,
    '━━━━━━━━━━━━━━━━',
    `Pesan nomor virtual: ${escapeHtml(getPublicUrl())}`,
  ];

  void sendTelegramMessage(channelId, lines.join('\n'));
}

export async function sendTelegramTest(
  settings: PlatformSettings,
  target: 'admin' | 'channel',
  overrideChatId?: string,
): Promise<{ ok: boolean; error?: string; targetId: string }> {
  const targetId = (
    overrideChatId ??
    (target === 'admin' ? resolveAdminChatId(settings) : resolveChannelId(settings))
  ).trim();

  const text =
    target === 'admin'
      ? [
          '✅ <b>TES NOTIFIKASI ADMIN BITNOKOS</b>',
          '',
          'Bot Telegram berhasil terhubung ke VPS Anda.',
          'Mulai sekarang setiap tagihan & konfirmasi transfer deposit akan masuk ke chat ini.',
          `Waktu: ${escapeHtml(formatWib())}`,
        ].join('\n')
      : [
          '✅ <b>TES CHANNEL RIWAYAT BITNOKOS</b>',
          '━━━━━━━━━━━━━━━━',
          'Channel ini siap menerima riwayat transaksi deposit & order sukses secara otomatis (privasi pelanggan tetap disamarkan).',
          `🕒 ${escapeHtml(formatWib())}`,
          `🌐 ${escapeHtml(getPublicUrl())}`,
        ].join('\n');

  const result = await sendTelegramMessage(targetId, text);
  return { ...result, targetId };
}

export interface TelegramActionResult {
  ok: boolean;
  message: string;
  alert?: boolean;
  statusLine?: string;
}

export interface TelegramCallbackHandlers {
  getSettings: () => PlatformSettings;
  onApproveDeposit: (orderId: string) => TelegramActionResult;
  onRejectDeposit: (orderId: string) => TelegramActionResult;
}

interface TelegramUpdate {
  update_id: number;
  callback_query?: {
    id: string;
    from?: { id?: number | string };
    data?: string;
    message?: {
      message_id: number;
      chat?: { id?: number | string };
      text?: string;
    };
  };
}

export function startTelegramCallbackPolling(handlers: TelegramCallbackHandlers): () => void {
  let stopped = false;
  let offset = 0;
  let activeAbort: AbortController | null = null;

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(resolve, ms);
      t.unref?.();
    });

  const loop = async () => {
    while (!stopped) {
      const token = getBotToken();
      if (!token) {
        await sleep(10_000);
        continue;
      }

      const controller = new AbortController();
      activeAbort = controller;
      const timer = setTimeout(() => controller.abort(), 35_000);
      timer.unref?.();

      try {
        const res = await fetch(
          `${TELEGRAM_API_BASE}/bot${token}/getUpdates?timeout=25&offset=${offset}&allowed_updates=${encodeURIComponent(JSON.stringify(['callback_query']))}`,
          { signal: controller.signal },
        );
        if (res.status === 409) {
          // Another instance or webhook is active — back off quietly
          await sleep(15_000);
          continue;
        }
        const payload = (await res.json().catch(() => null)) as { ok?: boolean; result?: TelegramUpdate[] } | null;
        if (!res.ok || !payload?.ok || !Array.isArray(payload.result)) {
          await sleep(5_000);
          continue;
        }

        for (const update of payload.result) {
          offset = Math.max(offset, update.update_id + 1);
          const cb = update.callback_query;
          if (!cb?.id || !cb.data) continue;

          const settings = handlers.getSettings();
          const expectedAdminId = resolveAdminChatId(settings);
          const fromId = String(cb.from?.id ?? '').trim();
          const chatId = String(cb.message?.chat?.id ?? '').trim();

          if (!expectedAdminId || fromId !== expectedAdminId || (chatId && chatId !== expectedAdminId)) {
            await answerTelegramCallback(cb.id, 'Akses ditolak: hanya Admin BitNokos yang dapat memproses deposit.', true);
            continue;
          }

          let actionResult: TelegramActionResult | null = null;
          if (cb.data.startsWith('dep_ok:')) {
            const orderId = cb.data.slice('dep_ok:'.length).trim();
            actionResult = handlers.onApproveDeposit(orderId);
          } else if (cb.data.startsWith('dep_no:')) {
            const orderId = cb.data.slice('dep_no:'.length).trim();
            actionResult = handlers.onRejectDeposit(orderId);
          }

          if (!actionResult) {
            await answerTelegramCallback(cb.id, 'Aksi tidak dikenali.', true);
            continue;
          }

          await answerTelegramCallback(cb.id, actionResult.message, Boolean(actionResult.alert));

          if (actionResult.statusLine && cb.message?.message_id && cb.message.chat?.id !== undefined) {
            const baseText = (cb.message.text ?? '').trim();
            const updatedHtml = `${escapeHtml(baseText)}\n\n${actionResult.statusLine}`;
            await editTelegramMessageText(cb.message.chat.id, cb.message.message_id, updatedHtml);
          }
        }
      } catch {
        if (!stopped) {
          await sleep(3_000);
        }
      } finally {
        clearTimeout(timer);
        if (activeAbort === controller) {
          activeAbort = null;
        }
      }
    }
  };

  void loop();

  return () => {
    stopped = true;
    activeAbort?.abort();
  };
}
