import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/app.css';
import './styles/chips.css';
import './styles/lines.css';
import './styles/views.css';
import './styles/detail.css';
import './styles/pages.css';
import './styles/create.css';
import './styles/settings.css';
import './styles/flow.css';
import './styles/intake.css';
import App from './App';

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
