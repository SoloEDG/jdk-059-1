import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FilterStudio } from './features/filter';
import { Workspace } from './app/Workspace';
import './styles.css';

const params = new URLSearchParams(location.search);
const view = params.get('view');

createRoot(document.getElementById('root')!).render(
  <StrictMode>{view === 'studio' ? <FilterStudio/> : <Workspace/>}</StrictMode>,
);
