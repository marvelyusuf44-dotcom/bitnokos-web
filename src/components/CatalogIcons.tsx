import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Globe } from 'lucide-react';

interface BrandEntry {
  match: RegExp;
  category: string;
  bg: string;
  fg?: string;
  label?: string;
  /** Verified Simple Icons slug (cdn.simpleicons.org) */
  siSlug?: string;
  /** Pass 'brand' to keep official full color; otherwise renders crisp white silhouette on `bg` */
  siColor?: 'brand' | 'white';
  /** High-res official favicon fallback domain (google.com/s2/favicons?domain=...&sz=128) */
  domain?: string;
}

const BRAND_STYLES: BrandEntry[] = [
  // Messaging & Social
  { match: /whatsapp|\bwa\b/i, category: 'Pesan & chat', bg: '#25D366', siSlug: 'whatsapp', siColor: 'white', domain: 'whatsapp.com' },
  { match: /telegram|\btg\b/i, category: 'Pesan & chat', bg: '#229ED9', siSlug: 'telegram', siColor: 'white', domain: 'telegram.org' },
  { match: /messenger/i, category: 'Pesan & chat', bg: '#0084FF', siSlug: 'messenger', siColor: 'white', domain: 'messenger.com' },
  { match: /signal/i, category: 'Pesan & chat', bg: '#3A76F0', siSlug: 'signal', siColor: 'white', domain: 'signal.org' },
  { match: /viber/i, category: 'Pesan & chat', bg: '#7360F2', siSlug: 'viber', siColor: 'white', domain: 'viber.com' },
  { match: /\bline\b/i, category: 'Pesan & chat', bg: '#00C300', siSlug: 'line', siColor: 'white', domain: 'line.me' },
  { match: /wechat|weixin/i, category: 'Pesan & chat', bg: '#07C160', siSlug: 'wechat', siColor: 'white', domain: 'wechat.com' },
  { match: /kakao/i, category: 'Pesan & chat', bg: '#FEE500', fg: '#191919', siSlug: 'kakaotalk', siColor: 'brand', domain: 'kakaocorp.com' },
  { match: /\bzalo\b/i, category: 'Pesan & chat', bg: '#0068FF', siSlug: 'zalo', siColor: 'white', domain: 'zalo.me' },
  { match: /michat/i, category: 'Pesan & chat', bg: '#FFFFFF', domain: 'michat.sg', label: 'MC' },
  { match: /discord/i, category: 'Komunitas', bg: '#5865F2', siSlug: 'discord', siColor: 'white', domain: 'discord.com' },
  { match: /slack/i, category: 'Komunitas', bg: '#FFFFFF', domain: 'slack.com', label: 'SL' },
  { match: /zoom/i, category: 'Komunitas', bg: '#0B5CFF', siSlug: 'zoom', siColor: 'white', domain: 'zoom.us' },
  { match: /skype/i, category: 'Pesan & chat', bg: '#FFFFFF', domain: 'skype.com', label: 'SK' },

  // Big Tech, Email & AI
  { match: /gmail/i, category: 'Akun & email', bg: '#FFFFFF', siSlug: 'gmail', siColor: 'brand', domain: 'mail.google.com' },
  { match: /google/i, category: 'Akun & email', bg: '#FFFFFF', siSlug: 'google', siColor: 'brand', domain: 'google.com' },
  { match: /icloud/i, category: 'Akun & email', bg: '#3693F3', siSlug: 'icloud', siColor: 'white', domain: 'icloud.com' },
  { match: /\bapple\b/i, category: 'Akun & email', bg: '#111317', siSlug: 'apple', siColor: 'white', domain: 'apple.com' },
  { match: /outlook|hotmail/i, category: 'Akun & email', bg: '#FFFFFF', domain: 'outlook.com', label: 'OL' },
  { match: /microsoft|office/i, category: 'Akun & email', bg: '#FFFFFF', domain: 'microsoft.com', label: 'MS' },
  { match: /yahoo/i, category: 'Akun & email', bg: '#FFFFFF', domain: 'yahoo.com', label: 'Y!' },
  { match: /yandex/i, category: 'Akun & email', bg: '#FFFFFF', domain: 'yandex.com', label: 'YA' },
  { match: /mail\.ru/i, category: 'Akun & email', bg: '#FFFFFF', domain: 'mail.ru', label: 'MR' },
  { match: /openai|chatgpt/i, category: 'AI & produktivitas', bg: '#FFFFFF', domain: 'openai.com', label: 'AI' },
  { match: /claude|anthropic/i, category: 'AI & produktivitas', bg: '#D97757', siSlug: 'anthropic', siColor: 'white', domain: 'claude.ai' },
  { match: /perplexity/i, category: 'AI & produktivitas', bg: '#FFFFFF', domain: 'perplexity.ai', label: 'PX' },
  { match: /gemini/i, category: 'AI & produktivitas', bg: '#FFFFFF', domain: 'gemini.google.com', label: 'GM' },
  { match: /github/i, category: 'Developer', bg: '#111317', siSlug: 'github', siColor: 'white', domain: 'github.com' },
  { match: /gitlab/i, category: 'Developer', bg: '#FC6D26', siSlug: 'gitlab', siColor: 'white', domain: 'gitlab.com' },
  { match: /notion/i, category: 'AI & produktivitas', bg: '#FFFFFF', siSlug: 'notion', siColor: 'brand', domain: 'notion.so' },
  { match: /figma/i, category: 'Desain & kreatif', bg: '#111317', siSlug: 'figma', siColor: 'brand', domain: 'figma.com' },
  { match: /canva/i, category: 'Desain & kreatif', bg: '#FFFFFF', domain: 'canva.com', label: 'CV' },
  { match: /capcut/i, category: 'Desain & kreatif', bg: '#FFFFFF', domain: 'capcut.com', label: 'CC' },

  // Social Media & Video
  { match: /instagram|\big\b/i, category: 'Media sosial', bg: 'linear-gradient(135deg, #F58529 0%, #DD2A7B 52%, #8134AF 100%)', siSlug: 'instagram', siColor: 'white', domain: 'instagram.com' },
  { match: /threads/i, category: 'Media sosial', bg: '#111317', siSlug: 'threads', siColor: 'white', domain: 'threads.net' },
  { match: /facebook|\bfb\b|meta/i, category: 'Media sosial', bg: '#1877F2', siSlug: 'facebook', siColor: 'white', domain: 'facebook.com' },
  { match: /tiktok/i, category: 'Media sosial', bg: '#111317', siSlug: 'tiktok', siColor: 'white', domain: 'tiktok.com' },
  { match: /twitter|\bx\b/i, category: 'Media sosial', bg: '#111317', siSlug: 'x', siColor: 'white', domain: 'x.com' },
  { match: /youtube|\byt\b/i, category: 'Hiburan & video', bg: '#FF0000', siSlug: 'youtube', siColor: 'white', domain: 'youtube.com' },
  { match: /snapchat/i, category: 'Media sosial', bg: '#FFFC00', fg: '#111317', siSlug: 'snapchat', siColor: 'brand', domain: 'snapchat.com' },
  { match: /pinterest/i, category: 'Media sosial', bg: '#BD081C', siSlug: 'pinterest', siColor: 'white', domain: 'pinterest.com' },
  { match: /reddit/i, category: 'Media sosial', bg: '#FF4500', siSlug: 'reddit', siColor: 'white', domain: 'reddit.com' },
  { match: /linkedin/i, category: 'Profesional', bg: '#FFFFFF', domain: 'linkedin.com', label: 'in' },
  { match: /\bvk\b|vkontakte/i, category: 'Media sosial', bg: '#0077FF', siSlug: 'vk', siColor: 'white', domain: 'vk.com' },
  { match: /twitch/i, category: 'Hiburan & video', bg: '#9146FF', siSlug: 'twitch', siColor: 'white', domain: 'twitch.tv' },
  { match: /\bkick\b/i, category: 'Hiburan & video', bg: '#111317', siSlug: 'kick', siColor: 'brand', domain: 'kick.com' },
  { match: /bigo/i, category: 'Hiburan & video', bg: '#FFFFFF', domain: 'bigo.tv', label: 'BG' },
  { match: /netflix/i, category: 'Hiburan & video', bg: '#141414', siSlug: 'netflix', siColor: 'brand', domain: 'netflix.com' },
  { match: /spotify/i, category: 'Musik & audio', bg: '#1DB954', siSlug: 'spotify', siColor: 'white', domain: 'spotify.com' },
  { match: /soundcloud/i, category: 'Musik & audio', bg: '#FF5500', siSlug: 'soundcloud', siColor: 'white', domain: 'soundcloud.com' },
  { match: /disney/i, category: 'Hiburan & video', bg: '#FFFFFF', domain: 'disneyplus.com', label: 'D+' },
  { match: /prime\s*video/i, category: 'Hiburan & video', bg: '#FFFFFF', domain: 'primevideo.com', label: 'PV' },
  { match: /\bhbo\b/i, category: 'Hiburan & video', bg: '#FFFFFF', domain: 'max.com', label: 'HB' },

  // Indonesian E-commerce, Mobility, Travel & Banks
  { match: /shopeepay/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'shopeepay.co.id', label: 'SP' },
  { match: /shopee/i, category: 'Belanja online', bg: '#EE4D2D', siSlug: 'shopee', siColor: 'white', domain: 'shopee.co.id' },
  { match: /tokopedia/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'tokopedia.com', label: 'TP' },
  { match: /lazada/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'lazada.co.id', label: 'LZ' },
  { match: /bukalapak/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'bukalapak.com', label: 'BL' },
  { match: /blibli/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'blibli.com', label: 'BB' },
  { match: /gojek|gopay/i, category: 'Transportasi', bg: '#00AA13', siSlug: 'gojek', siColor: 'white', domain: 'gojek.com' },
  { match: /\bgrab\b/i, category: 'Transportasi', bg: '#00B14F', siSlug: 'grab', siColor: 'white', domain: 'grab.com' },
  { match: /indrive|indriver/i, category: 'Transportasi', bg: '#FFFFFF', domain: 'indrive.com', label: 'ID' },
  { match: /maxim/i, category: 'Transportasi', bg: '#FFFFFF', domain: 'taximaxim.com', label: 'MX' },
  { match: /\bdana\b/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'dana.id', label: 'DN' },
  { match: /\bovo\b/i, category: 'E-wallet & bank', bg: '#4C3494', fg: '#FFFFFF', label: 'OVO' },
  { match: /linkaja/i, category: 'E-wallet & bank', bg: '#E82529', fg: '#FFFFFF', label: 'LA' },
  { match: /seabank/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'www.seabank.co.id', label: 'SB' },
  { match: /bank\s*jago|\bjago\b/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'jago.com', label: 'JG' },
  { match: /\bbca\b/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'bca.co.id', label: 'BCA' },
  { match: /mandiri/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'bankmandiri.co.id', label: 'BM' },
  { match: /\bbri\b/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'bri.co.id', label: 'BRI' },
  { match: /\bbni\b/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'bni.co.id', label: 'BNI' },
  { match: /jenius/i, category: 'E-wallet & bank', bg: '#FFFFFF', domain: 'jenius.com', label: 'JN' },
  { match: /kredivo/i, category: 'Keuangan', bg: '#FFFFFF', domain: 'kredivo.com', label: 'KR' },
  { match: /akulaku/i, category: 'Keuangan', bg: '#FFFFFF', domain: 'akulaku.com', label: 'AK' },
  { match: /traveloka/i, category: 'Travel & tiket', bg: '#FFFFFF', domain: 'traveloka.com', label: 'TV' },
  { match: /tiket\.com|\btiket\b/i, category: 'Travel & tiket', bg: '#FFFFFF', domain: 'tiket.com', label: 'TK' },
  { match: /\bolx\b/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'olx.co.id', label: 'OLX' },
  { match: /telkomsel/i, category: 'Telekomunikasi', bg: '#FFFFFF', domain: 'my.telkomsel.com', label: 'TS' },

  // Global E-commerce & Mobility
  { match: /amazon/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'amazon.com', label: 'AZ' },
  { match: /\bebay\b/i, category: 'Belanja online', bg: '#FFFFFF', siSlug: 'ebay', siColor: 'brand', domain: 'ebay.com' },
  { match: /aliexpress/i, category: 'Belanja online', bg: '#FF4747', siSlug: 'aliexpress', siColor: 'white', domain: 'aliexpress.com' },
  { match: /alibaba/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'alibaba.com', label: 'AB' },
  { match: /temu/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'temu.com', label: 'TM' },
  { match: /shein/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'shein.com', label: 'SH' },
  { match: /mercadolibre|mercado/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'mercadolibre.com', label: 'ML' },
  { match: /flipkart/i, category: 'Belanja online', bg: '#FFFFFF', domain: 'flipkart.com', label: 'FK' },
  { match: /\buber\b/i, category: 'Transportasi', bg: '#111317', siSlug: 'uber', siColor: 'white', domain: 'uber.com' },
  { match: /\bbolt\b/i, category: 'Transportasi', bg: '#FFFFFF', domain: 'bolt.eu', label: 'BT' },
  { match: /\blyft\b/i, category: 'Transportasi', bg: '#FF00BF', siSlug: 'lyft', siColor: 'white', domain: 'lyft.com' },
  { match: /doordash/i, category: 'Makanan', bg: '#FF3008', siSlug: 'doordash', siColor: 'white', domain: 'doordash.com' },
  { match: /zomato/i, category: 'Makanan', bg: '#FFFFFF', domain: 'zomato.com', label: 'ZM' },
  { match: /swiggy/i, category: 'Makanan', bg: '#FFFFFF', domain: 'swiggy.com', label: 'SW' },
  { match: /airbnb/i, category: 'Travel & tiket', bg: '#FF5A5F', siSlug: 'airbnb', siColor: 'white', domain: 'airbnb.com' },
  { match: /booking/i, category: 'Travel & tiket', bg: '#003580', siSlug: 'bookingdotcom', siColor: 'white', domain: 'booking.com' },
  { match: /agoda/i, category: 'Travel & tiket', bg: '#FFFFFF', domain: 'agoda.com', label: 'AG' },
  { match: /klook/i, category: 'Travel & tiket', bg: '#FF5B00', siSlug: 'klook', siColor: 'white', domain: 'klook.com' },
  { match: /trip\.com/i, category: 'Travel & tiket', bg: '#FFFFFF', domain: 'trip.com', label: 'TR' },
  { match: /nike/i, category: 'Belanja online', bg: '#111317', siSlug: 'nike', siColor: 'white', domain: 'nike.com' },
  { match: /adidas/i, category: 'Belanja online', bg: '#111317', siSlug: 'adidas', siColor: 'white', domain: 'adidas.com' },

  // Fintech & Crypto
  { match: /paypal/i, category: 'Keuangan', bg: '#003087', siSlug: 'paypal', siColor: 'white', domain: 'paypal.com' },
  { match: /\bwise\b/i, category: 'Keuangan', bg: '#FFFFFF', domain: 'wise.com', label: 'WS' },
  { match: /revolut/i, category: 'Keuangan', bg: '#FFFFFF', domain: 'revolut.com', label: 'RV' },
  { match: /payoneer/i, category: 'Keuangan', bg: '#FFFFFF', domain: 'payoneer.com', label: 'PO' },
  { match: /stripe/i, category: 'Keuangan', bg: '#FFFFFF', domain: 'stripe.com', label: 'ST' },
  { match: /binance/i, category: 'Kripto', bg: '#181A20', siSlug: 'binance', siColor: 'brand', domain: 'binance.com' },
  { match: /\bokx\b/i, category: 'Kripto', bg: '#111317', siSlug: 'okx', siColor: 'white', domain: 'okx.com' },
  { match: /bybit/i, category: 'Kripto', bg: '#FFFFFF', domain: 'bybit.com', label: 'BY' },
  { match: /coinbase/i, category: 'Kripto', bg: '#0052FF', siSlug: 'coinbase', siColor: 'white', domain: 'coinbase.com' },
  { match: /kucoin/i, category: 'Kripto', bg: '#23AF91', siSlug: 'kucoin', siColor: 'white', domain: 'kucoin.com' },
  { match: /kraken/i, category: 'Kripto', bg: '#FFFFFF', domain: 'kraken.com', label: 'KK' },
  { match: /crypto\.com/i, category: 'Kripto', bg: '#FFFFFF', domain: 'crypto.com', label: 'CR' },
  { match: /metamask/i, category: 'Kripto', bg: '#FFFFFF', domain: 'metamask.io', label: 'MM' },
  { match: /trust\s*wallet/i, category: 'Kripto', bg: '#FFFFFF', domain: 'trustwallet.com', label: 'TW' },
  { match: /indodax/i, category: 'Kripto', bg: '#FFFFFF', domain: 'indodax.com', label: 'IX' },
  { match: /pintu/i, category: 'Kripto', bg: '#FFFFFF', domain: 'pintu.co.id', label: 'PT' },
  { match: /tokocrypto/i, category: 'Kripto', bg: '#FFFFFF', domain: 'tokocrypto.com', label: 'TC' },

  // Gaming
  { match: /steam/i, category: 'Game', bg: '#171A21', siSlug: 'steam', siColor: 'white', domain: 'steampowered.com' },
  { match: /roblox/i, category: 'Game', bg: '#111317', siSlug: 'roblox', siColor: 'white', domain: 'roblox.com' },
  { match: /epic\s*games/i, category: 'Game', bg: '#111317', siSlug: 'epicgames', siColor: 'white', domain: 'epicgames.com' },
  { match: /playstation|psn/i, category: 'Game', bg: '#003791', siSlug: 'playstation', siColor: 'white', domain: 'playstation.com' },
  { match: /xbox/i, category: 'Game', bg: '#FFFFFF', domain: 'xbox.com', label: 'XB' },
  { match: /nintendo/i, category: 'Game', bg: '#FFFFFF', domain: 'nintendo.com', label: 'NT' },
  { match: /riot|valorant/i, category: 'Game', bg: '#D13639', siSlug: 'riotgames', siColor: 'white', domain: 'riotgames.com' },
  { match: /supercell|clash/i, category: 'Game', bg: '#111317', siSlug: 'supercell', siColor: 'white', domain: 'supercell.com' },
  { match: /garena|free\s*fire/i, category: 'Game', bg: '#FFFFFF', domain: 'garena.com', label: 'GR' },
  { match: /battle\.net|blizzard/i, category: 'Game', bg: '#FFFFFF', domain: 'battle.net', label: 'BN' },
  { match: /ea\s*sports|electronic\s*arts/i, category: 'Game', bg: '#FFFFFF', domain: 'ea.com', label: 'EA' },
  { match: /ubisoft/i, category: 'Game', bg: '#FFFFFF', domain: 'ubisoft.com', label: 'UB' },

  // Dating & Freelance
  { match: /tinder/i, category: 'Kencan & sosial', bg: 'linear-gradient(135deg, #FD267A 0%, #FF6036 100%)', siSlug: 'tinder', siColor: 'white', domain: 'tinder.com' },
  { match: /badoo/i, category: 'Kencan & sosial', bg: '#783BF9', siSlug: 'badoo', siColor: 'white', domain: 'badoo.com' },
  { match: /bumble/i, category: 'Kencan & sosial', bg: '#FFFFFF', domain: 'bumble.com', label: 'BM' },
  { match: /hinge/i, category: 'Kencan & sosial', bg: '#FFFFFF', domain: 'hinge.co', label: 'HG' },
  { match: /grindr/i, category: 'Kencan & sosial', bg: '#FFFFFF', domain: 'grindr.com', label: 'GD' },
  { match: /tantan/i, category: 'Kencan & sosial', bg: '#FFFFFF', domain: 'tantanapp.com', label: 'TT' },
  { match: /fiverr/i, category: 'Freelance', bg: '#1DBF73', siSlug: 'fiverr', siColor: 'white', domain: 'fiverr.com' },
  { match: /upwork/i, category: 'Freelance', bg: '#14A800', siSlug: 'upwork', siColor: 'white', domain: 'upwork.com' },
  { match: /freelancer/i, category: 'Freelance', bg: '#29B2FE', siSlug: 'freelancer', siColor: 'white', domain: 'freelancer.com' },
];

