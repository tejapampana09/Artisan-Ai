import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { CatalogVoiceTab } from './components/CatalogVoice.jsx'

const voiceTab = window.location.hash.startsWith('#catalog-live/')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {voiceTab ? <CatalogVoiceTab /> : <App />}
  </StrictMode>,
)

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.deferredPwaPrompt = e;
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
