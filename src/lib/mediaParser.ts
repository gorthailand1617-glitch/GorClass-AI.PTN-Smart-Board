export type ParsedMediaResult =
  | {
      ok: true;
      mediaType: 'youtube' | 'embed' | 'image';
      embedUrl: string;
      videoId?: string;
      title: string;
    }
  | {
      ok: false;
      error: string;
    };

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const GOOGLE_SLIDES_RE = /\/presentation\/d\/([A-Za-z0-9_-]+)/;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i;
const IMAGE_FORMAT_QUERY_RE = /[?&](?:format|fm|f)=(?:png|jpe?g|webp|gif|avif)(?:&|$)/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

export function isValidYouTubeId(id: string | undefined): id is string {
  return typeof id === 'string' && YOUTUBE_ID_RE.test(id);
}

export function isSafeImageDataUrl(url: string): boolean {
  return typeof url === 'string' && SAFE_DATA_IMAGE_RE.test(url.trim());
}

export function isSafeDroppedImageUrl(url: string): boolean {
  const normalized = url.trim().startsWith('//') ? `https:${url.trim()}` : url.trim();
  if (!normalized || normalized.length > 2048 || /^http:/i.test(normalized)) return false;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    if (isPrivateOrLocalHost(parsed.hostname)) return false;
    if (
      typeof window !== 'undefined' &&
      window.location?.origin &&
      window.location.origin !== 'null' &&
      parsed.origin === window.location.origin
    ) {
      return false;
    }
    const pathAndQuery = `${parsed.pathname}${parsed.search}`;
    if (IMAGE_EXT_RE.test(pathAndQuery) || IMAGE_FORMAT_QUERY_RE.test(parsed.search)) {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'upload.wikimedia.org' ||
      host === 'images.unsplash.com' ||
      host.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

export function isSafeMediaImageSrc(url: string): boolean {
  if (isSafeImageDataUrl(url)) return true;
  const parsed = parseMediaUrl(url);
  if (parsed.ok && parsed.mediaType === 'image') return true;
  return isSafeDroppedImageUrl(url);
}

const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;

export function isSafeExternalResourceUrl(url: string): boolean {
  if (typeof url !== 'string' || CONTROL_CHAR_RE.test(url)) return false;
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.protocol === 'https:' &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password &&
      !isPrivateOrLocalHost(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function extractYouTubeId(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    return seg && YOUTUBE_ID_RE.test(seg) ? seg : null;
  }

  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'www.youtube-nocookie.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const v = parsed.searchParams.get('v');
    if (v && YOUTUBE_ID_RE.test(v)) return v;

    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
      return YOUTUBE_ID_RE.test(parts[1]) ? parts[1] : null;
    }
  }
  return null;
}

/**
 * Strict HTTPS allowlist parser for YouTube, Google Slides, Canva, PowerPoint Online, and direct images.
 * Rejects `javascript:`, `data:`, `http:`, and arbitrary untrusted hosts.
 */
export function parseMediaUrl(rawUrl: string): ParsedMediaResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'กรุณาวางลิงก์สื่อหรือสไลด์ก่อน' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'รูปแบบลิงก์ไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://)' };
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { ok: false, error: 'รองรับเฉพาะลิงก์ https:// ที่ไม่มีข้อมูลผู้ใช้ฝังอยู่เท่านั้น' };
  }

  const host = parsed.hostname.toLowerCase();

  // 1. YouTube
  const ytId = extractYouTubeId(parsed);
  if (ytId) {
    return {
      ok: true,
      mediaType: 'youtube',
      videoId: ytId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?enablejsapi=1&rel=0`,
      title: 'วิดีโอ YouTube',
    };
  }

  // 2. Google Slides
  if (host === 'docs.google.com') {
    const match = parsed.pathname.match(GOOGLE_SLIDES_RE);
    if (match?.[1]) {
      return {
        ok: true,
        mediaType: 'embed',
        embedUrl: `https://docs.google.com/presentation/d/${match[1]}/embed?start=false&loop=false&delayms=3000`,
        title: 'Google Slides',
      };
    }
    return {
      ok: false,
      error: 'ลิงก์ Google Slides ต้องมี /presentation/d/...',
    };
  }

  // 3. Canva
  if (host === 'www.canva.com' || host === 'canva.com') {
    if (!parsed.pathname.startsWith('/design/')) {
      return { ok: false, error: 'ลิงก์ Canva ต้องเป็นหน้าดีไซน์ (/design/...)' };
    }
    const clean = new URL(parsed.toString());
    clean.searchParams.set('embed', '');
    // Preserve Canva's `?embed` cleanly without trailing `=`
    const embedUrl = clean.toString().replace(/\?embed=$/, '?embed').replace(/&embed=$/, '&embed');
    return {
      ok: true,
      mediaType: 'embed',
      embedUrl,
      title: 'งานนำเสนอ Canva',
    };
  }

  // 4. PowerPoint Online / OneDrive / Office / SharePoint / PhET / GeoGebra Embed
  const isTenantSharePoint = /^[a-z0-9-]+\.sharepoint\.com$/i.test(host);
  if (
    host === 'onedrive.live.com' ||
    host === 'view.officeapps.live.com' ||
    isTenantSharePoint ||
    host === 'phet.colorado.edu' ||
    host === 'www.geogebra.org' ||
    host === 'geogebra.org'
  ) {
    if (
      host === 'view.officeapps.live.com' &&
      !parsed.pathname.startsWith('/op/embed.aspx') &&
      !parsed.pathname.startsWith('/op/view.aspx')
    ) {
      return { ok: false, error: 'ลิงก์ Office Embed ไม่ถูกต้อง' };
    }
    if (
      host === 'onedrive.live.com' &&
      !parsed.pathname.startsWith('/embed') &&
      !parsed.pathname.startsWith('/view') &&
      !parsed.pathname.startsWith('/redir')
    ) {
      return { ok: false, error: 'ลิงก์ OneDrive ต้องเป็นลิงก์ Embed (/embed หรือ /view)' };
    }
    if (
      isTenantSharePoint &&
      !parsed.pathname.includes('/_layouts/15/') &&
      !parsed.pathname.includes('/:p:/') &&
      !parsed.pathname.startsWith('/sites/') &&
      !parsed.pathname.startsWith('/personal/')
    ) {
      return { ok: false, error: 'ลิงก์ SharePoint ต้องเป็นหน้าฝังสื่อการสอน' };
    }
    if (
      host === 'phet.colorado.edu' &&
      !parsed.pathname.startsWith('/sims/') &&
      !parsed.pathname.startsWith('/en/simulations/') &&
      !parsed.pathname.startsWith('/th/simulations/')
    ) {
      return { ok: false, error: 'ลิงก์ PhET ต้องเป็นหน้าสื่อจำลอง (/sims/... หรือ /simulations/...)' };
    }
    if (
      (host === 'www.geogebra.org' || host === 'geogebra.org') &&
      !parsed.pathname.startsWith('/m/') &&
      !parsed.pathname.startsWith('/material/iframe/') &&
      !parsed.pathname.startsWith('/classic') &&
      !parsed.pathname.startsWith('/graphing') &&
      !parsed.pathname.startsWith('/geometry') &&
      !parsed.pathname.startsWith('/3d') &&
      !parsed.pathname.startsWith('/calculator')
    ) {
      return { ok: false, error: 'ลิงก์ GeoGebra ต้องเป็นสื่อ Interactive (/m/... หรือ /classic)' };
    }
    return {
      ok: true,
      mediaType: 'embed',
      embedUrl: parsed.toString(),
      title:
        host === 'phet.colorado.edu'
          ? 'สื่อจำลอง PhET'
          : host.includes('geogebra.org')
            ? 'GeoGebra Interactive'
            : 'PowerPoint Online',
    };
  }

  // 5. Direct HTTPS image
  if (IMAGE_EXT_RE.test(parsed.pathname)) {
    if (isPrivateOrLocalHost(parsed.hostname)) {
      return {
        ok: false,
        error: 'ไม่อนุญาตให้ดึงรูปภาพจากเครือข่ายภายใน (Localhost / Private IP)',
      };
    }
    if (
      typeof window !== 'undefined' &&
      window.location?.origin &&
      window.location.origin !== 'null' &&
      parsed.origin === window.location.origin
    ) {
      return {
        ok: false,
        error: 'ไม่สามารถแทรกรูปภาพจากต้นทางของระบบเองได้',
      };
    }
    return {
      ok: true,
      mediaType: 'image',
      embedUrl: parsed.toString(),
      title: 'ภาพประกอบบทเรียน',
    };
  }

  return {
    ok: false,
    error:
      'รองรับเฉพาะลิงก์ YouTube, Google Slides, Canva, PowerPoint Online (OneDrive/SharePoint) หรือไฟล์ภาพ https://',
  };
}

