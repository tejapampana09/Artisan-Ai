import { languages, requestSession } from './catalogLive.js';

// An S3 website endpoint is HTTP only. Its public objects are also available
// from the same bucket's HTTPS REST origin. Never take a target URL from input.
export function voiceOrigin(origin) {
  const match = /^http:\/\/([a-z0-9-]+)\.s3-website[.-]([a-z0-9-]+)\.amazonaws\.com$/.exec(origin);
  return match ? 'https://' + match[1] + '.s3.' + match[2] + '.amazonaws.com' : null;
}

export function openVoiceTab(initial, onApply, onClose) {
  const origin = voiceOrigin(location.origin);
  if (!origin) return null;
  const child = window.open(origin + '/index.html#catalog-live/' + encodeURIComponent(location.origin), '_blank');
  if (!child) return null;
  let closed = false;
  const channel = new MessageChannel();
  const loading = setTimeout(() => close('Could not open voice. Check your connection or type below.'), 20000);
  const watch = setInterval(() => { if (child.closed) close(); }, 1000);

  function close(reason = '') {
    if (closed) return;
    closed = true;
    window.removeEventListener('message', ready);
    clearTimeout(loading);
    clearInterval(watch);
    channel.port1.close();
    child.close();
    onClose(reason);
  }

  function ready(event) {
    if (event.origin !== origin || event.source !== child || event.data !== 'catalog-ready') return;
    window.removeEventListener('message', ready);
    clearTimeout(loading);
    child.postMessage({ type: 'catalog-init', ...initial }, origin, [channel.port2]);
  }

  // Only the original studio can access the signed-in account. Never pass a
  // studio login, API key, mic stream or audio recording between windows.
  channel.port1.onmessage = async ({ data, ports }) => {
    if (closed || !Object.hasOwn(languages, data?.language)) return;
    if (data.type === 'session' && ports[0]) {
      const reply = ports[0];
      try {
        const session = await requestSession(data.language);
        if (!closed) reply.postMessage({ session });
      } catch (err) {
        if (!closed) reply.postMessage({ status: err.status || 502 });
      } finally { reply.close(); }
    } else if (data.type === 'apply' && ['name', 'materials', 'notes'].every(k => typeof data.craft?.[k] === 'string')) {
      onApply(data.craft, data.language);
      close();
    }
  };
  window.addEventListener('message', ready);
  return { stop: () => close(), focus: () => child.focus() };
}

export function connectToStudio(onInit) {
  const parent = window.opener;
  let origin;
  try { origin = decodeURIComponent(location.hash.slice('#catalog-live/'.length)); } catch { return; }
  if (!parent || window.top !== window || !window.isSecureContext || voiceOrigin(origin) !== location.origin) return;
  function receive(event) {
    if (event.source !== parent || event.origin !== origin || event.data?.type !== 'catalog-init' || !event.ports[0]) return;
    window.removeEventListener('message', receive);
    onInit(event.data, event.ports[0]);
  }
  window.addEventListener('message', receive);
  parent.postMessage('catalog-ready', origin);
  return () => window.removeEventListener('message', receive);
}

export function sessionFromStudio(port, language) {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => { port1.close(); reject(new Error('Studio unavailable')); }, 25000);
    port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      port1.close();
      if (data.session) resolve(data.session);
      else reject(Object.assign(new Error('Session unavailable'), { status: data.status }));
    };
    port.postMessage({ type: 'session', language }, [port2]);
  });
}
