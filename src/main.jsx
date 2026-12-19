import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cairo/arabic-400.css';
import '@fontsource/cairo/arabic-600.css';
import '@fontsource/cairo/arabic-700.css';
import '@fontsource/cairo/latin-400.css';
import '@fontsource/cairo/latin-600.css';
import '@fontsource/cairo/latin-700.css';
import { brand } from './config/brand.js';
import './styles.css';
import App from './App.jsx';
import AuthGate from './ui/AuthGate.jsx';

// Publish brand colors as CSS variables (--ink, --gold, …) so one config edit re-skins the UI.
const root = document.documentElement;
Object.entries(brand.colors).forEach(([k, v]) => root.style.setProperty(`--${k}`, v));

createRoot(document.getElementById('root')).render(<AuthGate><App /></AuthGate>);
