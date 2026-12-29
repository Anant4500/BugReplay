import '@fontsource-variable/schibsted-grotesk';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Frame } from './components/Frame.tsx';
import { CheckoutPage } from './pages/CheckoutPage.tsx';
import { ListPage } from './pages/ListPage.tsx';
import { ShoePage } from './pages/ShoePage.tsx';
import { startVisit } from './recording.ts';
import './shop.css';

const pages: Record<string, ReactNode> = {
  list: <ListPage />,
  shoe: <ShoePage />,
  checkout: <CheckoutPage />,
};

// Recording starts first, so the replay shows the page from its beginning.
void startVisit().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Frame>{pages[document.body.dataset.page ?? '']}</Frame>
    </StrictMode>,
  );
});
