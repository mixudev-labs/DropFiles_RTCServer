import { Lock, Radio, ServerOff, ShieldCheck } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';

interface PrivacyDialogProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyDialog({ open, onClose }: PrivacyDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Kebijakan Privasi & Keamanan Ringkas"
      description="Transparansi mengenai cara kerja DropLink memproses data Anda."
    >
      <div className="space-y-4 text-sm text-[var(--dl-text)] leading-relaxed">
        <div className="flex gap-3 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-3.5">
          <ServerOff className="h-5 w-5 shrink-0 text-[var(--dl-primary)] mt-0.5" />
          <div>
            <p className="font-semibold">Tanpa Database & Tanpa Penyimpanan Cloud</p>
            <p className="mt-0.5 text-[var(--dl-muted)]">
              DropLink tidak memiliki akun pengguna, tidak menyimpan file di server, dan tidak
              mencatat riwayat transfer permanen.
            </p>
          </div>
        </div>

        <div className="flex gap-3 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-3.5">
          <Lock className="h-5 w-5 shrink-0 text-[var(--dl-primary)] mt-0.5" />
          <div>
            <p className="font-semibold">Enkripsi DTLS pada WebRTC DataChannel</p>
            <p className="mt-0.5 text-[var(--dl-muted)]">
              Isi file dikirim langsung antar browser menggunakan WebRTC DataChannel yang
              terenkripsi DTLS serta diverifikasi checksum SHA-256.
            </p>
          </div>
        </div>

        <div className="flex gap-3 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-3.5">
          <Radio className="h-5 w-5 shrink-0 text-[var(--dl-supporting)] mt-0.5" />
          <div>
            <p className="font-semibold">Metadata Signaling & STUN/TURN Eksternal</p>
            <p className="mt-0.5 text-[var(--dl-muted)]">
              Mode otomatis menggunakan layanan signaling eksternal (Pusher Channels) hanya untuk
              bertukar SDP/ICE pairing. Penyedia signaling dan STUN/TURN dapat memproses metadata
              jaringan seperti alamat IP. Jika jaringan memblokir jalur langsung dan TURN aktif,
              paket WebRTC terenkripsi diteruskan melalui server relay TURN.
            </p>
          </div>
        </div>

        <div className="flex gap-3 rounded-xl border border-[var(--dl-border)] bg-[var(--dl-surface-muted)] p-3.5">
          <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--dl-secondary)] mt-0.5" />
          <div>
            <p className="font-semibold">Penyimpanan Sementara di Browser</p>
            <p className="mt-0.5 text-[var(--dl-muted)]">
              Jika perangkat mendukung OPFS atau File System Access API, potongan file sementara
              ditulis langsung ke disk lokal dan otomatis dihapus setelah transfer selesai,
              dibatalkan, atau sesi ditutup.
            </p>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
