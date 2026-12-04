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

export function isSafeExternalResourceUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.protocol === 'https:' &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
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

export function isPrivateOrLocalHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!clean) return true;
  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean.endsWith('.home.arpa') ||
    clean === '0.0.0.0' ||
    clean === '::' ||
    clean === '::1'
  ) {
    return true;
  }
  if (/^(fe[89ab][0-9a-f]:|f[cd][0-9a-f]{2}:|64:ff9b:|2002:|::)/i.test(clean)) {
    return true;
  }
  if (clean.includes(':')) {
    return false;
  }
  if (
    /^127\./.test(clean) ||
    /^10\./.test(clean) ||
    /^192\.168\./.test(clean) ||
    /^169\.254\./.test(clean) ||
    /^0\./.test(clean) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(clean) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(clean)
  ) {
    return true;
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
