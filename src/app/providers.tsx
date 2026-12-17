import type { ReactNode } from 'react';
import { DropLinkSessionProvider } from '@/hooks/useDropLinkSession';

export function AppProviders({ children }: { children: ReactNode }) {
  return <DropLinkSessionProvider>{children}</DropLinkSessionProvider>;
}
