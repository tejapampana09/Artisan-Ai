import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { CatalogVoiceTab } from './components/CatalogVoice.jsx'
import { voiceOrigin } from './services/catalogVoiceTab.js'

const voiceTab = window.location.hash.startsWith('#catalog-live/')
const httpsOrigin = !window.isSecureContext && !voiceTab ? voiceOrigin(window.location.origin) : null

if (httpsOrigin) {
  window.location.replace(`${httpsOrigin}/index.html${window.location.hash}`)
} else {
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
}
