import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeCardProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeCard({ value, size = 240, label = 'QR Code Undangan DropLink' }: QrCodeCardProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);

    if (!value) {
      setDataUrl('');
      return;
    }

    QRCode.toDataURL(value, {
      width: size,
      margin: 2,
      errorCorrectionLevel: value.length > 400 ? 'L' : 'M',
      color: {
        dark: '#004741',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) {
          setError('Payload terlalu panjang untuk QR Code. Gunakan fitur Salin Teks atau Export JSON.');
        }
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-6 text-center text-xs text-[var(--dl-muted)]">
        {error}
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-2xl bg-[var(--dl-surface-muted)] animate-pulse"
        aria-label="Membuat QR Code"
      />
    );
  }

  return (
    <div className="inline-flex flex-col items-center rounded-2xl border border-[var(--dl-border)] bg-white p-3.5 shadow-xs">
      <img
        src={dataUrl}
        alt={label}
        width={size}
        height={size}
        className="block rounded-lg max-w-full h-auto"
      />
    </div>
  );
}
