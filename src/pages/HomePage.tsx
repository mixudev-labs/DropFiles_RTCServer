import { Link } from 'react-router-dom';
import { Lock, QrCode, ScanLine } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export function HomePage() {
  return (
    <div className="flex min-h-[calc(100vh-14rem)] flex-col items-center justify-center py-10 sm:py-16">
      <section className="mx-auto max-w-2xl space-y-6 text-center">
        <div className="flex justify-center">
          <Badge variant="success" className="px-3.5 py-1 text-xs">
            <Lock className="h-3.5 w-3.5" />
            Private • Peer-to-Peer • No Cloud Storage
          </Badge>
        </div>

        <h1 className="text-4xl font-bold leading-[1.1] tracking-tight text-[var(--dl-text)] sm:text-6xl">
          Kirim file langsung antar perangkat.
        </h1>

        <p className="mx-auto max-w-lg text-base leading-relaxed text-[var(--dl-muted)] sm:text-lg">
          Tanpa akun, tanpa database, tanpa cloud. Hubungkan laptop dan HP sekali scan QR untuk
          saling mengirim file secara terenkripsi.
        </p>

        <div className="flex flex-col items-stretch justify-center gap-3 pt-2 sm:flex-row sm:items-center">
          <Link to="/send" className="no-underline">
            <Button size="lg" variant="primary" className="w-full min-w-[200px] sm:w-auto">
              <QrCode className="h-4 w-4" />
              Create Pairing
            </Button>
          </Link>

          <Link to="/receive" className="no-underline">
            <Button size="lg" variant="secondary" className="w-full min-w-[200px] sm:w-auto">
              <ScanLine className="h-4 w-4 text-[var(--dl-primary)]" />
              Pairing
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
