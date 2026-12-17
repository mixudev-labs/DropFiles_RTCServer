import { HashRouter, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { HomePage } from '@/pages/HomePage';
import { ManualPairingPage } from '@/pages/ManualPairingPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ReceivePage } from '@/pages/ReceivePage';
import { SendPage } from '@/pages/SendPage';
import { TransferPage } from '@/pages/TransferPage';

export function AppRouter() {
  return (
    <HashRouter>
      <AppLayout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/send" element={<SendPage />} />
          <Route path="/receive" element={<ReceivePage />} />
          <Route path="/join/:secret" element={<ReceivePage />} />
          <Route path="/transfer" element={<TransferPage />} />
          <Route path="/manual" element={<ManualPairingPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AppLayout>
    </HashRouter>
  );
}
