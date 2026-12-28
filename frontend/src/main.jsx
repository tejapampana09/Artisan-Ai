import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Upgrade S3 HTTP static website URL to the same bucket's HTTPS REST origin so phone mic works.
const s3Match = !window.isSecureContext
  ? /^http:\/\/([a-z0-9-]+)\.s3-website[.-]([a-z0-9-]+)\.amazonaws\.com$/.exec(window.location.origin)
  : null
const httpsOrigin = s3Match ? `https://${s3Match[1]}.s3.${s3Match[2]}.amazonaws.com` : null

if (httpsOrigin) {
  window.location.replace(`${httpsOrigin}/index.html${window.location.hash}`)
} else {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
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
