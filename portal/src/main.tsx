import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/portal.css';
import App from './App';
import { installStaleBuildReload } from './lib/staleBuildReload';

installStaleBuildReload();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