export const DEFAULT_BROWSER_URL =
  'https://th.wikipedia.org/wiki/%E0%B8%AB%E0%B8%99%E0%B9%89%E0%B8%B2%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81';

export const BROWSER_QUICK_BOOKMARKS: ReadonlyArray<{
  label: string;
  url: string;
  hint: string;
}> = [
  {
    label: 'Wikipedia ไทย',
    url: DEFAULT_BROWSER_URL,
    hint: 'สารานุกรมเสรีภาษาไทย',
  },
  {
    label: 'PhET วิทย์/คณิต',
    url: 'https://phet.colorado.edu/th/simulations/filter?type=html',
    hint: 'สื่อจำลองวิทย์-คณิตโต้ตอบได้',
  },
  {
    label: 'GeoGebra',
    url: 'https://www.geogebra.org/calculator',
    hint: 'เครื่องคิดเลขกราฟและเรขาคณิต',
  },
  {
    label: 'Desmos กราฟ',
    url: 'https://www.desmos.com/calculator',
    hint: 'วาดกราฟสมการคณิตศาสตร์',
  },
  {
    label: 'พจนานุกรม',
    url: 'https://th.wiktionary.org/wiki/%E0%B8%AB%E0%B8%99%E0%B9%89%E0%B8%B2%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81',
    hint: 'วิกิพจนานุกรมภาษาไทย',
  },
  {
    label: 'แผนที่โลก',
    url: 'https://www.openstreetmap.org/export/embed.html?bbox=97.3,5.6,105.7,20.5&layer=mapnik',
    hint: 'แผนที่ภูมิศาสตร์ประเทศไทย',
  },
];

