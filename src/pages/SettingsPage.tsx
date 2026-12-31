import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building,
  Check,
  CheckCircle2,
  Clock,
  DoorOpen,
  Edit3,
  KeyRound,
  Lock,
  Phone,
  Plus,
  Save,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type {
  AppUser,
  Hotel,
  HotelSettings,
  Laundry,
  LaundryPrice,
  LinenItem,
  UserRole,
} from '../types';
import { api } from '../lib/api';
import { formatDateTimeShort, isValidSaudiMobile, toEnglishDigits } from '../lib/format';
import {
  isRTL,
  localizeHotelName,
  localizeLaundryName,
  localizeUserStatus,
  t,
  type AppLang,
} from '../lib/i18n';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LaundriesPricesPage } from './LaundriesPricesPage';

export type SettingsTabKey = 'hotels' | 'laundries_prices' | 'users' | 'general';

interface SettingsPageProps {
  lang: AppLang;
  currentUser: AppUser;
  hotelSettings: HotelSettings;
  hotels: Hotel[];
  laundries: Laundry[];
  items: LinenItem[];
  prices: LaundryPrice[];
  pendingUsersCount: number;
  initialTab?: SettingsTabKey;
  onLockToWorkerMode: () => void;
  onSettingsUpdated: (settings: HotelSettings) => void;
  onRefreshAll: () => Promise<void>;
}

