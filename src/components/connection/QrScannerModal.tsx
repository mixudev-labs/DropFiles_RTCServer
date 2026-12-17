import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Upload } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScan: (decodedText: string) => void;
  title?: string;
}

export function QrScannerModal({
  open,
  onClose,
  onScan,
  title = 'Pindai QR Code',
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setCameraError(null);

    const stopCamera = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        const isInsecureLan =
          typeof window !== 'undefined' &&
          !window.isSecureContext &&
          window.location.hostname !== 'localhost' &&
          window.location.hostname !== '127.0.0.1';
        setCameraError(
          isInsecureLan
            ? 'Akses kamera di dalam browser membutuhkan HTTPS. Gunakan kamera bawaan HP untuk memindai QR Code dari layar laptop, atau unggah tangkapan layar QR di bawah.'
            : 'Browser tidak mendukung akses kamera. Anda bisa mengunggah gambar QR.',
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (!active) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const scanFrame = () => {
          if (!active) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code && code.data) {
                stopCamera();
                onScan(code.data);
                onClose();
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch {
        if (active) {
          setCameraError(
            'Izin kamera ditolak atau kamera tidak tersedia. Unggah foto QR atau tempel teks JSON secara manual.',
          );
        }
      }
    };

    void startCamera();

    return () => {
      active = false;
      stopCamera();
    };
  }, [open, onClose, onScan]);

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Gagal memuat gambar'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (code?.data) {
        onScan(code.data);
        onClose();
      } else {
        setCameraError('QR Code tidak terdeteksi pada gambar tersebut.');
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description="Arahkan kamera ke layar perangkat lain atau unggah tangkapan layar QR Code."
    >
      <div className="space-y-4">
        {!cameraError ? (
          <div className="relative overflow-hidden rounded-xl border border-[var(--dl-border)] bg-black aspect-square max-h-80 mx-auto flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-[var(--dl-secondary)]/80" />
          </div>
        ) : (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 flex items-start gap-2.5">
            <Camera className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{cameraError}</span>
          </div>
        )}

        <canvas ref={canvasRef} className="hidden" />

        <div className="flex items-center justify-between gap-3 pt-1">
          <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--dl-text)] cursor-pointer hover:border-[var(--dl-border-strong)] transition-colors">
            <Upload className="h-4 w-4 text-[var(--dl-primary)]" />
            <span>Pilih Gambar QR</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => void handleImageUpload(e.target.files?.[0])}
            />
          </label>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
