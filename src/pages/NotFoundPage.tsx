import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md py-16 text-center space-y-4">
      <p className="text-sm font-semibold uppercase tracking-wider text-[var(--dl-secondary)]">
        404
      </p>
      <h1 className="text-2xl font-bold text-[var(--dl-text)]">Halaman Tidak Ditemukan</h1>
      <p className="text-sm text-[var(--dl-muted)]">
        Tautan yang Anda buka tidak tersedia atau sesi undangan sudah tidak berlaku.
      </p>
      <div className="pt-2">
        <Link to="/" className="no-underline">
          <Button variant="primary">Kembali ke Beranda</Button>
        </Link>
      </div>
    </div>
  );
}
