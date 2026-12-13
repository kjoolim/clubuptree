/**
 * 업로드 complete 매직 바이트 검사 (03 §12, T-071).
 * 확장자·Content-Type 위조를 막기 위해 파일 앞 16바이트로 형식을 판별한다.
 */

export type DetectedMediaMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/heic'
  | 'image/heif'
  | 'video/mp4'
  | 'video/quicktime';

const JPEG = [0xff, 0xd8, 0xff] as const;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

function startsWith(bytes: Uint8Array, sig: readonly number[]): boolean {
  if (bytes.length < sig.length) return false;
  for (let i = 0; i < sig.length; i += 1) {
    if (bytes[i] !== sig[i]) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  if (bytes.length < start + len) return '';
  let s = '';
  for (let i = 0; i < len; i += 1) s += String.fromCharCode(bytes[start + i]!);
  return s;
}

/** ISO BMFF ftyp brand at offset 4..8, brands follow */
function ftypBrands(bytes: Uint8Array): string[] {
  if (readAscii(bytes, 4, 4) !== 'ftyp') return [];
  const brands: string[] = [];
  const major = readAscii(bytes, 8, 4);
  if (major) brands.push(major);
  for (let off = 16; off + 4 <= Math.min(bytes.length, 32); off += 4) {
    const b = readAscii(bytes, off, 4).trim();
    if (b) brands.push(b);
  }
  return brands;
}

/**
 * 앞 바이트로 MIME 추정. 알 수 없으면 null.
 * HEIC/HEIF/MP4/MOV 는 ftyp brand로 구분한다.
 */
export function detectMimeFromMagic(bytes: Uint8Array): DetectedMediaMime | null {
  if (startsWith(bytes, JPEG)) return 'image/jpeg';
  if (startsWith(bytes, PNG)) return 'image/png';
  if (readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WEBP') {
    return 'image/webp';
  }
  const brands = ftypBrands(bytes);
  if (brands.length === 0) return null;
  const joined = brands.join(' ').toLowerCase();
  if (/\b(heic|heix|hevc|hevx)\b/.test(joined)) return 'image/heic';
  if (/\b(heif|mif1|msf1)\b/.test(joined)) return 'image/heif';
  if (/\b(qt|mov|moov)\b/.test(joined) || brands[0] === 'qt  ') return 'video/quicktime';
  if (/\b(isom|iso2|mp41|mp42|avc1|dash|m4v )\b/.test(joined) || brands.includes('mp41')) {
    return 'video/mp4';
  }
  // 일반 ftyp 는 mp4 계열로 취급
  if (brands[0]) return 'video/mp4';
  return null;
}

const MIME_ALIASES: Record<string, DetectedMediaMime[]> = {
  'image/jpeg': ['image/jpeg'],
  'image/jpg': ['image/jpeg'],
  'image/png': ['image/png'],
  'image/webp': ['image/webp'],
  'image/heic': ['image/heic', 'image/heif'],
  'image/heif': ['image/heif', 'image/heic'],
  'video/mp4': ['video/mp4'],
  'video/quicktime': ['video/quicktime', 'video/mp4'],
};

/** 선언 MIME 과 매직이 맞는지 (HEIC↔HEIF, MOV↔MP4 완화) */
export function magicMatchesMime(
  claimedMime: string,
  magic: DetectedMediaMime | null,
): boolean {
  if (!magic) return false;
  const allowed = MIME_ALIASES[claimedMime.toLowerCase()];
  if (!allowed) return false;
  return allowed.includes(magic);
}

export const SUPPORTED_UPLOAD_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/quicktime',
] as const;

export type SupportedUploadMime = (typeof SUPPORTED_UPLOAD_MIMES)[number];

export function isSupportedUploadMime(mime: string): mime is SupportedUploadMime {
  return (SUPPORTED_UPLOAD_MIMES as readonly string[]).includes(mime.toLowerCase());
}

/** 객체 키 확장자 */
export function extForMime(mime: string): string {
  switch (mime.toLowerCase()) {
    case 'image/jpeg':
    case 'image/jpg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/heic':
      return 'heic';
    case 'image/heif':
      return 'heif';
    case 'video/mp4':
      return 'mp4';
    case 'video/quicktime':
      return 'mov';
    default:
      return 'bin';
  }
}

export function kindForMime(mime: string): 'image' | 'video' {
  return mime.toLowerCase().startsWith('video/') ? 'video' : 'image';
}
