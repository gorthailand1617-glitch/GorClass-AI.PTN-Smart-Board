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
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

export function isValidYouTubeId(id: string | undefined): id is string {
  return typeof id === 'string' && YOUTUBE_ID_RE.test(id);
}

export function isSafeImageDataUrl(url: string): boolean {
  return typeof url === 'string' && SAFE_DATA_IMAGE_RE.test(url.trim());
}

export function isSafeMediaImageSrc(url: string): boolean {
  if (isSafeImageDataUrl(url)) return true;
  const parsed = parseMediaUrl(url);
  return parsed.ok && parsed.mediaType === 'image';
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
