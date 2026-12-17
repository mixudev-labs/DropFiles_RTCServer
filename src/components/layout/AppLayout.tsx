import type { ReactNode } from 'react';
import { PwaUpdatePrompt } from '@/components/feedback/PwaUpdatePrompt';
import { Footer } from './Footer';
import { MobileBottomNav } from './MobileBottomNav';
import { Navbar } from './Navbar';

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--dl-bg)] text-[var(--dl-text)]">
      <PwaUpdatePrompt />
      <Navbar />
      <main className="flex-1 mx-auto w-full max-w-[1140px] px-4 py-6 sm:px-6 sm:py-10 pb-24 md:pb-10">
        {children}
      </main>
      <Footer />
      <MobileBottomNav />
    </div>
  );
}
