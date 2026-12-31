import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  LogOut,
  Package,
  PackageCheck,
  Send,
  Settings,
  Shirt,
  ShoppingBag,
  UtensilsCrossed,
} from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, logOut } from './lib/firebase';
import {
  ApiError,
  api,
  setAdminSessionToken,
  setAuthInvalidationListener,
} from './lib/api';
import {
  getStoredLang,
  isRTL,
  localizeHotelName,
  storeLang,
  t,
  type AppLang,
} from './lib/i18n';
import type {
  AppUser,
  BatchRecord,
  Hotel,
  HotelSettings,
  Laundry,
  LaundryPrice,
  LinenItem,
} from './types';
import { DeliveryPage } from './pages/DeliveryPage';
import { ReceivingPage } from './pages/ReceivingPage';
import { HistoryPage } from './pages/HistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { RestaurantPage, type RestaurantSubTab } from './pages/RestaurantPage';
import { SettingsPage, type SettingsTabKey } from './pages/SettingsPage';
import { OfflineIndicator } from './components/PWAInstallButton';
import { WhatsAppModal } from './components/WhatsAppModal';
import { AdminUnlockModal } from './components/AdminUnlockModal';
import { LoginScreen, type WorkspaceKey } from './components/LoginScreen';
import { AccountStatusScreen } from './components/AccountStatusScreen';

type LaundryPageKey = 'delivery' | 'receiving' | 'history' | 'reports' | 'settings';

const PINNED_HOTEL_STORAGE_KEY = 'fakhr_yanbu_selected_hotel_id';
const WORKSPACE_STORAGE_KEY = 'fakhr_yanbu_workspace';
const AUTO_REFRESH_MS = 30_000;
const MANAGER_IDLE_LOCK_MS = 5 * 60 * 1000;
const OWNER_ADMIN_EMAIL = 'fakheryanbu@gmail.com';

function isOwnerAdminUser(user: AppUser | null | undefined): boolean {
  return Boolean(
    user &&
      user.status === 'approved' &&
      user.isActive &&
      user.isOwnerAdmin &&
      user.email.trim().toLowerCase() === OWNER_ADMIN_EMAIL,
  );
}

const LANG_OPTIONS: Array<{ code: AppLang; label: string }> = [
  { code: 'ar', label: 'عربي' },
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिंदी' },
];

function getStoredWorkspace(): WorkspaceKey {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw === 'restaurant' || raw === 'laundry') return raw;
  } catch {
    // ignore storage errors
  }
  return 'laundry';
}