interface UserAccessDraft {
  role: UserRole;
  allowedHotelIds: number[];
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  lang,
  currentUser,
  hotelSettings,
  hotels,
  laundries,
  items,
  prices,
  pendingUsersCount,
  initialTab = 'hotels',
  onLockToWorkerMode,
  onSettingsUpdated,
  onRefreshAll,
}) => {
  const isOwnerAccount = Boolean(
    currentUser.isOwnerAdmin &&
      currentUser.email.trim().toLowerCase() === 'fakheryanbu@gmail.com',
  );
  const str = t(lang);
  const rtl = isRTL(lang);
  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Add/Edit Hotel form
  const [editingHotel, setEditingHotel] = useState<Hotel | null>(null);
  const [newHotelName, setNewHotelName] = useState('');
  const [newHotelPhone, setNewHotelPhone] = useState('');
  const [newHotelLaundryId, setNewHotelLaundryId] = useState<string>('');
  const [newHotelRooms, setNewHotelRooms] = useState<string[]>([]);
  const [roomInputText, setRoomInputText] = useState('');
  const [roomRangeStart, setRoomRangeStart] = useState('');
  const [roomRangeEnd, setRoomRangeEnd] = useState('');
  const [savingHotelItem, setSavingHotelItem] = useState(false);
  const [updatingHotelId, setUpdatingHotelId] = useState<number | null>(null);
  const [deleteHotelTarget, setDeleteHotelTarget] = useState<Hotel | null>(null);
  const [deletingHotel, setDeletingHotel] = useState(false);

  const parseRoomTokens = useCallback((rawText: string): string[] => {
    const normalized = toEnglishDigits(rawText);
    const parts = normalized.split(/[\s,،;؛\n\r]+/);
    const out: string[] = [];
    for (const part of parts) {
      const token = part.trim();
      if (!token) continue;
      const rangeMatch = /^(\d{1,5})-(\d{1,5})$/.exec(token);
      if (rangeMatch) {
        const start = Number(rangeMatch[1]);
        const end = Number(rangeMatch[2]);
        const low = Math.min(start, end);
        const high = Math.max(start, end);
        if (high - low <= 300) {
          for (let n = low; n <= high; n += 1) {
            out.push(String(n));
          }
          continue;
        }
      }
      out.push(token.slice(0, 20));
    }
    return out;
  }, []);

  const mergeRoomNumbers = useCallback((existing: string[], incoming: string[]): string[] => {
    const unique = new Set<string>(existing);
    for (const r of incoming) {
      if (r && unique.size < 500) unique.add(r);
    }
    return Array.from(unique).sort((a, b) =>
      a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }),
    );
  }, []);

  const handleAddRoomsFromInput = useCallback(() => {
    const tokens = parseRoomTokens(roomInputText);
    if (tokens.length === 0) return;
    setNewHotelRooms((prev) => mergeRoomNumbers(prev, tokens));
    setRoomInputText('');
  }, [mergeRoomNumbers, parseRoomTokens, roomInputText]);

  const handleAddRoomsFromRange = useCallback(() => {
    const startStr = toEnglishDigits(roomRangeStart).replace(/[^\d]/g, '');
    const endStr = toEnglishDigits(roomRangeEnd).replace(/[^\d]/g, '');
    if (!startStr || !endStr) return;
    const start = Number(startStr);
    const end = Number(endStr);
    const low = Math.min(start, end);
    const high = Math.max(start, end);
    if (high - low > 300) return;
    const generated: string[] = [];
    for (let n = low; n <= high; n += 1) {
      generated.push(String(n));
    }
    setNewHotelRooms((prev) => mergeRoomNumbers(prev, generated));
    setRoomRangeStart('');
    setRoomRangeEnd('');
  }, [mergeRoomNumbers, roomRangeEnd, roomRangeStart]);

  // Hotel group settings form
  const [hotelName, setHotelName] = useState(hotelSettings.hotelName);
  const [city, setCity] = useState(hotelSettings.city);
  const [phone, setPhone] = useState(hotelSettings.phone ?? '');
  const [notes, setNotes] = useState(hotelSettings.notes ?? '');
  const [savingHotelSettings, setSavingHotelSettings] = useState(false);

  // Change Manager Passcode form
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [changingPasscode, setChangingPasscode] = useState(false);

  // Access Requests & Users
  const [usersList, setUsersList] = useState<AppUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userDrafts, setUserDrafts] = useState<Record<number, UserAccessDraft>>({});
  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setHotelName(hotelSettings.hotelName);
    setCity(hotelSettings.city);
    setPhone(hotelSettings.phone ?? '');
    setNotes(hotelSettings.notes ?? '');
  }, [hotelSettings]);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const list = await api.getUsers();
      setUsersList(list);
      const drafts: Record<number, UserAccessDraft> = {};
      for (const u of list) {
        drafts[u.id] = {
          role: u.role,
          allowedHotelIds: u.allowedHotelIds ?? [],
        };
      }
      setUserDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.loadError);
    } finally {
      setLoadingUsers(false);
    }
  }, [str.loadError]);

  useEffect(() => {
    if (activeTab === 'users' && isOwnerAccount) {
      void loadUsers();
    }
  }, [activeTab, isOwnerAccount, loadUsers]);

  const { pendingUsers, approvedUsers, inactiveUsers, legacyUsers } = useMemo(() => {
    const pending: AppUser[] = [];
    const approved: AppUser[] = [];
    const inactive: AppUser[] = [];
    const legacy: AppUser[] = [];

    for (const u of usersList) {
      if (u.email.toLowerCase().endsWith('@fakhryanbu.local')) {
        legacy.push(u);
      } else if (u.status === 'pending') {
        pending.push(u);
      } else if (u.status === 'approved' && u.isActive) {
        approved.push(u);
      } else {
        inactive.push(u);
      }
    }
    return {
      pendingUsers: pending,
      approvedUsers: approved,
      inactiveUsers: inactive,
      legacyUsers: legacy,
    };
  }, [usersList]);

  const livePendingCount =
    activeTab === 'users' && !loadingUsers ? pendingUsers.length : pendingUsersCount;

  const updateUserDraft = (userId: number, patch: Partial<UserAccessDraft>) => {
    setUserDrafts((prev) => {
      const curr = prev[userId] ?? { role: 'worker', allowedHotelIds: [] };
      return { ...prev, [userId]: { ...curr, ...patch } };
    });
  };

  const toggleDraftHotel = (userId: number, hotelId: number) => {
    setUserDrafts((prev) => {
      const curr = prev[userId] ?? { role: 'worker', allowedHotelIds: [] };
      const exists = curr.allowedHotelIds.includes(hotelId);
      const nextIds = exists
        ? curr.allowedHotelIds.filter((id) => id !== hotelId)
        : [...curr.allowedHotelIds, hotelId];
      return { ...prev, [userId]: { ...curr, allowedHotelIds: nextIds } };
    });
  };

  const handleApproveUser = async (u: AppUser) => {
    setError(null);
    setNotice(null);
    const draft = userDrafts[u.id] ?? { role: 'worker', allowedHotelIds: [] };
    if (draft.role === 'worker' && draft.allowedHotelIds.length === 0) {
      setError(`${u.name}: ${str.selectAtLeastOneHotel}`);
      return;
    }

    setBusyUserId(u.id);
    try {
      await api.approveUser(u.id, {
        role: draft.role,
        allowedHotelIds: draft.role === 'admin' ? [] : draft.allowedHotelIds,
      });
      await Promise.all([loadUsers(), onRefreshAll()]);
      setNotice(str.userUpdatedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRejectUser = async (u: AppUser) => {
    setError(null);
    setNotice(null);
    setBusyUserId(u.id);
    try {
      await api.rejectUser(u.id);
      await Promise.all([loadUsers(), onRefreshAll()]);
      setNotice(str.userUpdatedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSaveUserAccess = async (u: AppUser) => {
    setError(null);
    setNotice(null);
    const draft = userDrafts[u.id] ?? { role: u.role, allowedHotelIds: u.allowedHotelIds };
    if (draft.role === 'worker' && draft.allowedHotelIds.length === 0) {
      setError(`${u.name}: ${str.selectAtLeastOneHotel}`);
      return;
    }

    setBusyUserId(u.id);
    try {
      await api.updateUser(u.id, {
        role: draft.role,
        allowedHotelIds: draft.role === 'admin' ? [] : draft.allowedHotelIds,
      });
      await Promise.all([loadUsers(), onRefreshAll()]);
      setNotice(str.userUpdatedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleDisableUser = async (u: AppUser, nextStatus: 'disabled' | 'approved') => {
    setError(null);
    setNotice(null);
    setBusyUserId(u.id);
    try {
      await api.updateUser(u.id, { status: nextStatus });
      await Promise.all([loadUsers(), onRefreshAll()]);
      setNotice(str.userUpdatedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleAssignLaundryToHotel = async (hotel: Hotel, nextLaundryIdStr: string) => {
    setError(null);
    setNotice(null);
    setUpdatingHotelId(hotel.id);
    try {
      const lid = nextLaundryIdStr === '' ? null : Number(nextLaundryIdStr);
      await api.updateHotel(hotel.id, { laundryId: lid });
      await onRefreshAll();
      setNotice(`${localizeHotelName(hotel.name, lang)}: ${str.saveChanges}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setUpdatingHotelId(null);
    }
  };

  const handleSaveHotelEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!newHotelName.trim()) return;

    const cleanedPhone = toEnglishDigits(newHotelPhone).trim();
    if (cleanedPhone && !isValidSaudiMobile(cleanedPhone)) {
      setError(str.saudiMobileError);
      return;
    }

    const lid = newHotelLaundryId === '' ? null : Number(newHotelLaundryId);
    const pendingTokens = parseRoomTokens(roomInputText);
    const finalRooms = pendingTokens.length > 0
      ? mergeRoomNumbers(newHotelRooms, pendingTokens)
      : newHotelRooms;

    setSavingHotelItem(true);
    try {
      if (editingHotel) {
        await api.updateHotel(editingHotel.id, {
          name: newHotelName.trim(),
          phone: cleanedPhone || null,
          roomNumbers: finalRooms,
          laundryId: lid,
        });
      } else {
        await api.createHotel({
          name: newHotelName.trim(),
          phone: cleanedPhone || null,
          roomNumbers: finalRooms,
          laundryId: lid,
        });
      }
      setEditingHotel(null);
      setNewHotelName('');
      setNewHotelPhone('');
      setNewHotelLaundryId('');
      setNewHotelRooms([]);
      setRoomInputText('');
      setRoomRangeStart('');
      setRoomRangeEnd('');
      await onRefreshAll();
      setNotice(str.saveChanges);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingHotelItem(false);
    }
  };

  const handleDeleteHotel = async () => {
    if (!deleteHotelTarget) return;
    setDeletingHotel(true);
    setError(null);
    try {
      await api.deleteHotel(deleteHotelTarget.id);
      setDeleteHotelTarget(null);
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
      setDeleteHotelTarget(null);
    } finally {
      setDeletingHotel(false);
    }
  };

  const handleSaveHotelSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingHotelSettings(true);
    try {
      const updated = await api.updateHotelSettings({
        hotelName: hotelName.trim(),
        city: city.trim(),
        phone: toEnglishDigits(phone).trim(),
        notes: notes.trim(),
      });
      onSettingsUpdated(updated);
      setNotice(str.saveChanges);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingHotelSettings(false);
    }
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cur = toEnglishDigits(currentPasscode).trim();
    const next = toEnglishDigits(newPasscode).trim();
    const conf = toEnglishDigits(confirmPasscode).trim();

    if (next.length < 3) {
      setError(str.errPasscodeShort);
      return;
    }
    if (next !== conf) {
      setError(str.errPasscodeMismatch);
      return;
    }

    setChangingPasscode(true);
    try {
      await api.updateAdminPasscode(cur, next);
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setNotice(str.passcodeChangedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setChangingPasscode(false);
    }
  };

  if (!isOwnerAccount) {
    return null;
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1B4D9E]">{str.settingsTitle}</h1>
          <p className="mt-0.5 text-sm text-[#4A6691]">{str.settingsSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={onLockToWorkerMode}
          className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#C4D7F2] bg-white px-3.5 py-2 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] hover:border-[#1B4D9E] transition cursor-pointer whitespace-nowrap"
        >
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{str.adminLockReturnWorker}</span>
        </button>
      </div>

      {/* Settings Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EBF3FC] border border-[#C4D7F2] rounded-xl w-fit">
        <button
          type="button"
          onClick={() => {
            setActiveTab('hotels');
            setError(null);
            setNotice(null);
          }}
          className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
            activeTab === 'hotels'
              ? 'bg-[#1B4D9E] text-white shadow-xs'
              : 'text-[#4A6691] hover:text-[#1B4D9E]'
          }`}
        >
          <Building className="w-3.5 h-3.5" />
          <span>{str.tabHotelsAssign}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('laundries_prices');
            setError(null);
            setNotice(null);
          }}
          className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
            activeTab === 'laundries_prices'
              ? 'bg-[#1B4D9E] text-white shadow-xs'
              : 'text-[#4A6691] hover:text-[#1B4D9E]'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          <span>{str.tabLaundriesPrices}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('users');
            setError(null);
            setNotice(null);
          }}
          className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
            activeTab === 'users'
              ? 'bg-[#1B4D9E] text-white shadow-xs'
              : 'text-[#4A6691] hover:text-[#1B4D9E]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>{str.tabAccessUsers}</span>
          {livePendingCount > 0 && (
            <span
              lang="en"
              dir="ltr"
              className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#C9332B] text-white text-[11px] font-bold font-num inline-flex items-center justify-center"
            >
              {livePendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('general');
            setError(null);
            setNotice(null);
          }}
          className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
            activeTab === 'general'
              ? 'bg-[#1B4D9E] text-white shadow-xs'
              : 'text-[#4A6691] hover:text-[#1B4D9E]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{str.tabGeneral}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-300 p-3.5 flex items-center gap-2.5 text-sm font-medium text-red-800">
          <AlertCircle className="w-5 h-5 text-[#C9332B] shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-center gap-2.5 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB 1: HOTELS & LAUNDRY ASSIGNMENT */}
      {activeTab === 'hotels' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="text-sm font-bold text-[#1B4D9E]">
              {str.assignLaundryListTitle}{' '}
              <span lang="en" dir="ltr" className="font-num">
                ({hotels.length})
              </span>
            </div>

            {hotels.map((hotel) => {
              const hasInvalidPhone = Boolean(hotel.phone && !isValidSaudiMobile(hotel.phone));
              return (
                <div
                  key={hotel.id}
                  className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-base font-bold text-[#14346B]">
                      {localizeHotelName(hotel.name, lang)}
                    </div>
                    <div className="mt-0.5 text-xs text-[#4A6691]">
                      {hotel.laundryName
                        ? `${str.currentLaundryPrefix} ${localizeLaundryName(hotel.laundryName, lang)}`
                        : str.noLaundryYet}
                    </div>
                    {hotel.phone && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4D9E]">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span lang="en" dir="ltr" className="font-num">
                            {toEnglishDigits(hotel.phone)}
                          </span>
                        </span>
                        {hasInvalidPhone && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>{str.incompletePhoneWarning}</span>
                          </span>
                        )}
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#EBF3FC] border border-[#C4D7F2] px-2 py-0.5 text-[11px] font-bold text-[#1B4D9E]">
                        <DoorOpen className="w-3 h-3 shrink-0" />
                        {hotel.roomNumbers && hotel.roomNumbers.length > 0 ? (
                          <span>
                            <span lang="en" dir="ltr" className="font-num">
                              {hotel.roomNumbers.length}
                            </span>{' '}
                            {str.hotelRoomsCountSuffix}
                          </span>
                        ) : (
                          <span className="text-[#4A6691] font-medium">{str.hotelRoomsNotAdded}</span>
                        )}
                      </span>
                      {hotel.roomNumbers &&
                        hotel.roomNumbers.slice(0, 8).map((rm) => (
                          <span
                            key={rm}
                            lang="en"
                            dir="ltr"
                            className="rounded-md bg-[#F4F8FD] border border-[#DCE8F8] px-1.5 py-0.5 text-[11px] font-bold font-num text-[#14346B]"
                          >
                            {rm}
                          </span>
                        ))}
                      {hotel.roomNumbers && hotel.roomNumbers.length > 8 && (
                        <span
                          lang="en"
                          dir="ltr"
                          className="rounded-md bg-[#F4F8FD] border border-[#DCE8F8] px-1.5 py-0.5 text-[11px] font-bold font-num text-[#4A6691]"
                        >
                          +{hotel.roomNumbers.length - 8}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={hotel.laundryId ? String(hotel.laundryId) : ''}
                      disabled={updatingHotelId === hotel.id}
                      onChange={(e) => void handleAssignLaundryToHotel(hotel, e.target.value)}
                      className="min-h-[42px] flex-1 sm:flex-none sm:w-52 rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm font-bold text-[#14346B] focus:border-[#1B4D9E] focus:outline-none disabled:opacity-50"
                    >
                      <option value="">{str.noLaundryOption}</option>
                      {laundries.map((l) => (
                        <option key={l.id} value={String(l.id)}>
                          {localizeLaundryName(l.name, lang)}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingHotel(hotel);
                        setNewHotelName(hotel.name);
                        setNewHotelPhone(hotel.phone ?? '');
                        setNewHotelLaundryId(hotel.laundryId ? String(hotel.laundryId) : '');
                        setNewHotelRooms(hotel.roomNumbers ?? []);
                        setRoomInputText('');
                        setRoomRangeStart('');
                        setRoomRangeEnd('');
                        setError(null);
                      }}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-[#9AB6E0] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer"
                      aria-label={str.editLabel}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteHotelTarget(hotel)}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-red-200 bg-white text-[#C9332B] hover:bg-red-50 cursor-pointer"
                      aria-label={str.deleteLabel}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleSaveHotelEntity}
            className="lg:col-span-5 rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1B4D9E]">
                {editingHotel ? str.editHotelTitle : str.addHotelTitle}
              </h2>
              {editingHotel && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingHotel(null);
                    setNewHotelName('');
                    setNewHotelPhone('');
                    setNewHotelLaundryId('');
                    setNewHotelRooms([]);
                    setRoomInputText('');
                    setRoomRangeStart('');
                    setRoomRangeEnd('');
                  }}
                  className="text-xs font-bold text-[#4A6691] hover:text-[#1B4D9E] cursor-pointer"
                >
                  {str.cancelEdit}
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                {str.hotelNameInput}
              </label>
              <input
                type="text"
                required
                value={newHotelName}
                onChange={(e) => setNewHotelName(e.target.value)}
                placeholder={str.hotelNamePlaceholder}
                className="w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                {str.hotelPhoneInput}
              </label>
              <input
                type="tel"
                lang="en"
                dir="ltr"
                value={newHotelPhone}
                onChange={(e) => {
                  setNewHotelPhone(toEnglishDigits(e.target.value));
                  setError(null);
                }}
                placeholder={str.hotelPhonePlaceholder}
                className={`w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm font-num ${
                  rtl ? 'text-right' : 'text-left'
                } text-[#14346B] focus:border-[#1B4D9E] focus:outline-none`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                {str.assignedLaundryInput}
              </label>
              <select
                value={newHotelLaundryId}
                onChange={(e) => setNewHotelLaundryId(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-[#9AB6E0] bg-white px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
              >
                <option value="">{str.chooseLaundryOption}</option>
                {laundries.map((l) => (
                  <option key={l.id} value={String(l.id)}>
                    {localizeLaundryName(l.name, lang)}
                  </option>
                ))}
              </select>
            </div>

            {/* Room Numbers Editor */}
            <div className="rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B4D9E]">
                  <DoorOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>{str.hotelRoomsLabel}</span>
                </label>
                {newHotelRooms.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[#14346B]">
                      {str.hotelRoomsTotalLabel}{' '}
                      <span lang="en" dir="ltr" className="font-num text-[#1B4D9E]">
                        {newHotelRooms.length}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewHotelRooms([])}
                      className="text-[11px] font-bold text-[#C9332B] hover:underline cursor-pointer"
                    >
                      {str.hotelRoomsClearAll}
                    </button>
                  </div>
                )}
              </div>

              {/* Single / Comma / Range text input */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  lang="en"
                  dir="ltr"
                  value={roomInputText}
                  onChange={(e) => setRoomInputText(toEnglishDigits(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddRoomsFromInput();
                    }
                  }}
                  placeholder={str.hotelRoomsPlaceholder}
                  className={`flex-1 min-w-0 min-h-[42px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm font-num ${
                    rtl ? 'text-right' : 'text-left'
                  } text-[#14346B] placeholder:text-[#8AA4CC] focus:border-[#1B4D9E] focus:outline-none`}
                />
                <button
                  type="button"
                  onClick={handleAddRoomsFromInput}
                  disabled={!roomInputText.trim()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#1B4D9E] text-white text-xs font-bold hover:bg-[#153D7E] disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{str.hotelRoomsAddBtn}</span>
                </button>
              </div>

              {/* Quick Range Generator */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#DCE8F8]">
                <span className="text-[11px] font-semibold text-[#4A6691] whitespace-nowrap">
                  {str.hotelRoomsRangeLabel}
                </span>
                <input
                  type="text"
                  lang="en"
                  dir="ltr"
                  inputMode="numeric"
                  value={roomRangeStart}
                  onChange={(e) =>
                    setRoomRangeStart(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                  }
                  placeholder={str.hotelRoomsFrom}
                  className="w-20 min-h-[36px] rounded-lg border border-[#9AB6E0] bg-white px-2 text-xs font-bold font-num text-center text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
                <span className="text-xs font-bold text-[#4A6691]">–</span>
                <input
                  type="text"
                  lang="en"
                  dir="ltr"
                  inputMode="numeric"
                  value={roomRangeEnd}
                  onChange={(e) =>
                    setRoomRangeEnd(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                  }
                  placeholder={str.hotelRoomsTo}
                  className="w-20 min-h-[36px] rounded-lg border border-[#9AB6E0] bg-white px-2 text-xs font-bold font-num text-center text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddRoomsFromRange}
                  disabled={!roomRangeStart || !roomRangeEnd}
                  className="min-h-[36px] px-3 rounded-lg border border-[#1B4D9E] bg-white text-[#1B4D9E] text-xs font-bold hover:bg-[#EBF3FC] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  {str.hotelRoomsAddRangeBtn}
                </button>
              </div>

              {/* Added Rooms Chips */}
              {newHotelRooms.length === 0 ? (
                <p className="text-[11px] text-[#4A6691] leading-relaxed">
                  {str.hotelRoomsEmptyHint}
                </p>
              ) : (
                <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1.5 pt-1">
                  {newHotelRooms.map((room) => (
                    <span
                      key={room}
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-[#9AB6E0] px-2 py-1 text-xs font-bold text-[#14346B]"
                    >
                      <span lang="en" dir="ltr" className="font-num">
                        {room}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setNewHotelRooms((prev) => prev.filter((r) => r !== room))
                        }
                        aria-label={`${str.deleteLabel} ${room}`}
                        className="text-[#6E8AB3] hover:text-[#C9332B] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={savingHotelItem}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {savingHotelItem
                  ? str.saving
                  : editingHotel
                    ? str.saveHotelEdits
                    : str.addHotelBtn}
              </span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: LAUNDRIES, ITEMS & PRICES */}
      {activeTab === 'laundries_prices' && (
        <LaundriesPricesPage
          lang={lang}
          laundries={laundries}
          items={items}
          prices={prices}
          isAdmin={true}
          onRefresh={onRefreshAll}
        />
      )}

      {/* TAB 3: ACCESS REQUESTS & USERS */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          {loadingUsers ? (
            <div className="rounded-2xl bg-white border border-[#C4D7F2] p-8 text-center text-sm text-[#4A6691]">
              {str.loadingList}
            </div>
          ) : (
            <>
              {/* Section 1: Pending Access Requests */}
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1B4D9E]">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>{str.pendingRequestsTitle}</span>
                  <span lang="en" dir="ltr" className="font-num">
                    ({pendingUsers.length})
                  </span>
                </div>

                {pendingUsers.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-[#C4D7F2] p-5 text-sm text-[#4A6691]">
                    {str.pendingRequestsEmpty}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pendingUsers.map((u) => {
                      const draft = userDrafts[u.id] ?? { role: 'worker', allowedHotelIds: [] };
                      const busy = busyUserId === u.id;
                      return (
                        <div
                          key={u.id}
                          className="rounded-2xl bg-white border-2 border-amber-300 shadow-xs p-4 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="text-base font-bold text-[#14346B]">{u.name}</div>
                              <div dir="ltr" lang="en" className="text-xs font-num text-[#4A6691]">
                                {u.email}
                              </div>
                              <div className="mt-1 text-xs text-amber-800 font-semibold">
                                {str.requestDateLabel}:{' '}
                                <span lang="en" dir="ltr" className="font-num">
                                  {formatDateTimeShort(u.requestedAt || u.createdAt)}
                                </span>
                              </div>
                            </div>

                            <select
                              value={draft.role}
                              disabled={busy}
                              onChange={(e) =>
                                updateUserDraft(u.id, { role: e.target.value as UserRole })
                              }
                              className="min-h-[40px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-xs font-bold text-[#14346B]"
                            >
                              <option value="worker">{str.workerRole}</option>
                              <option value="admin">{str.adminRole}</option>
                            </select>
                          </div>

                          {/* Allowed Hotels Picker */}
                          <div className="rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] p-3 space-y-2">
                            <div className="text-xs font-bold text-[#1B4D9E]">
                              {str.allowedHotelsLabel}
                            </div>
                            {draft.role === 'admin' ? (
                              <div className="text-xs text-[#4A6691]">{str.allHotelsAccessHint}</div>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                {hotels.map((h) => {
                                  const checked = draft.allowedHotelIds.includes(h.id);
                                  return (
                                    <label
                                      key={h.id}
                                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                                        checked
                                          ? 'bg-[#1B4D9E] text-white border-[#1B4D9E]'
                                          : 'bg-white text-[#14346B] border-[#C4D7F2] hover:border-[#1B4D9E]'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={busy}
                                        onChange={() => toggleDraftHotel(u.id, h.id)}
                                        className="sr-only"
                                      />
                                      {checked && <Check className="w-3.5 h-3.5" />}
                                      <span>{localizeHotelName(h.name, lang)}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleApproveUser(u)}
                              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                            >
                              <UserCheck className="w-4 h-4" />
                              <span>{busy ? str.processing : str.approveBtn}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRejectUser(u)}
                              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-bold text-[#C9332B] hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                              <span>{str.rejectBtn}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Section 2: Approved Users */}
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1B4D9E]">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>{str.approvedUsersTitle}</span>
                  <span lang="en" dir="ltr" className="font-num">
                    ({approvedUsers.length})
                  </span>
                </div>

                <div className="space-y-3">
                  {approvedUsers.map((u) => {
                    const draft = userDrafts[u.id] ?? {
                      role: u.role,
                      allowedHotelIds: u.allowedHotelIds ?? [],
                    };
                    const busy = busyUserId === u.id;
                    const isOwner = Boolean(u.isOwnerAdmin);

                    return (
                      <div
                        key={u.id}
                        className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-bold text-[#14346B]">{u.name}</span>
                              {isOwner && (
                                <span className="rounded-md bg-[#1B4D9E] text-white px-2 py-0.5 text-[11px] font-bold">
                                  {str.ownerAdminBadge}
                                </span>
                              )}
                            </div>
                            <div dir="ltr" lang="en" className="text-xs font-num text-[#4A6691]">
                              {u.email}
                            </div>
                            {isOwner && (
                              <div className="mt-1 text-[11px] text-[#4A6691]">
                                {str.ownerProtectedHint}
                              </div>
                            )}
                          </div>

                          {!isOwner && (
                            <select
                              value={draft.role}
                              disabled={busy}
                              onChange={(e) =>
                                updateUserDraft(u.id, { role: e.target.value as UserRole })
                              }
                              className="min-h-[40px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-xs font-bold text-[#14346B]"
                            >
                              <option value="worker">{str.workerRole}</option>
                              <option value="admin">{str.adminRole}</option>
                            </select>
                          )}
                        </div>

                        {!isOwner && (
                          <>
                            <div className="rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] p-3 space-y-2">
                              <div className="text-xs font-bold text-[#1B4D9E]">
                                {str.allowedHotelsLabel}
                              </div>
                              {draft.role === 'admin' ? (
                                <div className="text-xs text-[#4A6691]">
                                  {str.allHotelsAccessHint}
                                </div>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  {hotels.map((h) => {
                                    const checked = draft.allowedHotelIds.includes(h.id);
                                    return (
                                      <label
                                        key={h.id}
                                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                                          checked
                                            ? 'bg-[#1B4D9E] text-white border-[#1B4D9E]'
                                            : 'bg-white text-[#14346B] border-[#C4D7F2] hover:border-[#1B4D9E]'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          disabled={busy}
                                          onChange={() => toggleDraftHotel(u.id, h.id)}
                                          className="sr-only"
                                        />
                                        {checked && <Check className="w-3.5 h-3.5" />}
                                        <span>{localizeHotelName(h.name, lang)}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSaveUserAccess(u)}
                                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1B4D9E] px-4 py-2 text-xs font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>{busy ? str.saving : str.saveUserAccessBtn}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleDisableUser(u, 'disabled')}
                                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-bold text-[#C9332B] hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>{str.disableUserBtn}</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Section 3: Disabled or Rejected Accounts */}
              {inactiveUsers.length > 0 && (
                <section className="space-y-3">
                  <div className="text-sm font-bold text-[#4A6691]">
                    {str.rejectedDisabledUsersTitle}{' '}
                    <span lang="en" dir="ltr" className="font-num">
                      ({inactiveUsers.length})
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {inactiveUsers.map((u) => {
                      const busy = busyUserId === u.id;
                      return (
                        <div
                          key={u.id}
                          className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#14346B]">{u.name}</span>
                              <span className="rounded-md bg-slate-200 text-slate-700 px-2 py-0.5 text-[11px] font-bold">
                                {localizeUserStatus(u.status, lang)}
                              </span>
                            </div>
                            <div dir="ltr" lang="en" className="text-xs font-num text-[#4A6691]">
                              {u.email}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleDisableUser(u, 'approved')}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>{str.enableUserBtn}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Section 4: Legacy Staff Names (History Only, No Login) */}
              {legacyUsers.length > 0 && (
                <section className="rounded-2xl bg-[#F4F8FD] border border-[#C4D7F2] p-4 space-y-2">
                  <div className="text-xs font-bold text-[#1B4D9E]">{str.legacyStaffTitle}</div>
                  <p className="text-xs text-[#4A6691]">{str.legacyStaffNote}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {legacyUsers.map((u) => (
                      <span
                        key={u.id}
                        className="rounded-lg bg-white border border-[#C4D7F2] px-3 py-1 text-xs font-semibold text-[#4A6691]"
                      >
                        {u.name}
                      </span>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 4: GENERAL, CHANGE PASSCODE, AUTO-LOCK & PWA */}
      {activeTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#1B4D9E]">{str.modeCardTitle}</h2>
                <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  {str.adminActiveBadge}
                </span>
              </div>

              <div className="text-xs text-[#4A6691] leading-relaxed">{str.autoLockNotice}</div>

              <button
                type="button"
                onClick={onLockToWorkerMode}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#1B4D9E] bg-white px-4 py-2.5 text-sm font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] transition cursor-pointer"
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>{str.adminLockReturnWorker}</span>
              </button>
            </section>

            {/* Change Manager Passcode Form */}
            <form
              onSubmit={handleChangePasscode}
              className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-5 space-y-3.5"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#1B4D9E]" />
                <h2 className="text-base font-bold text-[#1B4D9E]">{str.changePasscodeTitle}</h2>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1">
                  {str.currentPasscodeLabel}
                </label>
                <input
                  type="password"
                  dir="ltr"
                  lang="en"
                  required
                  value={currentPasscode}
                  onChange={(e) => setCurrentPasscode(toEnglishDigits(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm font-num text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1">
                  {str.newPasscodeLabel}
                </label>
                <input
                  type="password"
                  dir="ltr"
                  lang="en"
                  required
                  minLength={6}
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(toEnglishDigits(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm font-num text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1">
                  {str.confirmPasscodeLabel}
                </label>
                <input
                  type="password"
                  dir="ltr"
                  lang="en"
                  required
                  minLength={6}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(toEnglishDigits(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm font-num text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={changingPasscode}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>{changingPasscode ? str.saving : str.changePasscodeBtn}</span>
              </button>
            </form>

            <section className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-5 space-y-3">
              <h2 className="text-base font-bold text-[#1B4D9E]">{str.pwaCardTitle}</h2>
              <p className="text-xs text-[#4A6691] leading-relaxed">{str.pwaCardDesc}</p>
              <PWAInstallButton lang={lang} variant="card" />
            </section>
          </div>

          <div className="lg:col-span-7 space-y-5">
            <form
              onSubmit={handleSaveHotelSettings}
              className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-5 space-y-4"
            >
              <h2 className="text-base font-bold text-[#1B4D9E]">{str.groupDataTitle}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                    {str.groupNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={hotelName}
                    onChange={(e) => setHotelName(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                    {str.cityLabel}
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                    {str.contactPhoneLabel}
                  </label>
                  <input
                    type="tel"
                    lang="en"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(toEnglishDigits(e.target.value))}
                    className={`w-full min-h-[46px] rounded-xl border border-[#C4D7F2] px-3.5 text-sm font-num ${
                      rtl ? 'text-right' : 'text-left'
                    } text-[#14346B] focus:border-[#1B4D9E] focus:outline-none`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                    {str.noteLabel}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingHotelSettings}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingHotelSettings ? str.saving : str.saveDataBtn}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        lang={lang}
        open={!!deleteHotelTarget}
        title={str.deleteHotelTitle}
        description={str.deleteHotelDesc}
        confirmLabel={str.yesDelete}
        loading={deletingHotel}
        onConfirm={handleDeleteHotel}
        onCancel={() => setDeleteHotelTarget(null)}
      />
    </div>
  );
};
