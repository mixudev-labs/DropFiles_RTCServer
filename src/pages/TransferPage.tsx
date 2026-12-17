import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeftRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { TransferWorkspace } from '@/features/transfer/TransferWorkspace';
import { useDropLinkSession } from '@/hooks/useDropLinkSession';

export function TransferPage() {
  const navigate = useNavigate();
  const { snapshot, session } = useDropLinkSession();

  if (snapshot.connectionState === 'Idle' && !session) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--dl-surface-muted)] text-[var(--dl-primary)]">
            <ArrowLeftRight className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold text-[var(--dl-text)]">
            Belum Ada Sesi Transfer Aktif
          </h1>
          <p className="text-sm text-[var(--dl-muted)]">
            Mulai sesi Send baru atau gabung menggunakan undangan perangkat lain terlebih dahulu.
          </p>
          <div className="flex justify-center gap-3">
            <Link to="/send" className="no-underline">
              <Button variant="primary">Create Pairing</Button>
            </Link>
            <Link to="/receive" className="no-underline">
              <Button variant="secondary">Pairing</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--dl-text)]">Transfer File Peer-to-Peer</h1>
        <p className="text-sm text-[var(--dl-muted)]">
          Jalur data WebRTC aktif antara perangkat Anda dan perangkat tujuan.
        </p>
      </div>
      <TransferWorkspace
        role={session?.role ?? 'sender'}
        onSessionEnded={() => navigate('/')}
      />
    </div>
  );
}
