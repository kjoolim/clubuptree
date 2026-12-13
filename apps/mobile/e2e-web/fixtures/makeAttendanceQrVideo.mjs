#!/usr/bin/env node
/**
 * 출석 QR PNG → Chromium fake-video용 Y4M 생성 (ffmpeg 없이).
 * 사용: node e2e-web/fixtures/makeAttendanceQrVideo.mjs <payload> <out.y4m>
 */
import { Buffer } from "node:buffer";
import { createWriteStream, mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { finished } from "node:stream/promises";

const require = createRequire(import.meta.url);
const QRCode = require("qrcode");
const { PNG } = require("pngjs");

const payload = process.argv[2];
const outY4m = resolve(process.argv[3] ?? "attendance-qr.y4m");
if (!payload) {
  console.error("usage: makeAttendanceQrVideo.mjs <qr-payload> <out.y4m>");
  process.exit(1);
}

mkdirSync(dirname(outY4m), { recursive: true });
const pngPath = outY4m.replace(/\.y4m$/i, ".png");

// 정사각 QR을 흰 480×360 프레임 중앙에 올려 왜곡을 피한다 (짝수 해상도 = YUV420)
const frameW = 480;
const frameH = 360;
const qrSize = 280;
await QRCode.toFile(pngPath, payload, {
  errorCorrectionLevel: "M",
  margin: 2,
  width: qrSize,
  color: { dark: "#000000", light: "#ffffff" },
});

const qr = PNG.sync.read(readFileSync(pngPath));
const rgba = Buffer.alloc(frameW * frameH * 4, 255);
const ox = Math.floor((frameW - qr.width) / 2);
const oy = Math.floor((frameH - qr.height) / 2);
for (let y = 0; y < qr.height; y++) {
  for (let x = 0; x < qr.width; x++) {
    const si = (y * qr.width + x) * 4;
    const di = ((oy + y) * frameW + (ox + x)) * 4;
    rgba[di] = qr.data[si];
    rgba[di + 1] = qr.data[si + 1];
    rgba[di + 2] = qr.data[si + 2];
    rgba[di + 3] = 255;
  }
}

const yuv = rgbaToYuv420(rgba, frameW, frameH);
const frames = 5; // Chromium이 파일을 반복 재생
const out = createWriteStream(outY4m);
out.write(`YUV4MPEG2 W${frameW} H${frameH} F5:1 Ip A0:0 C420jpeg\n`);
for (let i = 0; i < frames; i++) {
  out.write("FRAME\n");
  out.write(yuv);
}
out.end();
await finished(out);

try {
  unlinkSync(pngPath);
} catch {
  // keep png if unlink fails
}

console.log(outY4m);

/** sRGB RGBA → planar YUV420 (BT.601 full range-ish, good enough for QR contrast) */
function rgbaToYuv420(rgba, width, height) {
  const ySize = width * height;
  const uvW = width >> 1;
  const uvH = height >> 1;
  const uSize = uvW * uvH;
  const out = Buffer.alloc(ySize + uSize * 2);
  const yPlane = out.subarray(0, ySize);
  const uPlane = out.subarray(ySize, ySize + uSize);
  const vPlane = out.subarray(ySize + uSize);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      yPlane[y * width + x] = clampByte((66 * r + 129 * g + 25 * b + 128) >> 8) + 16;
    }
  }

  for (let y = 0; y < uvH; y++) {
    for (let x = 0; x < uvW; x++) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const i = ((y * 2 + dy) * width + (x * 2 + dx)) * 4;
          rSum += rgba[i];
          gSum += rgba[i + 1];
          bSum += rgba[i + 2];
        }
      }
      const r = (rSum / 4) | 0;
      const g = (gSum / 4) | 0;
      const b = (bSum / 4) | 0;
      const idx = y * uvW + x;
      uPlane[idx] = clampByte(((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128);
      vPlane[idx] = clampByte(((112 * r - 94 * g - 18 * b + 128) >> 8) + 128);
    }
  }
  return out;
}

function clampByte(n) {
  return Math.max(0, Math.min(255, n));
}
