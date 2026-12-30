import '@fontsource-variable/inter';
import './index.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { ControlTowerPage } from '@/pages/ControlTowerPage';
import { HelpCenterPage } from '@/pages/HelpCenterPage';
import { NewQuotePage } from '@/pages/NewQuotePage';
import { SupportPage } from '@/pages/SupportPage';

const router = createBrowserRouter([
  { path: '/', element: <NewQuotePage /> },
  { path: '/control-tower', element: <ControlTowerPage /> },
  { path: '/help', element: <HelpCenterPage /> },
  { path: '/support', element: <SupportPage /> },
  { path: '*', element: <NewQuotePage /> },
]);
const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
