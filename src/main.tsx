import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import Site from './Site';
import { parsePageId } from './pageId';

const root = document.getElementById('root')!;
createRoot(root).render(
  <StrictMode>
    <Site page={parsePageId(root.dataset.page)} />
  </StrictMode>,
);
