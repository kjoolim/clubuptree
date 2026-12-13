import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { useTheme } from '../../ui/theme';
import { getBrowserContext } from './browserEnv';
import type { LiveQrViewfinderProps } from './LiveQrViewfinder.types';
import { decodeQr } from './qrDecode';

const SCAN_INTERVAL_MS = 250;

/**
 * 웹 실시간 QR 뷰파인더 (03 §15.2, SCR-405, FR-A09).
 * getUserMedia(environment) + BarcodeDetector, 없으면 jsqr 폴백.
 * 언마운트·비활성 시 MediaStream track을 stop한다.
 */
export function LiveQrViewfinder({
  active = true,
  onCode,
  onError,
  accessibilityLabel,
}: LiveQrViewfinderProps) {
  const theme = useTheme();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onCodeRef = useRef(onCode);
  const onErrorRef = useRef(onError);
  const lastCodeRef = useRef<string | null>(null);
  const scanningRef = useRef(false);

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (!active) {
      stopStream(streamRef);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const kakaoInApp = getBrowserContext().kakaoInApp;

    async function start() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        onErrorRef.current?.('unavailable');
        return;
      }

      if (kakaoInApp) {
        onErrorRef.current?.('in-app');
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (cancelled) {
          stopTracks(stream);
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          stopTracks(stream);
          onErrorRef.current?.('unavailable');
          return;
        }
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        video.muted = true;
        await video.play().catch(() => {
          // autoplay 정책 — 사용자가 화면을 보고 있으면 대부분 허용됨
        });

        timer = setInterval(() => {
          void tickFrame(video, canvasRef.current, scanningRef, lastCodeRef, onCodeRef);
        }, SCAN_INTERVAL_MS);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          onErrorRef.current?.('permission');
        } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
          onErrorRef.current?.('no-camera');
        } else {
          onErrorRef.current?.(kakaoInApp ? 'in-app' : 'unavailable');
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stopStream(streamRef);
      lastCodeRef.current = null;
    };
  }, [active]);

  const frameHeight = theme.space[8] * 10;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        minHeight: frameHeight,
        borderRadius: theme.radius.md,
        overflow: 'hidden',
        backgroundColor: theme.colors.surface,
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        // 접근성 라벨은 바깥 View에만 — video와 중복되면 Playwright strict mode 위반
        aria-hidden
        style={{
          width: '100%',
          height: frameHeight,
          objectFit: 'cover',
          backgroundColor: theme.colors.ink,
          display: 'block',
        }}
      />
      <canvas ref={canvasRef} aria-hidden style={{ display: 'none' }} width={1} height={1} />
    </View>
  );
}

async function tickFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement | null,
  scanningRef: { current: boolean },
  lastCodeRef: { current: string | null },
  onCodeRef: { current: (value: string) => void },
) {
  if (scanningRef.current) return;
  if (!video.videoWidth || !video.videoHeight) return;
  if (!canvas) return;

  scanningRef.current = true;
  try {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const value = await decodeQr({ bitmapSource: video, imageData });
    if (value && value !== lastCodeRef.current) {
      lastCodeRef.current = value;
      onCodeRef.current(value);
    }
  } finally {
    scanningRef.current = false;
  }
}

function stopStream(streamRef: { current: MediaStream | null }) {
  if (streamRef.current) {
    stopTracks(streamRef.current);
    streamRef.current = null;
  }
}

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}