const UNSAFE_SCHEME_RE = /^(javascript|data|vbscript|file|blob|about):/i;
export const MAX_BROWSER_URL_LENGTH = 2048;

function parseIpv4Part(part: string): number | null {
  if (!part) return null;
  if (/^0x[0-9a-f]+$/i.test(part)) {
    const n = parseInt(part.slice(2), 16);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  if (/^0[0-7]+$/.test(part)) {
    const n = parseInt(part.slice(1), 8);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  if (/^(?:0|[1-9]\d*)$/.test(part)) {
    const n = Number(part);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  return null;
}

function parseIpv4ToUint32(host: string): number | null {
  const parts = host.split('.');
  if (parts.length === 0 || parts.length > 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    const n = parseIpv4Part(part);
    if (n === null) return null;
    nums.push(n);
  }
  const last = nums[nums.length - 1];
  const limit = 256 ** (5 - nums.length) - 1;
  if (last > limit) return null;
  for (let i = 0; i < nums.length - 1; i++) {
    if (nums[i] > 255) return null;
  }
  let value = last;
  for (let i = 0; i < nums.length - 1; i++) {
    value += nums[i] * 256 ** (3 - i);
  }
  return value >>> 0;
}

function isPrivateIpv4Uint32(ip: number): boolean {
  const b0 = (ip >>> 24) & 0xff;
  const b1 = (ip >>> 16) & 0xff;
  const b2 = (ip >>> 8) & 0xff;
  if (b0 === 0) return true; // 0.0.0.0/8
  if (b0 === 10) return true; // 10.0.0.0/8
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true; // 100.64.0.0/10
  if (b0 === 127) return true; // 127.0.0.0/8
  if (b0 === 169 && b1 === 254) return true; // 169.254.0.0/16
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true; // 172.16.0.0/12
  if (b0 === 192 && b1 === 0 && b2 === 0) return true; // 192.0.0.0/24
  if (b0 === 192 && b1 === 0 && b2 === 2) return true; // 192.0.2.0/24
  if (b0 === 192 && b1 === 168) return true; // 192.168.0.0/16
  if (b0 === 198 && (b1 === 18 || b1 === 19)) return true; // 198.18.0.0/15
  if (b0 === 198 && b1 === 51 && b2 === 100) return true; // 198.51.100.0/24
  if (b0 === 203 && b1 === 0 && b2 === 113) return true; // 203.0.113.0/24
  if (b0 >= 224) return true; // 224.0.0.0/4 & 240.0.0.0/4
  return false;
}

function parseIpv6HexGroups(parts: string[]): number[] | null {
  const groups: number[] = [];
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (seg.includes('.')) {
      if (i !== parts.length - 1) return null;
      const ipv4 = parseIpv4ToUint32(seg);
      if (ipv4 === null) return null;
      groups.push((ipv4 >>> 16) & 0xffff, ipv4 & 0xffff);
    } else {
      if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
      groups.push(parseInt(seg, 16));
    }
  }
  return groups;
}

function parseIpv6ToGroups(addr: string): number[] | null {
  const dcParts = addr.split('::');
  if (dcParts.length > 2) return null;
  if (dcParts.length === 2) {
    const [leftRaw, rightRaw] = dcParts;
    if (leftRaw.includes('.')) return null;
    const leftParts = leftRaw ? leftRaw.split(':') : [];
    const rightParts = rightRaw ? rightRaw.split(':') : [];
    const leftGroups = parseIpv6HexGroups(leftParts);
    const rightGroups = parseIpv6HexGroups(rightParts);
    if (!leftGroups || !rightGroups) return null;
    const total = leftGroups.length + rightGroups.length;
    if (total > 7) return null;
    return [...leftGroups, ...Array<number>(8 - total).fill(0), ...rightGroups];
  }
  const groups = parseIpv6HexGroups(addr.split(':'));
  return groups && groups.length === 8 ? groups : null;
}

function isPrivateIpv6Groups(g: number[]): boolean {
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g;
  const isZeroPrefix = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0;
  // :: and ::1
  if (isZeroPrefix && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) return true;
  // fe80::/10 link-local
  if ((g0 & 0xffc0) === 0xfe80) return true;
  // fc00::/7 unique local
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // ff00::/8 multicast
  if ((g0 & 0xff00) === 0xff00) return true;
  // 100::/64 discard-only
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;
  // 2001:db8::/32 documentation
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  // 64:ff9b::/96 and 64:ff9b:1::/48 NAT64
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return true;
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0x0001) return true;
  // 2002::/16 6to4
  if (g0 === 0x2002) return true;
  // Embedded IPv4 in ::ffff:0:0/96, ::/96, ::ffff:0:0:0/96
  const isIpv4Mapped = isZeroPrefix && g5 === 0xffff;
  const isIpv4Compatible = isZeroPrefix && g5 === 0;
  const isIpv4Translated = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0;
  if (isIpv4Mapped || isIpv4Compatible || isIpv4Translated) {
    const embeddedIpv4 = ((g6 << 16) | g7) >>> 0;
    return isPrivateIpv4Uint32(embeddedIpv4);
  }
  return false;
}

export function isPrivateOrLocalHost(hostname: string): boolean {
  const clean = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/%.*$/, '')
    .replace(/\.+$/, '');
  if (!clean) return true;
  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean.endsWith('.home.arpa') ||
    clean.endsWith('.localdomain')
  ) {
    return true;
  }
  if (clean.includes(':')) {
    const groups = parseIpv6ToGroups(clean);
    if (!groups) return true;
    return isPrivateIpv6Groups(groups);
  }
  const ipv4 = parseIpv4ToUint32(clean);
  if (ipv4 !== null) {
    return isPrivateIpv4Uint32(ipv4);
  }
  return !clean.includes('.');
}

