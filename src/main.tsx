import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ThemeProvider } from './lib/theme.tsx';
import { initializeSupabaseConfig } from './lib/supabase';

async function bootstrap(): Promise<void> {
  // Resolve public Supabase settings before React mounts, so auth and data
  // services never race the runtime configuration request.
  await initializeSupabaseConfig();

  createRoot(document.getElementById('root')!).render(
    <ThemeProvider>
      <App />
    </ThemeProvider>,
  );
}

void bootstrap();
