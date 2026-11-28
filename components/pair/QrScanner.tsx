'use client';
import { useEffect, useRef, useState } from 'react';

type Detector = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };

/**
 * The back camera, reading QR codes. Uses the browser's own BarcodeDetector where it has one (Chrome on Android);
 * elsewhere (Safari on iPhone) it loads jsQR only now, so the decoder never weighs on other pages.
 * Calls `onText` once with the first code it reads; the camera stops when this unmounts.
 */
export default function QrScanner({ onText }: { onText: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onText);
  cb.current = onText;
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setErr('This browser cannot use the camera here. Scan the code with your phone’s camera app instead.'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch (e) {
        const n = (e as { name?: string }).name;
        setErr(n === 'NotAllowedError' ? 'Camera access is blocked. Allow the camera for this site in your browser settings, or scan the code with your phone’s camera app.' : 'No camera found. Scan the code with your phone’s camera app instead.');
        return;
      }
      if (stop) { stream.getTracks().forEach((t) => t.stop()); return; }
      const v = video.current!;
      v.srcObject = stream;
      await v.play().catch(() => {});
      const Det = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      const det = Det && (await Det.getSupportedFormats?.().catch((): string[] => []))?.includes('qr_code') ? new Det({ formats: ['qr_code'] }) : null;
      const jsqr = det ? null : (await import('jsqr')).default;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const scan = async () => {
        if (stop) return;
        if (v.readyState >= 2 && v.videoWidth) {
          let text: string | null = null;
          if (det) text = (await det.detect(v).catch(() => []))[0]?.rawValue ?? null;
          else if (jsqr && ctx) {
            const w = Math.min(720, v.videoWidth), h = Math.round((v.videoHeight * w) / v.videoWidth);
            canvas.width = w; canvas.height = h;
            ctx.drawImage(v, 0, 0, w, h);
            text = jsqr(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data ?? null;
          }
          if (text && !stop) { cb.current(text); return; }
        }
        timer = setTimeout(scan, 160);
      };
      void scan();
    })();
    return () => { stop = true; if (timer) clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  if (err) return <p className="pair-camerr" role="alert">{err}</p>;
  return (
    <div className="pair-cam">
      <video ref={video} muted playsInline aria-label="Camera view" />
      <span className="pair-frame" aria-hidden />
    </div>
  );
}