const LIKELY_FRAME_BLOCKED_HOSTS = new Set([
  'www.google.com',
  'google.com',
  'www.google.co.th',
  'google.co.th',
  'drive.google.com',
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'line.me',
  'www.tiktok.com',
  'tiktok.com',
  'github.com',
  'www.github.com',
  'chatgpt.com',
  'chat.openai.com',
  'claude.ai',
  'gemini.google.com',
  'www.notion.so',
  'notion.so',
  'x.com',
  'twitter.com',
  'www.instagram.com',
  'instagram.com',
]);

export function isLikelyFrameBlockedHost(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === 'docs.google.com' && !parsed.pathname.includes('/embed')) {
      return true;
    }
    return LIKELY_FRAME_BLOCKED_HOSTS.has(host);
  } catch {
    return false;
  }
}

export type ParsedBrowserUrlResult =
  | {
      ok: true;
      url: string;
      title: string;
      upgradedFromEmbed?: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export function parseBrowserUrl(rawInput: string): ParsedBrowserUrlResult {
  if (typeof rawInput !== 'string' || CONTROL_CHAR_RE.test(rawInput)) {
    return { ok: false, error: 'URL มีอักขระควบคุมที่ไม่อนุญาต' };
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'กรุณากรอก URL หรือคำค้นหา' };
  }
  if (trimmed.length > MAX_BROWSER_URL_LENGTH) {
    return { ok: false, error: 'URL ยาวเกินกำหนด (สูงสุด 2,048 ตัวอักษร)' };
  }
  if (UNSAFE_SCHEME_RE.test(trimmed) || /^http:/i.test(trimmed)) {
    return { ok: false, error: 'รองรับเฉพาะลิงก์ https:// เพื่อความปลอดภัย' };
  }

  let candidate = trimmed;
  let searchTitle: string | null = null;
  if (!candidate.includes('://')) {
    const hostPart = candidate.split(/[/?#]/, 1)[0].split(':', 1)[0];
    const looksLikeDomain =
      !/\s/.test(candidate) &&
      hostPart.includes('.') &&
      !hostPart.startsWith('.') &&
      !hostPart.endsWith('.') &&
      /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(hostPart);
    if (looksLikeDomain) {
      candidate = `https://${candidate}`;
    } else {
      candidate = `https://th.wikipedia.org/w/index.php?search=${encodeURIComponent(trimmed)}`;
      searchTitle = `ค้นหา: ${trimmed.slice(0, 60)}`;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'รูปแบบ URL ไม่ถูกต้อง' };
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { ok: false, error: 'รองรับเฉพาะลิงก์ https:// เพื่อความปลอดภัย' };
  }

  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    window.location.origin !== 'null' &&
    parsed.origin === window.location.origin
  ) {
    return { ok: false, error: 'ไม่สามารถเปิดหน้าเว็บของระบบนี้ซ้อนในกรอบเบราว์เซอร์ได้' };
  }

  if (isPrivateOrLocalHost(parsed.hostname)) {
    return { ok: false, error: 'ไม่อนุญาตให้เปิดที่อยู่ภายในเครือข่าย (Localhost / Private IP)' };
  }

  const normalizedUrl = parsed.toString();
  if (normalizedUrl.length > MAX_BROWSER_URL_LENGTH) {
    return { ok: false, error: 'URL ยาวเกินกำหนด (สูงสุด 2,048 ตัวอักษร)' };
  }
  const mediaMatch = parseMediaUrl(normalizedUrl);
  if (mediaMatch.ok && (mediaMatch.mediaType === 'youtube' || mediaMatch.mediaType === 'embed')) {
    return {
      ok: true,
      url: mediaMatch.embedUrl,
      title: mediaMatch.title,
      upgradedFromEmbed: true,
    };
  }

  return {
    ok: true,
    url: normalizedUrl,
    title: searchTitle ?? parsed.hostname.replace(/^www\./, ''),
  };
}

const INTERACTIVE_APP_BROWSER_HOSTS = [
  'phet.colorado.edu',
  'geogebra.org',
  'desmos.com',
  'openstreetmap.org',
  'youtube.com',
  'youtube-nocookie.com',
  'canva.com',
  'docs.google.com',
  'padlet.com',
  'kahoot.it',
  'quizizz.com',
];

export function isInteractiveAppBrowserUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return INTERACTIVE_APP_BROWSER_HOSTS.some(
      (appHost) => host === appHost || host.endsWith(`.${appHost}`),
    );
  } catch {
    return false;
  }
}

