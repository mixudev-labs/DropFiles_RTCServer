import { Link } from 'react-router-dom';
import { Lock, QrCode, ScanLine } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export function HomePage() {
  return (
    <div className="flex min-h-[calc(100vh-14rem)] flex-col items-center justify-center py-10 sm:py-16">
      <section className="mx-auto max-w-2xl text-center space-y-6">
        <div className="flex justify-center">
          <Badge variant="success" className="px-3.5 py-1 text-xs">
            <Lock className="h-3.5 w-3.5" />
            Private • Peer-to-Peer • No Cloud Storage
          </Badge>
        </div>

        <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-[var(--dl-text)] leading-[1.1]">
          Kirim file langsung antar perangkat.
        </h1>

        <p className="mx-auto max-w-lg text-base sm:text-lg text-[var(--dl-muted)] leading-relaxed">
          Tanpa akun, tanpa database, tanpa cloud. Hubungkan laptop dan HP sekali scan QR untuk
          saling mengirim file secara terenkripsi.
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
          <Link to="/send" className="no-underline">
            <Button size="lg" variant="primary" className="w-full sm:w-auto min-w-[200px]">
              <QrCode className="h-4 w-4" />
              Create Pairing
            </Button>
          </Link>

          <Link to="/receive" className="no-underline">
            <Button size="lg" variant="secondary" className="w-full sm:w-auto min-w-[200px]">
              <ScanLine className="h-4 w-4" />
              Pairing
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
