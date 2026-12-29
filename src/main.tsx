import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App';
import './app/index.css';
import './app/motion.css';
import './features/appearance/sceneThemes.css';

// Initialize theme and appearance before first paint to prevent flash
import { useThemeStore } from './stores/useThemeStore';
import { applyAppearanceSettings, loadSettings } from './features/reader/readerShared';
useThemeStore.getState();
applyAppearanceSettings(loadSettings());

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
