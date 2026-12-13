import { describe, expect, it } from 'vitest';

import {
  detectMimeFromMagic,
  extForMime,
  isSupportedUploadMime,
  kindForMime,
  magicMatchesMime,
} from './magicBytes.js';

describe('magicBytes', () => {
  it('JPEG·PNG·WEBP 시그니처를 인식한다', () => {
    expect(detectMimeFromMagic(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(
      detectMimeFromMagic(
        Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0),
      ),
    ).toBe('image/png');
    const webp = new Uint8Array(12);
    webp.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    webp.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
    expect(detectMimeFromMagic(webp)).toBe('image/webp');
  });

  it('ftyp heic / isom 을 구분한다', () => {
    const heic = new Uint8Array(20);
    heic.set([0, 0, 0, 0x18], 0);
    heic.set([0x66, 0x74, 0x79, 0x70], 4); // ftyp
    heic.set([0x68, 0x65, 0x69, 0x63], 8); // heic
    expect(detectMimeFromMagic(heic)).toBe('image/heic');

    const mp4 = new Uint8Array(20);
    mp4.set([0, 0, 0, 0x18], 0);
    mp4.set([0x66, 0x74, 0x79, 0x70], 4);
    mp4.set([0x69, 0x73, 0x6f, 0x6d], 8); // isom
    expect(detectMimeFromMagic(mp4)).toBe('video/mp4');
  });

  it('선언 MIME과 매직 일치·불일치를 판정한다', () => {
    expect(magicMatchesMime('image/jpeg', 'image/jpeg')).toBe(true);
    expect(magicMatchesMime('image/heic', 'image/heif')).toBe(true);
    expect(magicMatchesMime('image/png', 'image/jpeg')).toBe(false);
    expect(magicMatchesMime('image/png', null)).toBe(false);
  });

  it('지원 MIME·확장자·kind', () => {
    expect(isSupportedUploadMime('image/jpeg')).toBe(true);
    expect(isSupportedUploadMime('application/pdf')).toBe(false);
    expect(extForMime('image/jpeg')).toBe('jpg');
    expect(kindForMime('video/mp4')).toBe('video');
  });
});