export default function App() {
  const [lang, setLang] = useState<AppLang>(() => getStoredLang());

  // Completely separated workspace: 'laundry' vs 'restaurant'
  const [workspace, setWorkspace] = useState<WorkspaceKey>(() => getStoredWorkspace());
  const [restaurantTab, setRestaurantTab] = useState<RestaurantSubTab>('menu');
  const [restaurantSettingsOpen, setRestaurantSettingsOpen] = useState(false);
  const [pendingGuestOrdersCount, setPendingGuestOrdersCount] = useState(0);

  // Firebase Auth + Server account status
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dbUser, setDbUser] = useState<AppUser | null>(null);
  const [checkingAccount, setCheckingAccount] = useState(false);

  // Two-layer Manager Mode: requires approved admin Google account + unlocked passcode session
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [showAdminUnlock, setShowAdminUnlock] = useState(false);
  const [unlockIntent, setUnlockIntent] = useState<'settings' | 'action'>('action');
  const [pendingSettingsTab, setPendingSettingsTab] = useState<SettingsTabKey>('hotels');
  const [pendingUsersCount, setPendingUsersCount] = useState(0);

  const [selectedHotelId, setSelectedHotelId] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(PINNED_HOTEL_STORAGE_KEY);
      const parsed = Number(raw);
      return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  });

  const [hotelSettings, setHotelSettings] = useState<HotelSettings>({
    id: 1,
    hotelName: 'فندق فخر ينبع',
    city: 'ينبع',
    phone: null,
    notes: null,
    updatedAt: '',
  });
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [laundries, setLaundries] = useState<Laundry[]>([]);
  const [items, setItems] = useState<LinenItem[]>([]);
  const [prices, setPrices] = useState<LaundryPrice[]>([]);
  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [nextBatchNumber, setNextBatchNumber] = useState<number>(101);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [laundryPage, setLaundryPage] = useState<LaundryPageKey>('delivery');
  const [deliveryResetSignal, setDeliveryResetSignal] = useState<number>(0);
  const [settingsTab, setSettingsTab] = useState<SettingsTabKey>('hotels');
  const [receivingBatchId, setReceivingBatchId] = useState<number | null>(null);
  const [whatsAppBatch, setWhatsAppBatch] = useState<BatchRecord | null>(null);

  const refreshInFlightRef = useRef(false);
  const str = t(lang);

  useEffect(() => {
    document.documentElement.lang =
      lang === 'ar' ? 'ar-SA-u-nu-latn' : lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-US';
    document.documentElement.dir = isRTL(lang) ? 'rtl' : 'ltr';
    storeLang(lang);
  }, [lang]);

  const handleSelectWorkspace = useCallback((next: WorkspaceKey) => {
    setWorkspace(next);
    setRestaurantSettingsOpen(false);
    if (next === 'restaurant') {
      setRestaurantTab('menu');
    } else if (next === 'laundry') {
      setLaundryPage((curr) => (curr === 'settings' ? 'delivery' : curr));
    }
    try {
      localStorage.setItem(WORKSPACE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goToDeliveryHome = useCallback(() => {
    setLaundryPage('delivery');
    setDeliveryResetSignal((n) => n + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goToRestaurantHome = useCallback(() => {
    setRestaurantSettingsOpen(false);
    setRestaurantTab('menu');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectHotel = useCallback((hotelId: number) => {
    setSelectedHotelId(hotelId);
    try {
      localStorage.setItem(PINNED_HOTEL_STORAGE_KEY, String(hotelId));
    } catch {
      // ignore storage errors
    }
  }, []);

  const clearSessionState = useCallback(() => {
    setAdminSessionToken(null);
    setIsAdminUnlocked(false);
    setDbUser(null);
    setPendingUsersCount(0);
    setHotels([]);
    setLaundries([]);
    setItems([]);
    setPrices([]);
    setBatches([]);
    setLaundryPage('delivery');
    setRestaurantSettingsOpen(false);
    setDataError(null);
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      if (isAdminUnlocked) {
        await api.lockAdmin().catch(() => {});
      }
    } finally {
      clearSessionState();
      await logOut().catch(() => {});
    }
  }, [clearSessionState, isAdminUnlocked]);

  const loadAllData = useCallback(
    async (options?: { silent?: boolean }) => {
      if (refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      const silent = options?.silent ?? false;
      if (!silent) {
        setLoadingData(true);
        setDataError(null);
      }

      try {
        const [boot, allBatches] = await Promise.all([api.bootstrap(), api.getBatches()]);
        setDbUser(boot.user);
        setHotelSettings(boot.hotelSettings);
        setHotels(boot.hotels);
        setLaundries(boot.laundries);
        setItems(boot.items);
        setPrices(boot.prices);
        setNextBatchNumber(boot.nextBatchNumber);
        setPendingUsersCount(isOwnerAdminUser(boot.user) ? (boot.pendingUsersCount ?? 0) : 0);
        setIsAdminUnlocked(Boolean(boot.isAdminSessionUnlocked) && boot.user.role === 'admin');
        setBatches(allBatches);
        setDataError(null);

        setSelectedHotelId((prev) => {
          const activeList = boot.hotels.filter((h) => h.isActive);
          if (prev && activeList.some((h) => h.id === prev)) {
            return prev;
          }
          const firstId = activeList[0]?.id ?? 0;
          if (firstId) {
            try {
              localStorage.setItem(PINNED_HOTEL_STORAGE_KEY, String(firstId));
            } catch {
              // ignore
            }
          }
          return firstId;
        });
      } catch (err) {
        if (!silent) {
          setDataError(err instanceof Error ? err.message : str.loadError);
        }
      } finally {
        refreshInFlightRef.current = false;
        if (!silent) {
          setLoadingData(false);
        }
      }
    },
    [str.loadError],
  );

  const checkAccountStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    setCheckingAccount(true);
    setAuthError(null);
    try {
      const me = await api.me();
      setDbUser(me.user);

      if (me.user.status === 'approved' && me.user.isActive) {
        await loadAllData();
      } else {
        setPendingUsersCount(0);
        setAdminSessionToken(null);
        setIsAdminUnlocked(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setAuthError(str.emailVerifiedRequired);
        await logOut().catch(() => {});
        clearSessionState();
      } else {
        setDataError(err instanceof Error ? err.message : str.loadError);
      }
    } finally {
      setCheckingAccount(false);
    }
  }, [clearSessionState, loadAllData, str.emailVerifiedRequired, str.loadError]);

  // Listen to Firebase Auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        clearSessionState();
      }
    });
    return () => unsubscribe();
  }, [clearSessionState]);

  // Verify account with backend once Firebase user signs in
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    void checkAccountStatus();
  }, [authReady, firebaseUser, checkAccountStatus]);

  // Immediate server-side invalidation listener (disabled/rejected/pending or admin lock expiry)
  useEffect(() => {
    setAuthInvalidationListener((code) => {
      if (code === 'ADMIN_LOCKED') {
        setAdminSessionToken(null);
        setIsAdminUnlocked(false);
        setLaundryPage((curr) => (curr === 'settings' ? 'delivery' : curr));
        setRestaurantSettingsOpen(false);
        return;
      }
      if (code === 'OWNER_ADMIN_REQUIRED') {
        setLaundryPage((curr) => (curr === 'settings' ? 'delivery' : curr));
        setRestaurantSettingsOpen(false);
        return;
      }
      if (
        code === 'ACCOUNT_DISABLED' ||
        code === 'ACCOUNT_REJECTED' ||
        code === 'ACCOUNT_PENDING'
      ) {
        setAdminSessionToken(null);
        setIsAdminUnlocked(false);
        void checkAccountStatus();
      }
    });
    return () => setAuthInvalidationListener(null);
  }, [checkAccountStatus]);

  const isApproved = Boolean(dbUser && dbUser.status === 'approved' && dbUser.isActive);
  const isAdminAccount = Boolean(isApproved && dbUser?.role === 'admin');
  const isOwnerAdmin = isOwnerAdminUser(dbUser);

  // Auto-refresh data silently every 30s and when returning to app tab (without clearing user inputs)
  useEffect(() => {
    if (!isApproved) return;

    const triggerSilentRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void loadAllData({ silent: true });
    };

    const intervalId = window.setInterval(triggerSilentRefresh, AUTO_REFRESH_MS);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSilentRefresh();
      }
    };
    const handleFocus = () => {
      triggerSilentRefresh();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isApproved, loadAllData]);

  // Auto-lock Manager Mode after 5 minutes of inactivity
  const handleLockToWorkerMode = useCallback(() => {
    void api.lockAdmin().catch(() => {});
    setAdminSessionToken(null);
    setIsAdminUnlocked(false);
    setLaundryPage((curr) => (curr === 'settings' ? 'delivery' : curr));
    setRestaurantSettingsOpen(false);
  }, []);

  useEffect(() => {
    if (!isAdminUnlocked) return;

    let timerId = window.setTimeout(() => {
      handleLockToWorkerMode();
    }, MANAGER_IDLE_LOCK_MS);

    const resetIdleTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        handleLockToWorkerMode();
      }, MANAGER_IDLE_LOCK_MS);
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    events.forEach((evt) => window.addEventListener(evt, resetIdleTimer, { passive: true }));

    return () => {
      window.clearTimeout(timerId);
      events.forEach((evt) => window.removeEventListener(evt, resetIdleTimer));
    };
  }, [isAdminUnlocked, handleLockToWorkerMode]);

  const requestOpenSettings = useCallback(
    (tab: SettingsTabKey = 'hotels') => {
      if (!isOwnerAdmin) return;
      if (isAdminUnlocked) {
        setSettingsTab(tab);
        if (workspace === 'restaurant') {
          setRestaurantSettingsOpen(true);
        } else {
          setLaundryPage('settings');
        }
      } else {
        setUnlockIntent('settings');
        setPendingSettingsTab(tab);
        setShowAdminUnlock(true);
      }
    },
    [isOwnerAdmin, isAdminUnlocked, workspace],
  );

  const requestActionUnlock = useCallback(() => {
    if (!isAdminAccount) return;
    setUnlockIntent('action');
    setShowAdminUnlock(true);
  }, [isAdminAccount]);

  const handleAdminUnlocked = useCallback(
    (token: string, adminUser: AppUser) => {
      setAdminSessionToken(token);
      setDbUser(adminUser);
      setIsAdminUnlocked(true);
      setShowAdminUnlock(false);
      if (unlockIntent === 'settings' && isOwnerAdminUser(adminUser)) {
        setSettingsTab(pendingSettingsTab);
        if (workspace === 'restaurant') {
          setRestaurantSettingsOpen(true);
        } else {
          setLaundryPage('settings');
        }
      }
      setUnlockIntent('action');
      void loadAllData({ silent: true });
    },
    [unlockIntent, pendingSettingsTab, loadAllData, workspace],
  );

  const handleBatchCreated = (batch: BatchRecord, nextNum: number) => {
    setBatches((prev) => {
      if (prev.some((b) => b.id === batch.id)) {
        return prev.map((b) => (b.id === batch.id ? batch : b));
      }
      return [batch, ...prev];
    });
    setNextBatchNumber(nextNum);
  };

  const handleBatchUpdated = (updated: BatchRecord) => {
    setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  };

  const handleSaveLaundryPhone = async (laundryId: number, phone: string) => {
    const updated = await api.updateLaundry(laundryId, { phone });
    setLaundries((prev) => prev.map((l) => (l.id === laundryId ? updated : l)));
    setBatches((prev) =>
      prev.map((b) => (b.laundryId === laundryId ? { ...b, laundryPhone: updated.phone } : b)),
    );
    setWhatsAppBatch((prev) =>
      prev && prev.laundryId === laundryId ? { ...prev, laundryPhone: updated.phone } : prev,
    );
  };

  // Gate 1: Waiting for Firebase Auth initialization
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F8FD] p-4">
        <div className="text-sm font-bold text-[#1B4D9E]">{str.loadingApp}</div>
      </div>
    );
  }

  // Gate 2: Not signed in with Google -> LoginScreen with Laundry vs Restaurant selector
  if (!firebaseUser) {
    return (
      <LoginScreen
        lang={lang}
        onChangeLang={setLang}
        selectedWorkspace={workspace}
        onSelectWorkspace={handleSelectWorkspace}
        externalError={authError}
      />
    );
  }

  // Gate 3: Checking account approval with backend
  if ((checkingAccount || loadingData) && !dbUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F8FD] p-4">
        <div className="text-sm font-bold text-[#1B4D9E]">{str.loadingApp}</div>
      </div>
    );
  }

  // Gate 4: Error checking account before user loaded
  if (dataError && !dbUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F8FD] p-4">
        <div className="w-full max-w-md rounded-2xl bg-white border-2 border-[#1B4D9E] p-6 text-center space-y-4">
          <div className="text-base font-bold text-[#C9332B]">{dataError}</div>
          <div className="flex gap-2 justify-center">
            <button
              type="button"
              onClick={() => void checkAccountStatus()}
              className="min-h-[44px] px-5 rounded-xl bg-[#1B4D9E] text-white text-sm font-bold hover:bg-[#153D7E] cursor-pointer"
            >
              {str.retry}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[44px] px-5 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#C9332B] hover:bg-red-50 cursor-pointer"
            >
              {str.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Gate 5: Account is pending, rejected, or disabled
  if (dbUser && (dbUser.status !== 'approved' || !dbUser.isActive)) {
    return (
      <AccountStatusScreen
        lang={lang}
        onChangeLang={setLang}
        user={dbUser}
        onCheckStatus={checkAccountStatus}
        onSignOut={handleSignOut}
      />
    );
  }

  // Approved workspace loading initial bootstrap data
  if (!dbUser || (loadingData && hotels.length === 0 && items.length === 0)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F8FD] p-4">
        <div className="text-sm font-bold text-[#1B4D9E]">{str.loadingApp}</div>
      </div>
    );
  }

  const pinnedHotel = hotels.find((h) => h.id === selectedHotelId) ?? null;
  const pendingReceiveCount = batches.filter(
    (b) => b.status === 'in_laundry' || b.status === 'partially_received',
  ).length;

  const isRestaurant = workspace === 'restaurant';

  const laundryBrandTitle = pinnedHotel
    ? `${str.appSystemName} · ${localizeHotelName(pinnedHotel.name, lang)}`
    : str.appSystemName;

  const activeBrandTitle = isRestaurant ? str.restTitle : laundryBrandTitle;

  // Completely separated Laundry navigation (zero Restaurant items)
  const allLaundryDesktopNav: Array<{
    key: LaundryPageKey;
    label: string;
    adminOnly?: boolean;
    ownerOnly?: boolean;
    badge?: number;
  }> = [
    { key: 'delivery', label: str.navDelivery },
    { key: 'receiving', label: str.navReceiving, badge: pendingReceiveCount },
    { key: 'history', label: str.navHistory },
    { key: 'reports', label: str.navReports, adminOnly: true },
    {
      key: 'settings',
      label: str.navSettings,
      ownerOnly: true,
      badge: isOwnerAdmin && pendingUsersCount > 0 ? pendingUsersCount : undefined,
    },
  ];
  const laundryDesktopNav = allLaundryDesktopNav.filter(
    (item) => (!item.adminOnly || isAdminAccount) && (!item.ownerOnly || isOwnerAdmin),
  );

  const laundryMobileTabs: Array<{
    key: LaundryPageKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = isAdminAccount
    ? [
        { key: 'delivery', label: str.navDelivery, icon: Send },
        { key: 'receiving', label: str.navReceiving, icon: PackageCheck, badge: pendingReceiveCount },
        { key: 'history', label: str.navHistory, icon: ClipboardList },
        { key: 'reports', label: str.navReports, icon: BarChart3 },
      ]
    : [
        { key: 'delivery', label: str.navDelivery, icon: Send },
        { key: 'receiving', label: str.navReceiving, icon: PackageCheck, badge: pendingReceiveCount },
        { key: 'history', label: str.navHistory, icon: ClipboardList },
      ];

  // Completely separated Restaurant navigation (zero Laundry items)
  const restaurantTabs: Array<{
    key: RestaurantSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { key: 'menu', label: str.restTabMenu, icon: BookOpen },
    {
      key: 'serve',
      label: str.restTabServe,
      icon: Send,
      badge: pendingGuestOrdersCount > 0 ? pendingGuestOrdersCount : undefined,
    },
    { key: 'purchases', label: str.restTabPurchases, icon: ShoppingBag },
    { key: 'inventory', label: str.restTabInventory, icon: Package },
  ];

  const isSettingsShown =
    isOwnerAdmin &&
    isAdminUnlocked &&
    (isRestaurant ? restaurantSettingsOpen : laundryPage === 'settings');

  return (
    <div className="min-h-screen bg-[#F4F8FD] text-[#14346B] flex flex-col">
      <OfflineIndicator lang={lang} />

      {/* Desktop Top Navigation Bar */}
      <header className="no-print hidden md:block sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#C4D7F2]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={isRestaurant ? goToRestaurantHome : goToDeliveryHome}
            className="text-base lg:text-lg font-bold text-[#1B4D9E] whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-2"
          >
            {isRestaurant ? (
              <UtensilsCrossed className="w-5 h-5 shrink-0" />
            ) : (
              <Shirt className="w-5 h-5 shrink-0" />
            )}
            <span>{activeBrandTitle}</span>
          </button>

          {/* Department-Specific Desktop Tabs */}
          {isRestaurant ? (
            <nav className="flex items-center gap-5 lg:gap-6 text-sm font-semibold">
              {restaurantTabs.map((tab) => {
                const active = !restaurantSettingsOpen && restaurantTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setRestaurantSettingsOpen(false);
                      setRestaurantTab(tab.key);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`relative py-5 border-b-[2.5px] transition whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? 'border-[#1B4D9E] text-[#1B4D9E] font-bold'
                        : 'border-transparent text-[#4A6691] hover:text-[#1B4D9E]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        lang="en"
                        dir="ltr"
                        className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#C9332B] text-white text-[11px] font-bold font-num inline-flex items-center justify-center"
                      >
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
              {isOwnerAdmin && (
                <button
                  type="button"
                  onClick={() => requestOpenSettings(pendingUsersCount > 0 ? 'users' : 'hotels')}
                  className={`relative py-5 border-b-[2.5px] transition whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                    restaurantSettingsOpen
                      ? 'border-[#1B4D9E] text-[#1B4D9E] font-bold'
                      : 'border-transparent text-[#4A6691] hover:text-[#1B4D9E]'
                  }`}
                >
                  <span>{str.navSettings}</span>
                  {pendingUsersCount > 0 && (
                    <span
                      lang="en"
                      dir="ltr"
                      className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#C9332B] text-white text-[11px] font-bold font-num inline-flex items-center justify-center"
                    >
                      {pendingUsersCount > 99 ? '99+' : pendingUsersCount}
                    </span>
                  )}
                </button>
              )}
            </nav>
          ) : (
            <nav className="flex items-center gap-5 lg:gap-6 text-sm font-semibold">
              {laundryDesktopNav.map((nav) => {
                const active = laundryPage === nav.key;
                return (
                  <button
                    key={nav.key}
                    type="button"
                    onClick={() => {
                      if (nav.key === 'delivery') {
                        goToDeliveryHome();
                      } else if (nav.key === 'settings') {
                        requestOpenSettings(pendingUsersCount > 0 ? 'users' : 'hotels');
                      } else {
                        setLaundryPage(nav.key);
                      }
                    }}
                    className={`relative py-5 border-b-[2.5px] transition whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? 'border-[#1B4D9E] text-[#1B4D9E] font-bold'
                        : 'border-transparent text-[#4A6691] hover:text-[#1B4D9E]'
                    }`}
                  >
                    <span>{nav.label}</span>
                    {nav.badge !== undefined && nav.badge > 0 && (
                      <span
                        lang="en"
                        dir="ltr"
                        className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#C9332B] text-white text-[11px] font-bold font-num inline-flex items-center justify-center"
                      >
                        {nav.badge > 99 ? '99+' : nav.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Right Utilities: Switch Workspace + Language + Sign Out */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectWorkspace(isRestaurant ? 'laundry' : 'restaurant')}
              className="min-h-[36px] px-3 rounded-xl border border-[#C4D7F2] bg-[#EBF3FC] text-[#1B4D9E] hover:bg-[#DCE9FA] text-xs font-bold transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isRestaurant ? (
                <>
                  <Shirt className="w-4 h-4 shrink-0" />
                  <span>{str.switchToLaundry}</span>
                </>
              ) : (
                <>
                  <UtensilsCrossed className="w-4 h-4 shrink-0" />
                  <span>{str.switchToRestaurant}</span>
                </>
              )}
            </button>

            <div
              role="group"
              aria-label="Language"
              className="flex items-center p-0.5 rounded-lg bg-[#EBF3FC] border border-[#C4D7F2]"
            >
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLang(opt.code)}
                    className={`min-h-[34px] px-2.5 rounded-md text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#1B4D9E] text-white'
                        : 'text-[#4A6691] hover:text-[#1B4D9E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {!isRestaurant && (
              <button
                type="button"
                onClick={goToDeliveryHome}
                className="px-3.5 py-2 rounded-xl bg-[#1B4D9E] text-white text-xs font-bold hover:bg-[#153D7E] transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                {str.newInvoiceBtn}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={`${dbUser.name} — ${str.signOut}`}
              aria-label={str.signOut}
              className="min-h-[36px] min-w-[36px] rounded-xl border border-[#C4D7F2] bg-white text-[#4A6691] hover:bg-red-50 hover:text-[#C9332B] hover:border-red-200 transition inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Header (52px) */}
      <header className="no-print md:hidden sticky top-0 z-30 bg-[#1B4D9E] text-white h-[52px] px-3 flex items-center justify-between gap-1.5 shadow-sm">
        <button
          type="button"
          onClick={isRestaurant ? goToRestaurantHome : goToDeliveryHome}
          className="text-sm font-bold truncate whitespace-nowrap min-w-0 flex-1 text-start cursor-pointer"
        >
          {isRestaurant ? str.workspaceRestaurant : laundryBrandTitle}
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectWorkspace(isRestaurant ? 'laundry' : 'restaurant')}
            className="min-h-[30px] px-2 rounded-lg bg-white/15 border border-white/25 text-white hover:bg-white/25 text-[11px] font-bold transition whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer"
          >
            {isRestaurant ? (
              <>
                <Shirt className="w-3.5 h-3.5 shrink-0" />
                <span>{str.switchToLaundry}</span>
              </>
            ) : (
              <>
                <UtensilsCrossed className="w-3.5 h-3.5 shrink-0" />
                <span>{str.switchToRestaurant}</span>
              </>
            )}
          </button>

          <div
            role="group"
            aria-label="Language"
            className="flex items-center p-0.5 rounded-lg bg-white/15 border border-white/25"
          >
            {LANG_OPTIONS.map((opt) => {
              const active = lang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLang(opt.code)}
                  className={`min-h-[28px] px-1.5 rounded-md text-[11px] font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-white text-[#1B4D9E]' : 'text-blue-100 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {isOwnerAdmin && (
            <button
              type="button"
              onClick={() => requestOpenSettings(pendingUsersCount > 0 ? 'users' : 'hotels')}
              aria-label={str.navSettings}
              className={`relative min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition cursor-pointer ${
                isSettingsShown ? 'bg-white/25 text-white' : 'text-blue-100 hover:bg-white/15'
              }`}
            >
              <Settings className="w-4 h-4" />
              {pendingUsersCount > 0 && (
                <span
                  lang="en"
                  dir="ltr"
                  className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C9332B] text-white text-[10px] font-bold font-num flex items-center justify-center border border-white"
                >
                  {pendingUsersCount > 99 ? '99+' : pendingUsersCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleSignOut()}
            aria-label={str.signOut}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-blue-100 hover:bg-white/15 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content — Isolated by Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-24 md:pb-10">
        {isSettingsShown ? (
          <SettingsPage
            lang={lang}
            currentUser={dbUser}
            hotelSettings={hotelSettings}
            hotels={hotels}
            laundries={laundries}
            items={items}
            prices={prices}
            pendingUsersCount={pendingUsersCount}
            initialTab={settingsTab}
            onLockToWorkerMode={handleLockToWorkerMode}
            onSettingsUpdated={(updated) => setHotelSettings(updated)}
            onRefreshAll={() => loadAllData({ silent: true })}
          />
        ) : isRestaurant ? (
          <RestaurantPage
            lang={lang}
            hotelName={hotelSettings.hotelName}
            isAdminAccount={isAdminAccount}
            activeTab={restaurantTab}
            onChangeTab={setRestaurantTab}
            onPendingOrdersChange={setPendingGuestOrdersCount}
          />
        ) : (
          <>
            {laundryPage === 'delivery' && (
              <DeliveryPage
                lang={lang}
                currentUser={dbUser}
                hotels={hotels}
                selectedHotelId={selectedHotelId}
                onSelectHotel={handleSelectHotel}
                items={items}
                prices={prices}
                nextBatchNumber={nextBatchNumber}
                canOpenSettings={isOwnerAdmin}
                resetSignal={deliveryResetSignal}
                onBatchCreated={handleBatchCreated}
                onOpenWhatsApp={(b) => setWhatsAppBatch(b)}
                onGoToSettings={(tab = 'hotels') => requestOpenSettings(tab)}
              />
            )}

            {laundryPage === 'receiving' && (
              <ReceivingPage
                lang={lang}
                batches={batches}
                initialBatchId={receivingBatchId}
                isAdminAccount={isAdminAccount}
                isAdminUnlocked={isAdminUnlocked}
                onRequestUnlock={requestActionUnlock}
                onBatchUpdated={handleBatchUpdated}
                onOpenWhatsApp={(b) => setWhatsAppBatch(b)}
              />
            )}

            {laundryPage === 'history' && (
              <HistoryPage
                lang={lang}
                batches={batches}
                hotels={hotels}
                laundries={laundries}
                isAdminAccount={isAdminAccount}
                isAdminUnlocked={isAdminUnlocked}
                onRequestUnlock={requestActionUnlock}
                onGoToReceiving={(batchId) => {
                  setReceivingBatchId(batchId);
                  setLaundryPage('receiving');
                }}
                onOpenWhatsApp={(b) => setWhatsAppBatch(b)}
                onBatchUpdated={handleBatchUpdated}
              />
            )}

            {laundryPage === 'reports' && isAdminAccount && (
              <ReportsPage lang={lang} hotels={hotels} laundries={laundries} />
            )}
          </>
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar — Completely Separated per Department */}
      <nav
        aria-label={isRestaurant ? str.workspaceRestaurant : str.workspaceLaundry}
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#C4D7F2] pb-safe"
      >
        {isRestaurant ? (
          <div className="grid grid-cols-4 items-center h-[60px]">
            {restaurantTabs.map((tab) => {
              const Icon = tab.icon;
              const active = !restaurantSettingsOpen && restaurantTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setRestaurantSettingsOpen(false);
                    setRestaurantTab(tab.key);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition cursor-pointer px-1 ${
                    active ? 'text-[#1B4D9E] font-bold' : 'text-[#6E8AB3] font-medium'
                  }`}
                >
                  <div className="relative">
                    <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : 'stroke-[1.9]'}`} />
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        lang="en"
                        dir="ltr"
                        className="absolute -top-1.5 -left-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C9332B] text-white text-[10px] font-bold font-num flex items-center justify-center"
                      >
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] leading-tight whitespace-nowrap truncate max-w-full">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            className={`grid ${
              laundryMobileTabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
            } items-center h-[60px]`}
          >
            {laundryMobileTabs.map((tab) => {
              const Icon = tab.icon;
              const active = laundryPage === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    if (tab.key === 'delivery') {
                      goToDeliveryHome();
                    } else {
                      setLaundryPage(tab.key);
                    }
                  }}
                  className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
                    active ? 'text-[#1B4D9E] font-bold' : 'text-[#6E8AB3] font-medium'
                  }`}
                >
                  <div className="relative">
                    <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : 'stroke-[1.9]'}`} />
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span
                        lang="en"
                        dir="ltr"
                        className="absolute -top-1.5 -left-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C9332B] text-white text-[10px] font-bold font-num flex items-center justify-center"
                      >
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] leading-tight whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </nav>

      {/* Manager Passcode Modal (Only for approved Admin accounts) */}
      {isAdminAccount && (
        <AdminUnlockModal
          lang={lang}
          open={showAdminUnlock}
          onClose={() => setShowAdminUnlock(false)}
          onUnlocked={handleAdminUnlocked}
        />
      )}

      {/* Global WhatsApp Modal (UI localized, WhatsApp message ALWAYS Arabic) */}
      <WhatsAppModal
        lang={lang}
        batch={whatsAppBatch}
        hotelName={whatsAppBatch?.hotelName || hotelSettings.hotelName}
        isAdmin={isOwnerAdmin && isAdminUnlocked}
        onClose={() => setWhatsAppBatch(null)}
        onSent={() => {
          setWhatsAppBatch(null);
          goToDeliveryHome();
        }}
        onSavePhone={isOwnerAdmin && isAdminUnlocked ? handleSaveLaundryPhone : undefined}
      />
    </div>
  );
}