export const POPULAR_SERVICE_HINTS = [
  'WhatsApp',
  'Telegram',
  'Google',
  'Shopee',
  'TikTok',
  'Instagram',
  'Gojek',
  'DANA',
];

export const POPULAR_COUNTRY_HINTS: { label: string; iso: string; match: RegExp }[] = [
  { label: 'Indonesia', iso: 'id', match: /indonesia/i },
  { label: 'Malaysia', iso: 'my', match: /malaysia/i },
  { label: 'Filipina', iso: 'ph', match: /philippines|filipina/i },
  { label: 'USA', iso: 'us', match: /united states|\busa\b|amerika/i },
  { label: 'Inggris', iso: 'gb', match: /united kingdom|england|\buk\b|inggris/i },
  { label: 'Brasil', iso: 'br', match: /brazil|brasil/i },
  { label: 'India', iso: 'in', match: /\bindia\b/i },
  { label: 'Vietnam', iso: 'vn', match: /vietnam/i },
];

export function getServiceCategory(name: string): string {
  const matched = BRAND_STYLES.find((b) => b.match.test(name));
  return matched?.category ?? 'Layanan digital';
}

const FALLBACK_PALETTE = [
  { bg: '#FFF3E6', fg: '#B85E00' },
  { bg: '#EEF2FF', fg: '#3730A3' },
  { bg: '#ECFDF5', fg: '#047857' },
  { bg: '#F5F3FF', fg: '#6D28D9' },
  { bg: '#F1F5F9', fg: '#1E293B' },
  { bg: '#FEF3C7', fg: '#92400E' },
  { bg: '#ECFEFF', fg: '#0E7490' },
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function makeInitials(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return '??';
}

function buildIconSources(entry: BrandEntry | undefined): string[] {
  if (!entry) return [];
  const sources: string[] = [];
  if (entry.siSlug) {
    sources.push(
      entry.siColor === 'brand'
        ? `https://cdn.simpleicons.org/${entry.siSlug}`
        : `https://cdn.simpleicons.org/${entry.siSlug}/FFFFFF`,
    );
  }
  if (entry.domain) {
    sources.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(entry.domain)}&sz=128`);
  }
  return sources;
}

export function ServiceIcon({
  name,
  size = 'md',
}: {
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const matched = BRAND_STYLES.find((b) => b.match.test(name));
  const sources = buildIconSources(matched);
  const [srcIndex, setSrcIndex] = useState(0);

  useEffect(() => {
    setSrcIndex(0);
  }, [name]);

  const dims =
    size === 'xs'
      ? 'h-5 w-5 rounded-[5px] text-[9px]'
      : size === 'sm'
        ? 'h-7 w-7 rounded-md text-[10px]'
        : size === 'lg'
          ? 'h-11 w-11 rounded-xl text-sm'
          : 'h-10 w-10 rounded-lg text-xs';

  const currentUrl = sources[srcIndex];
  const isFavicon = Boolean(currentUrl && currentUrl.includes('google.com/s2/favicons'));
  const imgSizeClass = isFavicon
    ? 'h-[74%] w-[74%] rounded-[3px] object-contain'
    : 'h-[58%] w-[58%] object-contain';

  if (matched) {
    const isLightBg = matched.bg === '#FFFFFF' || matched.bg === '#FEE500' || matched.bg === '#FFFC00';
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden font-bold tracking-tight ${
          isLightBg ? 'border border-[#E4E7EC] dark:border-[#1F2633]' : 'ring-1 ring-inset ring-black/10'
        } ${dims}`}
        style={{ background: isFavicon ? '#FFFFFF' : matched.bg, color: matched.fg ?? '#FFFFFF' }}
        aria-hidden="true"
      >
        {currentUrl ? (
          <img
            key={currentUrl}
            src={currentUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setSrcIndex((idx) => idx + 1)}
            className={imgSizeClass}
          />
        ) : (
          <span>{matched.label ?? makeInitials(name)}</span>
        )}
      </span>
    );
  }

  const palette = FALLBACK_PALETTE[hashString(name.toLowerCase()) % FALLBACK_PALETTE.length];
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border border-black/5 font-mono font-bold uppercase ${dims}`}
      style={{ backgroundColor: palette.bg, color: palette.fg }}
      aria-hidden="true"
    >
      {makeInitials(name)}
    </span>
  );
}

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  indonesia: 'id',
  malaysia: 'my',
  singapore: 'sg',
  singapura: 'sg',
  thailand: 'th',
  vietnam: 'vn',
  'viet nam': 'vn',
  philippines: 'ph',
  filipina: 'ph',
  india: 'in',
  china: 'cn',
  tiongkok: 'cn',
  japan: 'jp',
  jepang: 'jp',
  'south korea': 'kr',
  'korea selatan': 'kr',
  'republic of korea': 'kr',
  korea: 'kr',
  'hong kong': 'hk',
  hongkong: 'hk',
  taiwan: 'tw',
  macao: 'mo',
  macau: 'mo',
  'united states': 'us',
  'united states of america': 'us',
  usa: 'us',
  amerika: 'us',
  'amerika serikat': 'us',
  'united kingdom': 'gb',
  'great britain': 'gb',
  england: 'gb',
  uk: 'gb',
  inggris: 'gb',
  'russian federation': 'ru',
  russia: 'ru',
  rusia: 'ru',
  germany: 'de',
  jerman: 'de',
  france: 'fr',
  prancis: 'fr',
  perancis: 'fr',
  netherlands: 'nl',
  belanda: 'nl',
  holland: 'nl',
  italy: 'it',
  italia: 'it',
  spain: 'es',
  spanyol: 'es',
  portugal: 'pt',
  poland: 'pl',
  polandia: 'pl',
  ukraine: 'ua',
  ukraina: 'ua',
  canada: 'ca',
  kanada: 'ca',
  australia: 'au',
  'new zealand': 'nz',
  'selandia baru': 'nz',
  brazil: 'br',
  brasil: 'br',
  argentina: 'ar',
  mexico: 'mx',
  meksiko: 'mx',
  colombia: 'co',
  kolombia: 'co',
  chile: 'cl',
  cili: 'cl',
  peru: 'pe',
  ecuador: 'ec',
  venezuela: 've',
  bolivia: 'bo',
  paraguay: 'py',
  uruguay: 'uy',
  turkey: 'tr',
  türkiye: 'tr',
  turkiye: 'tr',
  turki: 'tr',
  egypt: 'eg',
  mesir: 'eg',
  'saudi arabia': 'sa',
  'arab saudi': 'sa',
  'united arab emirates': 'ae',
  uae: 'ae',
  qatar: 'qa',
  kuwait: 'kw',
  bahrain: 'bh',
  oman: 'om',
  jordan: 'jo',
  yordania: 'jo',
  iraq: 'iq',
  irak: 'iq',
  iran: 'ir',
  israel: 'il',
  lebanon: 'lb',
  palestine: 'ps',
  palestina: 'ps',
  syria: 'sy',
  suriah: 'sy',
  yemen: 'ye',
  yaman: 'ye',
  'south africa': 'za',
  'afrika selatan': 'za',
  nigeria: 'ng',
  kenya: 'ke',
  morocco: 'ma',
  maroko: 'ma',
  algeria: 'dz',
  aljazair: 'dz',
  tunisia: 'tn',
  ghana: 'gh',
  ethiopia: 'et',
  tanzania: 'tz',
  uganda: 'ug',
  senegal: 'sn',
  cameroon: 'cm',
  kamerun: 'cm',
  'ivory coast': 'ci',
  "cote d'ivoire": 'ci',
  'côte d’ivoire': 'ci',
  zimbabwe: 'zw',
  zambia: 'zm',
  angola: 'ao',
  mozambique: 'mz',
  madagascar: 'mg',
  sudan: 'sd',
  libya: 'ly',
  pakistan: 'pk',
  bangladesh: 'bd',
  afghanistan: 'af',
  cambodia: 'kh',
  kamboja: 'kh',
  myanmar: 'mm',
  burma: 'mm',
  laos: 'la',
  lao: 'la',
  nepal: 'np',
  'sri lanka': 'lk',
  srilanka: 'lk',
  brunei: 'bn',
  'timor-leste': 'tl',
  'timor leste': 'tl',
  mongolia: 'mn',
  bhutan: 'bt',
  maldives: 'mv',
  maladewa: 'mv',
  sweden: 'se',
  swedia: 'se',
  norway: 'no',
  norwegia: 'no',
  denmark: 'dk',
  finland: 'fi',
  finlandia: 'fi',
  switzerland: 'ch',
  swiss: 'ch',
  austria: 'at',
  belgium: 'be',
  belgia: 'be',
  romania: 'ro',
  rumania: 'ro',
  hungary: 'hu',
  hungaria: 'hu',
  'czech republic': 'cz',
  czechia: 'cz',
  czech: 'cz',
  ceko: 'cz',
  slovakia: 'sk',
  slovenia: 'si',
  croatia: 'hr',
  kroasia: 'hr',
  serbia: 'rs',
  bulgaria: 'bg',
  greece: 'gr',
  yunani: 'gr',
  ireland: 'ie',
  irlandia: 'ie',
  lithuania: 'lt',
  latvia: 'lv',
  estonia: 'ee',
  belarus: 'by',
  moldova: 'md',
  georgia: 'ge',
  armenia: 'am',
  azerbaijan: 'az',
  albania: 'al',
  bosnia: 'ba',
  'north macedonia': 'mk',
  macedonia: 'mk',
  montenegro: 'me',
  cyprus: 'cy',
  siprus: 'cy',
  malta: 'mt',
  luxembourg: 'lu',
  iceland: 'is',
  islandia: 'is',
  kazakhstan: 'kz',
  uzbekistan: 'uz',
  kyrgyzstan: 'kg',
  tajikistan: 'tj',
  turkmenistan: 'tm',
  cuba: 'cu',
  kuba: 'cu',
  jamaica: 'jm',
  haiti: 'ht',
  'dominican republic': 'do',
  dominican: 'do',
  'puerto rico': 'pr',
  panama: 'pa',
  'costa rica': 'cr',
  guatemala: 'gt',
  honduras: 'hn',
  'el salvador': 'sv',
  nicaragua: 'ni',
  fiji: 'fj',
  'papua new guinea': 'pg',
};

const SORTED_COUNTRY_ENTRIES = Object.entries(COUNTRY_NAME_TO_ISO).sort(
  (a, b) => b[0].length - a[0].length,
);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function resolveCountryIso(isoCode: string | undefined, name: string): string | null {
  const normalizedName = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const isActuallyIndonesia = /\bindonesia\b|\bindo\b/.test(normalizedName);

  // 1) Exact country name match (highest confidence)
  if (normalizedName && COUNTRY_NAME_TO_ISO[normalizedName]) {
    return COUNTRY_NAME_TO_ISO[normalizedName];
  }

  // 2) Whole-word / boundary match, longest key first (avoids false substring hits)
  if (normalizedName) {
    for (const [key, val] of SORTED_COUNTRY_ENTRIES) {
      if (key.length < 3) continue;
      const rx = new RegExp(`(?:^|[^a-z])${escapeRegex(key)}(?:$|[^a-z])`, 'i');
      if (rx.test(normalizedName)) return val;
    }
  }

  // 3) Fallback to explicit 2-letter ISO code, ignoring erroneous 'id' on non-Indonesia names
  const cleaned = (isoCode ?? '').trim().toLowerCase();
  if (/^[a-z]{2}$/.test(cleaned)) {
    if (cleaned === 'id' && normalizedName && !isActuallyIndonesia) {
      return null;
    }
    return cleaned;
  }

  return null;
}

export function CountryFlag({
  isoCode,
  name,
  size = 'md',
}: {
  isoCode?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md';
}) {
  const [failed, setFailed] = useState(false);
  const iso = resolveCountryIso(isoCode, name);

  useEffect(() => {
    setFailed(false);
  }, [iso]);

  const dims =
    size === 'xs'
      ? 'h-3.5 w-5 rounded-[2px]'
      : size === 'sm'
        ? 'h-4 w-6 rounded-[3px]'
        : 'h-6 w-9 rounded-[4px]';

  if (iso && !failed) {
    return (
      <img
        key={iso}
        src={`https://flagcdn.com/w80/${iso}.png`}
        alt={`Bendera ${name}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`shrink-0 border border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] object-cover ${dims}`}
      />
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border border-[#E5E7EB] dark:border-[#1F2633] bg-[#F6F7F9] dark:bg-[#131823] text-[#595959] dark:text-[#9CA6B8] ${dims}`}
      aria-hidden="true"
    >
      {iso ? (
        <span className="font-mono text-[9px] font-bold uppercase">{iso}</span>
      ) : (
        <Globe className={size === 'sm' || size === 'xs' ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      )}
    </span>
  );
}