export type DroppedBoardContent =
  | {
      kind: 'media';
      parsed: Extract<ParsedMediaResult, { ok: true }>;
    }
  | {
      kind: 'image';
      src: string;
      title: string;
    }
  | {
      kind: 'browser';
      url: string;
      title: string;
    }
  | {
      kind: 'text';
      text: string;
    };

function decodeHtmlAttr(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

function normalizeDroppedUrlCandidate(raw: string): string {
  const trimmed = decodeHtmlAttr(raw);
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

export function parseDroppedBoardContent(input: {
  html?: string;
  uriList?: string;
  text?: string;
}): DroppedBoardContent | null {
  const html = typeof input.html === 'string' ? input.html : '';
  const uriList = typeof input.uriList === 'string' ? input.uriList : '';
  const text = typeof input.text === 'string' ? input.text : '';

  // 1. HTML fragment dropped from browser (e.g. dragged image or thumbnail card)
  if (html) {
    const imgMatch = html.match(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const rawImgSrc = imgMatch?.[1] ?? imgMatch?.[2];
    if (rawImgSrc) {
      const normalizedSrc = normalizeDroppedUrlCandidate(rawImgSrc);
      if (isSafeMediaImageSrc(normalizedSrc)) {
        const altMatch = html.match(/<img\b[^>]*\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const rawAlt = decodeHtmlAttr(altMatch?.[1] ?? altMatch?.[2] ?? '');
        const cleanText = text.trim();
        const textAlreadyIsUrl = /^https?:\/\//i.test(cleanText);
        // Only prefer image drop when there isn't a multi-word article paragraph also selected
        if (!cleanText || textAlreadyIsUrl || cleanText.length <= 120) {
          return {
            kind: 'image',
            src: normalizedSrc,
            title: rawAlt.slice(0, 80) || 'รูปภาพจากเว็บ',
          };
        }
      }
    }
  }

  // 2. URI list or direct URL string (YouTube, Slides, Canva, image URL, or webpage)
  const firstUriLine = uriList
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('#'));
  const trimmedText = text.trim();
  const singleLineUrlCandidate =
    firstUriLine || (!/\s/.test(trimmedText) && /^https?:\/\//i.test(trimmedText) ? trimmedText : '');

  if (singleLineUrlCandidate) {
    const normalizedUrl = normalizeDroppedUrlCandidate(singleLineUrlCandidate);
    const mediaResult = parseMediaUrl(normalizedUrl);
    if (mediaResult.ok) {
      return { kind: 'media', parsed: mediaResult };
    }
    if (isSafeDroppedImageUrl(normalizedUrl)) {
      return {
        kind: 'image',
        src: normalizedUrl,
        title: 'รูปภาพจากเว็บ',
      };
    }
    if (/^https:\/\//i.test(normalizedUrl)) {
      const browserResult = parseBrowserUrl(normalizedUrl);
      if (browserResult.ok) {
        return {
          kind: 'browser',
          url: browserResult.url,
          title: browserResult.title,
        };
      }
    }
  }

  // 3. Highlighted article / paragraph text
  const cleanedText = trimmedText
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (cleanedText.length >= 2) {
    return {
      kind: 'text',
      text: cleanedText.slice(0, 2000),
    };
  }

  return null;
}

export async function compressImageFileToDataUrl(
  file: File,
  maxDim = 1280,
  quality = 0.78,
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('ไม่สามารถเตรียม Canvas สำหรับย่อรูปได้');
    }
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
