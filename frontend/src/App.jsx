import { resolveRouteMode, workspace, studioTab } from './utils/routes';
import React, { useState, useEffect, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import LandingPage from './components/LandingPage';
const SellView = lazy(() => import('./components/SellView'));
import BuyView from './components/BuyView';
import OfflineSyncBanner from './components/OfflineSyncBanner';
import AuthModal from './components/AuthModal';
import NotificationCenter from './components/NotificationCenter';
import { useNotification } from './context/NotificationContext';
import SplashScreen from './components/SplashScreen';
import { OfflineProvider } from './context/OfflineContext';
import { NotificationProvider } from './context/NotificationContext';
import { checkHealth, checkReady, getCurrentUser, getAuthToken, setAuthToken, clearAuthToken, logoutUser } from './api/index.js';

import { LanguageProvider } from './context/LanguageContext';
import LanguageSelectorModal from './components/LanguageSelectorModal';
import DownloadAppModal from './components/DownloadAppModal';
import { setStoredUser, getStoredUser } from './services/offlineSync';

const OurStoryView = lazy(() => import('./components/OurStoryView'));
const ArtisansView = lazy(() => import('./components/ArtisansView'));
const CollectionsView = lazy(() => import('./components/CollectionsView'));
const OrdersView = lazy(() => import('./components/OrdersView'));
const WishlistView = lazy(() => import('./components/WishlistView'));
const EnquiriesView = lazy(() => import('./components/EnquiriesView'));
const ProfileView = lazy(() => import('./components/ProfileView'));
import CartView from './components/CartView';
import Footer from './components/Footer';
const AdminView = lazy(() => import('./components/AdminView'));
const LegalView = lazy(() => import('./components/LegalView'));
const BecomeArtisanView = lazy(() => import('./components/BecomeArtisanView'));
const CraftMapView = lazy(() => import('./components/CraftMapView'));

const roleDomain = (role) => (
  role === 'ARTISAN' ? 'STUDIO' : role === 'ADMIN' ? 'ADMIN' : role === 'BUYER' ? 'BUYER' : null
);

const getInitialModeFromUrl = () => resolveRouteMode(window.location.hash || window.location.pathname);

function AppContent() {
  const [activeMode, setActiveMode] = useState(() => workspace(getInitialModeFromUrl(),getStoredUser()?.role));
  const [user, setUser] = useState(getStoredUser());
  const [showSplash, setShowSplash] = useState(() => {
    try {
      return !sessionStorage.getItem('artisan_splash_seen');
    } catch {
      return false;
    }
  });
  const [splashFading, setSplashFading] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState('ORDERS');
  const [isDownloadAppOpen, setIsDownloadAppOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [sellerTab, setSellerTab] = useState(() => studioTab(window.location.hash));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProductFromSearch, setSelectedProductFromSearch] = useState(null);

  const notify = useNotification();

  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [activeMode, sellerTab]);

  useEffect(() => {
    const handleUrlChange = () => {
      const mode = workspace(getInitialModeFromUrl(),user?.role);
      setActiveMode(mode);
      if(mode==='SELL') setSellerTab(studioTab(window.location.hash));
    };
    window.addEventListener('hashchange', handleUrlChange);
    window.addEventListener('popstate', handleUrlChange);
    return () => {
      window.removeEventListener('hashchange', handleUrlChange);
      window.removeEventListener('popstate', handleUrlChange);
    };
  }, [user?.role]);

  // Auto-logout when JWT expires: any 401 from the API fires this event
  useEffect(() => {
    let lastToast = 0;
    const handleSessionExpired = (e) => {
      const now = Date.now();
      const domain = e?.detail?.domain;
      setUser(null);
      
      const isStudio = domain === 'STUDIO' || window.location.hash.includes('studio') || window.location.hash.includes('sell');
      if (isStudio) {
        setIsAuthOpen(true);
        setAuthInitialTab('SELL_LOGIN');
      } else {
        setActiveMode('HOME');
        setIsAuthOpen(true);
        setAuthInitialTab('LOGIN');
      }
      
      if (now - lastToast > 3500) {
        lastToast = now;
        notify.warning('Your session has expired. Please sign in again.');
      }
    };
    window.addEventListener('artisan:session-expired', handleSessionExpired);
    return () => window.removeEventListener('artisan:session-expired', handleSessionExpired);
  }, [notify]);

  useEffect(() => {
    if (showSplash) {
      try {
        sessionStorage.setItem('artisan_splash_seen', 'true');
      } catch {}
      const timer = setTimeout(() => {
        setSplashFading(true);
        setTimeout(() => setShowSplash(false), 400);
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [showSplash]);

  const loadInitialData = async () => {
    try {
      // Non-blocking background health and readiness checks
      checkHealth().catch(() => {});
      checkReady().catch(() => {});

      const storedUser = getStoredUser();
      const domain = roleDomain(storedUser?.role);
      const token = getAuthToken(domain);
      if (!token) {
        setUser(null);
        return;
      }

      const userData = await getCurrentUser(domain);
      if (userData && !userData.detail && !userData.error) {
        // Migrate any session created before single-role sessions were enforced.
        // Keep only the token that was just verified for this user's role.
        const verifiedDomain = roleDomain(userData.role);
        if (verifiedDomain) {
          clearAuthToken();
          setAuthToken(token, verifiedDomain);
        }
        setUser(userData);
        setStoredUser(userData, verifiedDomain || 'BUYER');

        setActiveMode(prev => workspace(prev,userData.role));
      } else {
        setUser(null);
      }
    } catch (e) {
      console.error('Initial load failed', e);
      setUser(null);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, [refreshTrigger]);

  const handleToggleMode = async (newMode) => {
    const targetMode = workspace(newMode,user?.role);
    if (targetMode==='SELL') setSellerTab('DASHBOARD');
    setActiveMode(targetMode);

    try {
      const modeToHash = {
        'HOME': '',
        'BUY': 'shop', 'CART':'cart', 'ORDERS':'orders', 'WISHLIST':'wishlist', 'ENQUIRIES':'enquiries', 'PROFILE':'profile', 'ADMIN':'admin',
        'SELL': 'studio',
        'STORY': 'story',
        'ARTISANS': 'artisans',
        'CRAFT_MAP': 'craft-map',
        'COLLECTIONS': 'collections',
        'TERMS': 'terms',
        'PRIVACY': 'privacy',
        'REFUND': 'refund-cancellation',
        'CONTACT': 'contact',
        'BECOME_ARTISAN': 'become-artisan'
      };
      if (modeToHash[targetMode] !== undefined) {
        const hashVal = modeToHash[targetMode] ? `#${modeToHash[targetMode]}` : '';
        if (!hashVal) {
          window.history.replaceState(null, '', window.location.pathname);
        } else {
          window.history.replaceState(null, '', hashVal);
        }
      }
    } catch {}

    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  const selectSellerTab = React.useCallback(tab=>{
    setSellerTab(tab);
    window.history.replaceState(null,'',tab==='DASHBOARD'?'#studio':'#studio/'+tab.toLowerCase());
  },[]);

  const handleRefreshAll = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  const handleLogout = () => {
    logoutUser();
    clearAuthToken();
    setUser(null);
    setStoredUser(null);
    setActiveMode('HOME');
    setSellerTab('DASHBOARD');
    setSearchQuery('');
    setSelectedProductFromSearch(null);
    // Clear the URL hash so #studio / #sell doesn't re-trigger Sell mode on next render
    try {
      window.history.replaceState(null, '', window.location.pathname);
    } catch {}
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  const handleOpenAuth = (tabOrMode = 'ORDERS') => {
    const target = typeof tabOrMode === 'string' ? tabOrMode : 'ORDERS';
    if (target === 'CART') {
      handleToggleMode('CART');
      return;
    }
    if (user && ['ORDERS', 'WISHLIST', 'ENQUIRIES', 'PROFILE', 'CART'].includes(target)) {
      handleToggleMode(target);
    } else {
      setAuthInitialTab(target);
      setIsAuthOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1C1C] flex flex-col font-sans relative overflow-x-hidden">
      {showSplash && <SplashScreen fadeOut={splashFading} />}
      <NotificationCenter />
      <LanguageSelectorModal />
      <DownloadAppModal 
        isOpen={isDownloadAppOpen} 
        onClose={() => setIsDownloadAppOpen(false)} 
      />
      
      {/* Top Navigation - Hidden when in Seller Studio */}
      {activeMode !== 'SELL' && (
        <Navbar
          activeMode={activeMode}
          onToggleMode={handleToggleMode}
          user={user}
          onOpenAuth={handleOpenAuth}
          onOpenDownloadApp={() => setIsDownloadAppOpen(true)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelectProduct={(prod) => {
            setSelectedProductFromSearch(prod);
            handleToggleMode('BUY');
          }}
          onLogout={handleLogout}
        />
      )}

      {/* Main Container */}
      <main className={`flex-1 w-full ${activeMode === 'HOME' ? 'p-0 m-0' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 md:pb-6'} overflow-x-hidden`}>
        <OfflineSyncBanner />

        <div className={activeMode === 'HOME' ? 'w-full p-0 m-0' : ''}>
          {activeMode === 'HOME' ? (
            <LandingPage
              onProduct={(product) => { setSelectedProductFromSearch(product); handleToggleMode("BUY"); }}
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
              user={user}
            />
          ) : activeMode === 'STORY' ? (
            <OurStoryView
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
              user={user}
            />
          ) : activeMode === 'ARTISANS' ? (
            <ArtisansView
              user={user}
              onOpenAuth={handleOpenAuth}
              onSelectMode={handleToggleMode}
            />
          ) : activeMode === 'CRAFT_MAP' ? (
            <CraftMapView
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
              onSelectProduct={(prod) => {
                setSelectedProductFromSearch(prod);
                handleToggleMode('BUY');
              }}
            />
          ) : activeMode === 'COLLECTIONS' ? (
            <CollectionsView
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
            />
          ) : activeMode === 'BECOME_ARTISAN' ? (
            <BecomeArtisanView
              user={user}
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
            />
          ) : ['TERMS', 'PRIVACY', 'REFUND', 'CONTACT'].includes(activeMode) ? (
            <LegalView
              initialTab={activeMode}
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
            />
          ) : activeMode === 'ORDERS' ? (
            <OrdersView
              user={user}
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
            />
          ) : activeMode === 'WISHLIST' ? (
            <WishlistView
              user={user}
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
            />
          ) : activeMode === 'ENQUIRIES' ? (
            <EnquiriesView
              user={user}
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
            />
          ) : activeMode === 'PROFILE' ? (
            <ProfileView
              user={user}
              onSelectMode={handleToggleMode}
              onAuthChange={setUser}
            />
          ) : activeMode === 'CART' ? (
            <CartView
              user={user}
              onSelectMode={handleToggleMode}
              onOpenAuth={handleOpenAuth}
            />
          ) : activeMode === 'SELL' ? (
            <SellView 
              user={user} 
              onOpenAuth={handleOpenAuth} 
              onSwitchMode={handleToggleMode}
              onAuthChange={setUser}
              onLogout={handleLogout}
              activeSellerTab={sellerTab}
              onSelectSellerTab={selectSellerTab}
              key={`sell_${refreshTrigger}`} 
            />
          ) : activeMode === 'ADMIN' ? (
            <AdminView 
              user={user}
              onAuthChange={setUser}
              onSelectMode={handleToggleMode}
              onLogout={handleLogout}
            />
          ) : (
            <BuyView 
              user={user} 
              onOpenAuth={handleOpenAuth} 
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              initialSelectedProduct={selectedProductFromSearch}
              onClearInitialSelectedProduct={() => setSelectedProductFromSearch(null)}
              key={`buy_${refreshTrigger}`} 
            />
          )}
        </div>
      </main>

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        user={user}
        initialTab={authInitialTab}
        onAuthChange={(newUser) => {
          setUser(newUser);
          if (!newUser) {
            setActiveMode('HOME');
          } else if (newUser.role === 'BUYER') {
            const destination = ['ORDERS', 'WISHLIST', 'PROFILE', 'ENQUIRIES'].includes(authInitialTab)
              ? authInitialTab : activeMode === 'CART' ? 'CART' : 'BUY';
            setActiveMode(destination);
          } else if (newUser.role === 'ADMIN') {
            setActiveMode('ADMIN');
          } else {
            setActiveMode('SELL');
          }
          handleRefreshAll();
        }}
        onNavigateMode={handleToggleMode}
      />

      {/* Main Page Footer */}
      <Footer 
        onSelectMode={handleToggleMode} 
        onOpenAuth={handleOpenAuth} 
        user={user} 
      />
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <OfflineProvider>
        <NotificationProvider>
          <Suspense fallback={<div role="status" className="p-8 text-center">Loading…</div>}>
            <AppContent />
          </Suspense>
        </NotificationProvider>
      </OfflineProvider>
    </LanguageProvider>
  );
}

