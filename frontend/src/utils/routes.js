export function resolveRouteMode(hashOrPath = '') {
  const route = hashOrPath.toLowerCase().replace(/^#?\/?/, '');
  if (/^craft-\d+$/.test(route)) return 'BUY';
  if (route === 'admin') return 'ADMIN';
  if (['cart','orders','wishlist','enquiries'].includes(route)) return route.toUpperCase();
  if (route.includes('privacy')) return 'PRIVACY';
  if (route.includes('terms')) return 'TERMS';
  if (route.includes('refund') || route.includes('cancellation')) return 'REFUND';
  if (route.includes('contact') || route.includes('support')) return 'CONTACT';
  if (route.includes('become-artisan') || route.includes('seller-onboarding') || route.includes('artisan-guide')) return 'BECOME_ARTISAN';
  if (route.includes('story')) return 'STORY';
  if (route.includes('artisans')) return 'ARTISANS';
  if (route.includes('craft-map') || route.includes('crafts-map') || route.includes('map')) return 'CRAFT_MAP';
  if (route.includes('collections')) return 'COLLECTIONS';
  if (route.includes('studio') || route.includes('seller')) return 'SELL';
  if (route.includes('profile')) return 'PROFILE';
  if (route.includes('shop')) return 'BUY';
  return 'HOME';
}

const publicModes = new Set(['TERMS','PRIVACY','REFUND','CONTACT','BECOME_ARTISAN','STORY','ARTISANS','COLLECTIONS','CRAFT_MAP']);
const buyerModes = new Set(['BUY','PROFILE','CART','ORDERS','WISHLIST','ENQUIRIES']);
export function workspace(mode, role) {
  if (publicModes.has(mode)) return mode;
  if (role === 'ARTISAN') return 'SELL';
  if (role === 'ADMIN') return 'ADMIN';
  if (role === 'BUYER') return buyerModes.has(mode) ? mode : 'BUY';
  return ['ADMIN','BUY','CART','SELL'].includes(mode) ? mode : 'HOME';
}

export function studioTab(hash) {
  const key = hash.replace(/^#studio\/?/i, '').toUpperCase();
  return ['PRODUCTS','ORDERS','PROFILE','PRICING','INSIGHTS','SYNC_STATUS','PASSPORT','CHANNELS','EARNINGS','ANALYTICS'].includes(key) ? key : 'DASHBOARD';
}
