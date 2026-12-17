import { useRef, useState, type DragEvent } from 'react';
import { FolderUp, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/utils/cn';

interface FileDropZoneProps {
  onFilesSelected: (files: File[]) => void;
  disabled?: boolean;
}

export function FileDropZone({ onFilesSelected, disabled = false }: FileDropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (disabled) return;

    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) {
      onFilesSelected(dropped);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  return (
    <div
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      className={cn(
        'rounded-2xl border-2 border-dashed p-6 sm:p-10 text-center transition-colors',
        isDragging
          ? 'border-[var(--dl-secondary)] bg-[var(--dl-secondary)]/8'
          : 'border-[var(--dl-border)] bg-[var(--dl-surface)] hover:border-[var(--dl-accent)]',
        disabled && 'opacity-55 pointer-events-none',
      )}
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--dl-surface-muted)] text-[var(--dl-primary)]">
        <FolderUp className="h-6 w-6" />
      </div>

      <h3 className="mt-4 text-base font-semibold text-[var(--dl-text)]">
        Tarik dan lepas file di sini
      </h3>
      <p className="mt-1 text-sm text-[var(--dl-muted)]">
        Mendukung semua tipe file (PDF, dokumen, foto, video, arsip) secara langsung via WebRTC.
      </p>

      <div className="mt-5 flex justify-center">
        <input
          ref={inputRef}
          type="file"
          multiple
          className="sr-only"
          aria-label="Pilih file untuk dikirim"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            if (picked.length > 0) {
              onFilesSelected(picked);
            }
            e.target.value = '';
          }}
        />
        <Button
          variant="primary"
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
        >
          <Plus className="h-4 w-4" />
          Pilih File
        </Button>
      </div>
    </div>
  );
}