export function PaginationBar({
  page,
  totalItems,
  pageSize = 10,
  onPageChange,
  lang = 'id',
}: {
  page: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
  lang?: 'id' | 'en';
}) {
  const isEn = lang === 'en';
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const safePage = Math.min(Math.max(1, page), totalPages);
  const startItem = (safePage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safePage * pageSize);

  return (
    <div className="mt-4 flex flex-col gap-2.5 border-t border-[#E5E7EB] dark:border-[#1F2633] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-[#595959] dark:text-[#9CA6B8] tabular-nums">
        {isEn ? 'Showing' : 'Menampilkan'} <span className="font-semibold text-[#171717] dark:text-[#F4F6FA]">{startItem}–{endItem}</span>{' '}
        {isEn ? 'of' : 'dari'} <span className="font-semibold text-[#171717] dark:text-[#F4F6FA]">{totalItems}</span>
      </p>

      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="btn-press inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] px-3 py-1.5 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          {isEn ? 'Previous' : 'Sebelumnya'}
        </button>

        <span className="min-w-[64px] text-center font-mono text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] tabular-nums">
          {safePage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="btn-press inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E5E7EB] dark:border-[#1F2633] bg-[#FFFFFF] dark:bg-[#0F1218] px-3 py-1.5 text-xs font-semibold text-[#171717] dark:text-[#F4F6FA] hover:bg-[#F6F7F9] dark:hover:bg-[#1A2130] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
        >
          {isEn ? 'Next' : 'Selanjutnya'}
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
