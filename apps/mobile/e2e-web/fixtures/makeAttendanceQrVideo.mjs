#!/usr/bin/env node
/**
 * 출석 QR PNG → Chromium fake-video용 Y4M 생성.
 * 사용: node e2e-web/fixtures/makeAttendanceQrVideo.mjs <payload> <out.y4m>
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const QRCode = require("qrcode");

const payload = process.argv[2];
const outY4m = resolve(process.argv[3] ?? "attendance-qr.y4m");
if (!payload) {
  console.error("usage: makeAttendanceQrVideo.mjs <qr-payload> <out.y4m>");
  process.exit(1);
}

mkdirSync(dirname(outY4m), { recursive: true });
const png = outY4m.replace(/\.y4m$/i, ".png");
// 정사각 QR — ffmpeg에서 640x480 흰 배경 중앙에 패딩해 왜곡을 피한다
await QRCode.toFile(png, payload, {
  errorCorrectionLevel: "M",
  margin: 2,
  width: 360,
  color: { dark: "#000000", light: "#ffffff" },
});

execFileSync(
  "ffmpeg",
  [
    "-y",
    "-loop",
    "1",
    "-i",
    png,
    "-t",
    "3",
    "-r",
    "5",
    "-vf",
    "scale=360:360,pad=640:480:(ow-iw)/2:(oh-ih)/2:white",
    "-pix_fmt",
    "yuv420p",
    outY4m,
  ],
  { stdio: "pipe" },
);

try {
  unlinkSync(png);
} catch {
  // keep png if unlink fails
}

console.log(outY4m);
