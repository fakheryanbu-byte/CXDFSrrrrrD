import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Edit3,
  Package,
  Plus,
  Save,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { Laundry, LaundryPrice, LinenItem } from '../types';
import { api } from '../lib/api';
import { isValidSaudiMobile, toEnglishDigits } from '../lib/format';
import {
  currencyUnit,
  formatShortMoney,
  isRTL,
  localizeAddress,
  localizeItemName,
  localizeLaundryName,
  t,
  type AppLang,
} from '../lib/i18n';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface LaundriesPricesPageProps {
  lang: AppLang;
  laundries: Laundry[];
  items: LinenItem[];
  prices: LaundryPrice[];
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
}

type SubTab = 'prices' | 'laundries' | 'items';

export const LaundriesPricesPage: React.FC<LaundriesPricesPageProps> = ({
  lang,
  laundries,
  items,
  prices,
  isAdmin,
  onRefresh,
}) => {
  const str = t(lang);
  const rtl = isRTL(lang);
  const [subTab, setSubTab] = useState<SubTab>('prices');
  const [activeLaundryId, setActiveLaundryId] = useState<number>(() => laundries[0]?.id ?? 0);
  const [draftPrices, setDraftPrices] = useState<Record<number, string>>({});
  const [savingPrices, setSavingPrices] = useState(false);

  // Laundry form state
  const [editingLaundry, setEditingLaundry] = useState<Laundry | null>(null);
  const [laundryName, setLaundryName] = useState('');
  const [laundryAddress, setLaundryAddress] = useState('');
  const [laundryPhone, setLaundryPhone] = useState('');
  const [savingLaundry, setSavingLaundry] = useState(false);

  // Item form state
  const [editingItem, setEditingItem] = useState<LinenItem | null>(null);
  const [itemNameAr, setItemNameAr] = useState('');
  const [itemNameEn, setItemNameEn] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  // Feedback & Delete dialog
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'laundry' | 'item';
    id: number;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!activeLaundryId && laundries.length > 0) {
      setActiveLaundryId(laundries[0].id);
    }
  }, [laundries, activeLaundryId]);

  const priceLookup = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const p of prices) {
      map.set(`${p.laundryId}:${p.itemId}`, p.price);
    }
    return map;
  }, [prices]);

  useEffect(() => {
    if (!activeLaundryId) return;
    const next: Record<number, string> = {};
    for (const item of items) {
      const val = priceLookup.get(`${activeLaundryId}:${item.id}`);
      next[item.id] = val === null || val === undefined ? '' : String(val);
    }
    setDraftPrices(next);
  }, [activeLaundryId, items, priceLookup]);

  const handleSavePrices = async () => {
    if (!isAdmin || !activeLaundryId) return;
    setError(null);
    setNotice(null);

    const updates: Array<{ laundryId: number; itemId: number; price: number | null }> = [];
    for (const item of items) {
      const raw = (draftPrices[item.id] ?? '').trim();
      if (raw === '') {
        updates.push({ laundryId: activeLaundryId, itemId: item.id, price: null });
      } else {
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0) {
          setError(`${localizeItemName(item.nameAr, item.nameEn, lang)}: ${str.errNoNegative}`);
          return;
        }
        updates.push({ laundryId: activeLaundryId, itemId: item.id, price: num });
      }
    }

    setSavingPrices(true);
    try {
      await api.savePrices(updates);
      await onRefresh();
      setNotice(str.pricesSavedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingPrices(false);
    }
  };

  const handleSaveLaundry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setNotice(null);

    if (!laundryName.trim()) return;

    const cleanedPhone = toEnglishDigits(laundryPhone).trim();
    if (cleanedPhone && !isValidSaudiMobile(cleanedPhone)) {
      setError(str.saudiMobileError);
      return;
    }

    setSavingLaundry(true);
    try {
      if (editingLaundry) {
        await api.updateLaundry(editingLaundry.id, {
          name: laundryName.trim(),
          address: laundryAddress.trim(),
          phone: cleanedPhone || null,
        });
      } else {
        await api.createLaundry({
          name: laundryName.trim(),
          address: laundryAddress.trim(),
          phone: cleanedPhone,
        });
      }
      setEditingLaundry(null);
      setLaundryName('');
      setLaundryAddress('');
      setLaundryPhone('');
      await onRefresh();
      setNotice(str.saveChanges);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingLaundry(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setNotice(null);

    if (!itemNameAr.trim() || !itemNameEn.trim()) return;

    setSavingItem(true);
    try {
      if (editingItem) {
        await api.updateItem(editingItem.id, {
          nameAr: itemNameAr.trim(),
          nameEn: itemNameEn.trim(),
        });
      } else {
        await api.createItem({
          nameAr: itemNameAr.trim(),
          nameEn: itemNameEn.trim(),
        });
      }
      setEditingItem(null);
      setItemNameAr('');
      setItemNameEn('');
      await onRefresh();
      setNotice(str.saveChanges);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingItem(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    setError(null);
    try {
      if (confirmDelete.type === 'laundry') {
        await api.deleteLaundry(confirmDelete.id);
      } else {
        await api.deleteItem(confirmDelete.id);
      }
      setConfirmDelete(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const activeLaundry = laundries.find((l) => l.id === activeLaundryId);

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1B4D9E]">{str.pricesPageTitle}</h1>
          <p className="mt-0.5 text-sm text-[#4A6691]">{str.pricesPageSubtitle}</p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EBF3FC] border border-[#C4D7F2] rounded-xl">
          <button
            type="button"
            onClick={() => {
              setSubTab('prices');
              setError(null);
              setNotice(null);
            }}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
              subTab === 'prices' ? 'bg-[#1B4D9E] text-white shadow-xs' : 'text-[#4A6691] hover:text-[#1B4D9E]'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>{str.tabPrices}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('laundries');
              setError(null);
              setNotice(null);
            }}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
              subTab === 'laundries' ? 'bg-[#1B4D9E] text-white shadow-xs' : 'text-[#4A6691] hover:text-[#1B4D9E]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>
              {str.tabLaundries} ({laundries.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('items');
              setError(null);
              setNotice(null);
            }}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
              subTab === 'items' ? 'bg-[#1B4D9E] text-white shadow-xs' : 'text-[#4A6691] hover:text-[#1B4D9E]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>
              {str.tabItems} ({items.length})
            </span>
          </button>
        </div>
      </div>

      {!isAdmin && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-sm text-amber-900">
          {str.workerPricesNote}
        </div>
      )}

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

      {/* TAB 1: PRICES MATRIX */}
      {subTab === 'prices' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {laundries.map((l) => {
              const active = l.id === activeLaundryId;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setActiveLaundryId(l.id);
                    setNotice(null);
                    setError(null);
                  }}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold border transition cursor-pointer ${
                    active
                      ? 'bg-[#1B4D9E] text-white border-[#1B4D9E] shadow-xs'
                      : 'bg-white text-[#14346B] border-[#C4D7F2] hover:border-[#1B4D9E]'
                  }`}
                >
                  {localizeLaundryName(l.name, lang)}
                </button>
              );
            })}
          </div>

          <div className="invoice-sheet rounded-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#1B4D9E] text-white flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-base font-bold">
                  {str.pricesOf} {localizeLaundryName(activeLaundry?.name, lang)}
                </div>
                <div className="text-xs text-blue-100 mt-0.5">
                  {localizeAddress(activeLaundry?.address, lang) || str.sarPerPiece}
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  disabled={savingPrices}
                  onClick={handleSavePrices}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingPrices ? str.saving : str.savePrices}</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-[#C4D7F2] bg-white">
              {items.map((item) => {
                const rawVal = draftPrices[item.id] ?? '';
                const isUnpriced = rawVal.trim() === '';
                const itemDisplay = localizeItemName(item.nameAr, item.nameEn, lang);

                return (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7FAFE]"
                  >
                    <div className="text-sm sm:text-base font-bold text-[#14346B]">{itemDisplay}</div>

                    {isAdmin ? (
                      <div className="flex items-center gap-2 sm:w-64">
                        <div className="relative flex-1">
                          <input
                            type="text"
                            lang="en"
                            dir="ltr"
                            inputMode="decimal"
                            value={rawVal}
                            placeholder={str.unpriced}
                            onChange={(e) => {
                              const clean = toEnglishDigits(e.target.value).replace(/[^\d.]/g, '');
                              setDraftPrices((prev) => ({
                                ...prev,
                                [item.id]: clean,
                              }));
                            }}
                            className={`w-full min-h-[44px] rounded-xl border px-3.5 ${
                              rtl ? 'pl-14 text-right' : 'pr-14 text-left'
                            } text-sm font-num focus:outline-none ${
                              isUnpriced
                                ? 'border-red-300 bg-red-50/40 text-[#C9332B] placeholder:text-[#C9332B] focus:border-red-500'
                                : 'border-[#C4D7F2] bg-white text-[#14346B] focus:border-[#1B4D9E]'
                            }`}
                          />
                          <span
                            className={`absolute ${
                              rtl ? 'left-3' : 'right-3'
                            } top-1/2 -translate-y-1/2 text-xs text-[#4A6691] pointer-events-none`}
                          >
                            {currencyUnit(lang)}
                          </span>
                        </div>
                        {!isUnpriced && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftPrices((prev) => ({
                                ...prev,
                                [item.id]: '',
                              }))
                            }
                            title={str.setAsUnpriced}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#C4D7F2] text-[#4A6691] hover:bg-[#EBF3FC] hover:text-[#C9332B] cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="text-sm font-bold font-num">
                        {isUnpriced ? (
                          <span className="text-[#C9332B]">{str.unpriced}</span>
                        ) : (
                          <span className="text-[#1B4D9E]">
                            {formatShortMoney(Number(rawVal), lang)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LAUNDRIES MANAGEMENT */}
      {subTab === 'laundries' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {isAdmin && (
            <form
              onSubmit={handleSaveLaundry}
              className="lg:col-span-5 rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#1B4D9E]">
                  {editingLaundry ? str.editLaundry : str.addLaundry}
                </h2>
                {editingLaundry && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLaundry(null);
                      setLaundryName('');
                      setLaundryAddress('');
                      setLaundryPhone('');
                    }}
                    className="text-xs font-bold text-[#4A6691] hover:text-[#1B4D9E] cursor-pointer"
                  >
                    {str.cancelEdit}
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                  {str.laundryNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={laundryName}
                  onChange={(e) => setLaundryName(e.target.value)}
                  placeholder={str.laundryNamePlaceholder}
                  className="w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                  {str.laundryAddressLabel}
                </label>
                <input
                  type="text"
                  value={laundryAddress}
                  onChange={(e) => setLaundryAddress(e.target.value)}
                  placeholder={str.laundryAddressPlaceholder}
                  className="w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                  {str.laundryPhoneLabel}
                </label>
                <input
                  type="tel"
                  lang="en"
                  dir="ltr"
                  value={laundryPhone}
                  onChange={(e) => setLaundryPhone(toEnglishDigits(e.target.value))}
                  placeholder="05XXXXXXXX"
                  className={`w-full min-h-[46px] rounded-xl border border-[#C4D7F2] px-3.5 text-sm font-num ${
                    rtl ? 'text-right' : 'text-left'
                  } text-[#14346B] focus:border-[#1B4D9E] focus:outline-none`}
                />
              </div>

              <button
                type="submit"
                disabled={savingLaundry}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {savingLaundry
                    ? str.saving
                    : editingLaundry
                      ? str.saveChanges
                      : str.addLaundryBtn}
                </span>
              </button>
            </form>
          )}

          <div className={`${isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}>
            {laundries.map((l) => (
              <div
                key={l.id}
                className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="text-base font-bold text-[#14346B]">
                    {localizeLaundryName(l.name, lang)}
                  </div>
                  <div className="mt-1 text-xs text-[#4A6691] flex flex-wrap items-center gap-2">
                    <span>{localizeAddress(l.address, lang) || str.noAddress}</span>
                    <span>·</span>
                    <span lang="en" dir="ltr" className="font-num">
                      {l.phone ? toEnglishDigits(l.phone) : str.noWhatsapp}
                    </span>
                    {l.phone && !isValidSaudiMobile(l.phone) && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{str.incompletePhoneWarning}</span>
                      </span>
                    )}
                  </div>
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLaundry(l);
                        setLaundryName(l.name);
                        setLaundryAddress(l.address);
                        setLaundryPhone(l.phone ?? '');
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#9AB6E0] bg-white px-3 py-1.5 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{str.editLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          type: 'laundry',
                          id: l.id,
                          label: localizeLaundryName(l.name, lang),
                        })
                      }
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-[#C9332B] hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{str.deleteLabel}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ITEMS MANAGEMENT */}
      {subTab === 'items' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {isAdmin && (
            <form
              onSubmit={handleSaveItem}
              className="lg:col-span-5 rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#1B4D9E]">
                  {editingItem ? str.editItem : str.addItem}
                </h2>
                {editingItem && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(null);
                      setItemNameAr('');
                      setItemNameEn('');
                    }}
                    className="text-xs font-bold text-[#4A6691] hover:text-[#1B4D9E] cursor-pointer"
                  >
                    {str.cancelEdit}
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                  {str.itemNameArLabel}
                </label>
                <input
                  type="text"
                  required
                  value={itemNameAr}
                  onChange={(e) => setItemNameAr(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                  {str.itemNameEnLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={itemNameEn}
                  onChange={(e) => setItemNameEn(e.target.value)}
                  className={`w-full min-h-[46px] rounded-xl border border-[#9AB6E0] px-3.5 text-sm ${
                    rtl ? 'text-right' : 'text-left'
                  } text-[#14346B] focus:border-[#1B4D9E] focus:outline-none`}
                />
              </div>

              <button
                type="submit"
                disabled={savingItem}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {savingItem ? str.saving : editingItem ? str.saveChanges : str.addItemBtn}
                </span>
              </button>
            </form>
          )}

          <div className={`${isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-2.5`}>
            {items.map((item) => {
              const itemDisplay = localizeItemName(item.nameAr, item.nameEn, lang);
              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="text-sm sm:text-base font-bold text-[#14346B]">{itemDisplay}</div>
                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(item);
                          setItemNameAr(item.nameAr);
                          setItemNameEn(item.nameEn);
                        }}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#9AB6E0] bg-white px-3 py-1.5 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{str.editLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ type: 'item', id: item.id, label: itemDisplay })
                        }
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-[#C9332B] hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{str.deleteLabel}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        lang={lang}
        open={!!confirmDelete}
        title={confirmDelete?.type === 'laundry' ? str.deleteLaundryTitle : str.deleteItemTitle}
        description={`${str.confirmDeleteGeneric} (${confirmDelete?.label ?? ''})`}
        confirmLabel={str.yesDelete}
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};
