import { useSyncExternalStore } from 'react';

// Match the existing mobile dock and the media queries in landing.css.
const phone = typeof window !== 'undefined' ? window.matchMedia('(width < 768px)') : null;
function subscribe(update) {
  phone?.addEventListener('change', update);
  return () => phone?.removeEventListener('change', update);
}

export function usePhoneLayout() {
  return useSyncExternalStore(subscribe, () => phone?.matches ?? false, () => false);
}
