import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  ClipboardCheck,
  MessageCircle,
  Minus,
  Pin,
  Plus,
  RotateCcw,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import type { AppUser, BatchRecord, Hotel, LaundryPrice, LinenItem } from '../types';
import { api } from '../lib/api';
import { formatPriceShort, toEnglishDigits } from '../lib/format';
import {
  formatMoney,
  formatShortMoney,
  isRTL,
  localizeAddress,
  localizeHotelName,
  localizeItemName,
  localizeLaundryName,
  t,
  type AppLang,
} from '../lib/i18n';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface DeliveryPageProps {
  lang: AppLang;
  currentUser: AppUser;
  hotels: Hotel[];
  selectedHotelId: number;
  onSelectHotel: (hotelId: number) => void;
  items: LinenItem[];
  prices: LaundryPrice[];
  nextBatchNumber: number;
  canOpenSettings: boolean;
  resetSignal?: number;
  onBatchCreated: (batch: BatchRecord, nextBatchNumber: number) => void;
  onOpenWhatsApp: (batch: BatchRecord) => void;
  onGoToSettings: (tab?: 'hotels' | 'laundries_prices' | 'users' | 'general') => void;
}

function formatInvoiceSerial(num: number): string {
  return toEnglishDigits(String(num).padStart(4, '0'));
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `batch-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export const DeliveryPage: React.FC<DeliveryPageProps> = ({
  lang,
  currentUser,
  hotels,
  selectedHotelId,
  onSelectHotel,
  items,
  prices,
  nextBatchNumber,
  canOpenSettings,
  resetSignal = 0,
  onBatchCreated,
  onOpenWhatsApp,
  onGoToSettings,
}) => {
  const str = t(lang);
  const rtl = isRTL(lang);
  const activeHotels = useMemo(() => hotels.filter((h) => h.isActive), [hotels]);
  const activeItems = useMemo(() => items.filter((i) => i.isActive), [items]);

  const [roomsCount, setRoomsCount] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [isChangingHotel, setIsChangingHotel] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdBatch, setCreatedBatch] = useState<BatchRecord | null>(null);

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  useEffect(() => {
    if (resetSignal > 0) {
      setCreatedBatch(null);
      setIsChangingHotel(false);
      setShowReviewModal(false);
    }
  }, [resetSignal]);

  const selectedHotel = useMemo(
    () => activeHotels.find((h) => h.id === selectedHotelId) ?? activeHotels[0] ?? null,
    [activeHotels, selectedHotelId],
  );

  const assignedLaundryId = selectedHotel?.laundryId ?? null;
  const assignedLaundryDisplay = localizeLaundryName(selectedHotel?.laundryName, lang);
  const assignedLaundryAddressDisplay = localizeAddress(selectedHotel?.laundryAddress, lang);

  const priceByItemId = useMemo(() => {
    const map = new Map<number, number | null>();
    if (!assignedLaundryId) return map;
    for (const p of prices) {
      if (p.laundryId === assignedLaundryId) {
        map.set(p.itemId, p.price);
      }
    }
    return map;
  }, [prices, assignedLaundryId]);

  const invalidateDraftKey = () => {
    idempotencyKeyRef.current = generateIdempotencyKey();
  };

  const adjustQty = (itemId: number, delta: number) => {
    setError(null);
    invalidateDraftKey();
    setQuantities((prev) => {
      const current = prev[itemId] ?? 0;
      const next = Math.max(0, current + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  };

  const setDirectQty = (itemId: number, raw: string) => {
    setError(null);
    invalidateDraftKey();
    const clean = toEnglishDigits(raw).replace(/[^\d]/g, '');
    if (clean === '') {
      setQuantities((prev) => {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      });
      return;
    }
    const parsed = Math.floor(Number(clean));
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setQuantities((prev) => {
      if (parsed === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: parsed };
    });
  };

  const summary = useMemo(() => {
    let totalPieces = 0;
    let totalAmount = 0;
    const unpricedSelected: LinenItem[] = [];
    const selectedLines: Array<{
      item: LinenItem;
      qty: number;
      unitPrice: number;
      lineTotal: number;
    }> = [];

    for (const item of activeItems) {
      const qty = quantities[item.id] ?? 0;
      if (qty <= 0) continue;
      totalPieces += qty;
      const price = priceByItemId.has(item.id) ? priceByItemId.get(item.id)! : null;
      if (price === null) {
        unpricedSelected.push(item);
      } else {
        const lineTotal = Number((qty * price).toFixed(2));
        totalAmount += lineTotal;
        selectedLines.push({ item, qty, unitPrice: price, lineTotal });
      }
    }

    return {
      totalPieces,
      totalAmount: Number(totalAmount.toFixed(2)),
      unpricedSelected,
      selectedLines,
    };
  }, [activeItems, quantities, priceByItemId]);

  const [colOneItems, colTwoItems] = useMemo(() => {
    const mid = Math.ceil(activeItems.length / 2);
    return [activeItems.slice(0, mid), activeItems.slice(mid)];
  }, [activeItems]);

  const validateBeforeReview = (): boolean => {
    setError(null);
    if (!selectedHotel) {
      setError(str.errSelectHotel);
      return false;
    }
    if (!assignedLaundryId) {
      setError(str.errNoLaundry);
      return false;
    }
    if (summary.totalPieces <= 0) {
      setError(str.errAtLeastOne);
      return false;
    }
    if (summary.unpricedSelected.length > 0) {
      setError(str.errUnpriced);
      return false;
    }
    const cleanRooms = toEnglishDigits(roomsCount).trim();
    if (cleanRooms !== '') {
      const parsedRooms = Math.floor(Number(cleanRooms));
      if (!Number.isFinite(parsedRooms) || parsedRooms < 0) {
        setError(str.errInvalidRooms);
        return false;
      }
    }
    return true;
  };

  const handleOpenReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateBeforeReview()) return;
    setShowReviewModal(true);
  };

  const handleConfirmSave = async () => {
    if (submitting || !selectedHotel || !assignedLaundryId) return;
    setError(null);

    const cleanRooms = toEnglishDigits(roomsCount).trim();
    const parsedRooms =
      cleanRooms === '' ? null : Math.max(0, Math.floor(Number(cleanRooms)));

    const lineItems = summary.selectedLines.map((l) => ({
      itemId: l.item.id,
      deliveredQty: l.qty,
    }));

    setSubmitting(true);
    try {
      const res = await api.createBatch({
        hotelId: selectedHotel.id,
        roomsCount: parsedRooms,
        notes: notes.trim(),
        items: lineItems,
        idempotencyKey: idempotencyKeyRef.current,
      });
      setShowReviewModal(false);
      setCreatedBatch(res.batch);
      setQuantities({});
      setRoomsCount('');
      setNotes('');
      invalidateDraftKey();
      onBatchCreated(res.batch, res.nextBatchNumber);
    } catch (err) {
      setShowReviewModal(false);
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSubmitting(false);
    }
  };

  if (activeHotels.length === 0) {
    return (
      <div className="max-w-lg mx-auto py-8">
        <div className="rounded-2xl bg-white border-2 border-[#1B4D9E] p-6 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-amber-600 mx-auto" />
          <h2 className="text-lg font-bold text-[#14346B]">{str.noAllowedHotelsTitle}</h2>
          <p className="text-sm text-[#4A6691] leading-relaxed">{str.noAllowedHotelsDesc}</p>
        </div>
      </div>
    );
  }

  const invoiceRowGrid =
    'grid grid-cols-[minmax(0,1fr)_128px_56px] sm:grid-cols-[minmax(0,1fr)_144px_76px]';
  const cellDivider = rtl ? 'border-l border-[#D5E3F7]' : 'border-r border-[#D5E3F7]';
  const headerDivider = rtl ? 'border-l border-white/25' : 'border-r border-white/25';

  const renderInvoiceItemRow = (item: LinenItem) => {
    const qty = quantities[item.id] ?? 0;
    const unitPrice = priceByItemId.has(item.id) ? priceByItemId.get(item.id)! : null;
    const isUnpriced = unitPrice === null;
    const lineTotal = unitPrice !== null ? qty * unitPrice : null;
    const itemDisplay = localizeItemName(item.nameAr, item.nameEn, lang);

    return (
      <div
        key={item.id}
        className={`${invoiceRowGrid} items-center border-b border-[#D5E3F7] last:border-b-0 transition-colors ${
          qty > 0 && isUnpriced
            ? 'bg-red-50/80'
            : qty > 0
              ? 'bg-[#EBF3FC]'
              : 'bg-white hover:bg-[#F7FAFE]'
        }`}
      >
        <div className={`min-w-0 px-2.5 sm:px-3 py-2.5 ${cellDivider}`}>
          <div className="text-xs sm:text-sm font-bold text-[#14346B] leading-snug break-words">
            {itemDisplay}
          </div>
          <div className="mt-0.5">
            {isUnpriced ? (
              <span className="text-[11px] font-bold text-[#C9332B]">{str.unpriced}</span>
            ) : (
              <span lang="en" dir="ltr" className="text-xs font-semibold text-[#1B4D9E] font-num">
                {formatShortMoney(unitPrice, lang)}
              </span>
            )}
          </div>
          {qty > 0 && isUnpriced && (
            <div className="mt-0.5 text-[11px] font-bold text-[#C9332B]">{str.unpricedHint}</div>
          )}
        </div>

        <div className={`px-1 sm:px-1.5 py-2 ${cellDivider}`}>
          <div className="flex items-center justify-center gap-1" dir="ltr">
            <button
              type="button"
              disabled={qty <= 0}
              onClick={() => adjustQty(item.id, -1)}
              aria-label={`- ${itemDisplay}`}
              className="w-9 sm:w-10 min-h-[40px] shrink-0 flex items-center justify-center rounded-lg border border-[#9AB6E0] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] disabled:opacity-35 active:scale-95 transition cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>

            <input
              type="text"
              lang="en"
              dir="ltr"
              inputMode="numeric"
              pattern="[0-9]*"
              value={qty === 0 ? '' : String(qty)}
              placeholder="0"
              onChange={(e) => setDirectQty(item.id, e.target.value)}
              aria-label={itemDisplay}
              className="w-10 sm:w-11 min-h-[40px] shrink-0 rounded-lg border border-[#9AB6E0] bg-white text-center text-sm sm:text-base font-bold text-[#14346B] font-num focus:border-[#1B4D9E] focus:ring-2 focus:ring-[#1B4D9E]/20 focus:outline-none"
            />

            <button
              type="button"
              onClick={() => adjustQty(item.id, 1)}
              aria-label={`+ ${itemDisplay}`}
              className="w-9 sm:w-10 min-h-[40px] shrink-0 flex items-center justify-center rounded-lg bg-[#1B4D9E] text-white hover:bg-[#153D7E] active:scale-95 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        </div>

        <div className="px-1.5 sm:px-2 py-2.5 text-center overflow-hidden">
          {qty > 0 && lineTotal !== null ? (
            <div
              lang="en"
              dir="ltr"
              className="font-num text-xs sm:text-sm font-bold text-[#1B4D9E] truncate"
            >
              {formatPriceShort(lineTotal)}
            </div>
          ) : (
            <div className="font-num text-xs text-[#9AB6E0]">—</div>
          )}
        </div>
      </div>
    );
  };

  if (createdBatch) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="invoice-sheet rounded-2xl overflow-hidden">
          <div className="bg-[#1B4D9E] text-white px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-bold">{str.crestBadge}</span>
            <span className="rounded-md border border-white/40 bg-white/10 px-2.5 py-0.5 text-xs font-bold">
              {str.invoiceWord}
            </span>
          </div>

          <div className="p-4 sm:p-6 border-b border-[#C4D7F2] bg-white">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-lg sm:text-xl font-bold text-[#1B4D9E] leading-snug">
                  {localizeLaundryName(createdBatch.laundryName, lang)}
                </div>
                <div className="text-xs text-[#4A6691] mt-0.5">{str.laundrySubtitle}</div>
                <div className="mt-2 inline-flex items-center gap-1.5 text-emerald-700 font-bold text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{str.invoiceApproved}</span>
                </div>
              </div>

              <div className="shrink-0 rounded-xl border border-[#C4D7F2] bg-[#F4F8FD] px-3.5 py-2 text-center">
                <div
                  lang="en"
                  dir="ltr"
                  className="font-num text-xl sm:text-2xl font-bold tracking-wider text-[#C9332B] leading-none"
                >
                  {formatInvoiceSerial(createdBatch.batchNumber)}
                </div>
                <div className="mt-1 text-[11px] font-bold text-[#1B4D9E]">
                  {localizeHotelName(createdBatch.hotelName, lang)}
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#E4EEFA] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-[#4A6691]">{str.deliveryDate}: </span>
                <strong lang="en" dir="ltr" className="font-num text-[#14346B]">
                  {toEnglishDigits(createdBatch.deliveryDate)}
                </strong>
              </div>
              <div>
                <span className="text-[#4A6691]">{str.expectedReturnDateLabel}: </span>
                <strong lang="en" dir="ltr" className="font-num text-[#14346B]">
                  {toEnglishDigits(createdBatch.expectedReturnDate)}
                </strong>
              </div>
              <div>
                <span className="text-[#4A6691]">{str.workerName}: </span>
                <strong className="text-[#14346B]">{createdBatch.workerName}</strong>
              </div>
              <div>
                <span className="text-[#4A6691]">{str.totalPieces}: </span>
                <strong lang="en" dir="ltr" className="font-num text-[#1B4D9E]">
                  {createdBatch.totalPieces}
                </strong>
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-6 bg-white">
            <div className="border border-[#1B4D9E] rounded-xl overflow-hidden">
              <div className="grid grid-cols-[minmax(0,1fr)_58px_52px_68px] sm:grid-cols-[minmax(0,1fr)_76px_64px_92px] bg-[#1B4D9E] text-white text-xs font-bold">
                <div className={`px-3 py-2.5 ${headerDivider}`}>{str.colDescription}</div>
                <div className={`px-1.5 py-2.5 text-center ${headerDivider}`}>{str.colPrice}</div>
                <div className={`px-1.5 py-2.5 text-center ${headerDivider}`}>{str.colQty}</div>
                <div className="px-1.5 py-2.5 text-center">{str.colAmount}</div>
              </div>
              <div className="divide-y divide-[#D5E3F7]">
                {createdBatch.items.map((it) => (
                  <div
                    key={it.id}
                    className="grid grid-cols-[minmax(0,1fr)_58px_52px_68px] sm:grid-cols-[minmax(0,1fr)_76px_64px_92px] items-center text-xs sm:text-sm bg-white"
                  >
                    <div
                      className={`min-w-0 px-3 py-2.5 font-bold text-[#14346B] break-words ${cellDivider}`}
                    >
                      {localizeItemName(it.itemNameAr, it.itemNameEn, lang)}
                    </div>
                    <div
                      lang="en"
                      dir="ltr"
                      className={`px-1.5 py-2.5 text-center font-num text-[#4A6691] ${cellDivider}`}
                    >
                      {formatPriceShort(it.unitPrice)}
                    </div>
                    <div
                      lang="en"
                      dir="ltr"
                      className={`px-1.5 py-2.5 text-center font-num font-bold text-[#14346B] ${cellDivider}`}
                    >
                      {it.deliveredQty}
                    </div>
                    <div
                      lang="en"
                      dir="ltr"
                      className="px-1.5 py-2.5 text-center font-num font-bold text-[#1B4D9E]"
                    >
                      {formatPriceShort(it.lineTotal)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 bg-[#EBF3FC] border-t border-[#1B4D9E] px-3.5 py-3">
                <div className="font-bold text-sm text-[#1B4D9E]">{str.totalAmount}</div>
                <div className="flex items-center gap-4">
                  <span className="text-xs text-[#4A6691]">
                    <strong lang="en" dir="ltr" className="font-num text-[#14346B] text-sm">
                      {createdBatch.totalPieces}
                    </strong>{' '}
                    {str.piecesWord}
                  </span>
                  <span
                    lang="en"
                    dir="ltr"
                    className="font-num font-bold text-base text-[#1B4D9E]"
                  >
                    {formatMoney(createdBatch.totalAmount, lang)}
                  </span>
                </div>
              </div>
            </div>

            <div className="no-print mt-5 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => onOpenWhatsApp(createdBatch)}
                className="flex-1 min-h-[50px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700 active:scale-[0.98] transition cursor-pointer whitespace-nowrap shadow-xs"
              >
                <MessageCircle className="w-5 h-5" />
                <span>{str.sendWhatsApp}</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedBatch(null)}
                className="min-h-[50px] px-5 py-3 rounded-xl border border-[#9AB6E0] bg-white text-sm font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] transition cursor-pointer whitespace-nowrap"
              >
                {str.newInvoice}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleOpenReview} className="space-y-4 sm:space-y-5 pb-6">
      {/* Step 1: Pinned Hotel (Collapsed to prevent accidental taps; expandable via Change Hotel) */}
      <section className="space-y-2.5">
        {selectedHotel && !isChangingHotel ? (
          <div className="rounded-2xl bg-[#1B4D9E] text-white border border-[#1B4D9E] shadow-sm px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Pin className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-bold text-base leading-snug truncate">
                    {localizeHotelName(selectedHotel.name, lang)}
                  </span>
                  <span className="text-[11px] font-medium text-blue-100/90 whitespace-nowrap">
                    {str.pinnedOnDevice.replace(/:$/, '')}
                  </span>
                </div>
                <div
                  className={`mt-0.5 text-xs truncate ${
                    assignedLaundryDisplay ? 'text-blue-100' : 'text-amber-200 font-semibold'
                  }`}
                >
                  {assignedLaundryDisplay
                    ? `${str.laundryLabel}: ${assignedLaundryDisplay}`
                    : str.noLaundryAssigned}
                </div>
              </div>
            </div>

            {activeHotels.length > 1 && (
              <button
                type="button"
                onClick={() => setIsChangingHotel(true)}
                className="min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 px-3 py-2 text-xs font-bold text-white transition cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                <span>{str.changeHotelBtn}</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-[#1B4D9E]">{str.selectHotelTitle}</div>
              {selectedHotel && (
                <button
                  type="button"
                  onClick={() => setIsChangingHotel(false)}
                  className="min-h-[34px] px-3 rounded-lg border border-[#C4D7F2] bg-white text-xs font-bold text-[#4A6691] hover:text-[#1B4D9E] hover:border-[#1B4D9E] transition cursor-pointer"
                >
                  {str.cancel}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {activeHotels.map((h, idx) => {
                const active = h.id === selectedHotel?.id;
                const hLaundry = localizeLaundryName(h.laundryName, lang);
                const isLastOddMobile =
                  activeHotels.length % 2 === 1 && idx === activeHotels.length - 1;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      onSelectHotel(h.id);
                      setIsChangingHotel(false);
                      invalidateDraftKey();
                      setError(null);
                    }}
                    className={`min-w-0 text-start rounded-xl px-3.5 py-3 border transition cursor-pointer min-h-[66px] flex flex-col justify-between ${
                      isLastOddMobile ? 'col-span-2 sm:col-span-1' : ''
                    } ${
                      active
                        ? 'bg-[#1B4D9E] text-white border-[#1B4D9E] shadow-sm'
                        : 'bg-white text-[#14346B] border-[#C4D7F2] hover:border-[#1B4D9E] shadow-[0_1px_2px_rgba(27,77,158,0.04)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[15px] leading-snug truncate">
                        {localizeHotelName(h.name, lang)}
                      </span>
                      {active && <Pin className="w-3.5 h-3.5 text-white/90 shrink-0" />}
                    </div>
                    <div
                      className={`mt-1 text-xs truncate ${
                        active
                          ? hLaundry
                            ? 'text-blue-100'
                            : 'text-amber-200'
                          : hLaundry
                            ? 'text-[#4A6691]'
                            : 'text-[#C9332B] font-semibold'
                      }`}
                    >
                      {hLaundry || str.noLaundryAssigned}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {selectedHotel && !assignedLaundryId && (
          <div
            role="alert"
            className="rounded-xl bg-amber-50 border border-amber-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-sm text-amber-900">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {str.noLaundryAlertPrefix}{' '}
                <strong>{localizeHotelName(selectedHotel.name, lang)}</strong>{' '}
                {str.noLaundryAlertSuffix}
              </span>
            </div>
            {canOpenSettings && (
              <button
                type="button"
                onClick={() => onGoToSettings('hotels')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B4D9E] text-white text-xs font-bold hover:bg-[#153D7E] shrink-0 cursor-pointer whitespace-nowrap"
              >
                {str.assignLaundryNow}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Authentic Blue & White Invoice Sheet */}
      <div className="invoice-sheet rounded-2xl overflow-hidden">
        <div className="bg-[#1B4D9E] text-white px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-bold truncate">{str.crestBadge}</span>
          <span className="shrink-0 rounded-md border border-white/40 bg-white/10 px-2.5 py-0.5 text-xs font-bold">
            {str.invoiceWord}
          </span>
        </div>

        <div className="p-4 sm:p-6 border-b border-[#C4D7F2] bg-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-lg sm:text-2xl font-bold text-[#1B4D9E] leading-tight">
                {assignedLaundryDisplay || str.laundryServiceTitle}
              </h1>
              <p className="mt-1 text-xs font-medium text-[#4A6691]">{str.laundrySubtitle}</p>
              {assignedLaundryAddressDisplay && (
                <p className="mt-0.5 text-xs text-[#6E8AB3]">{assignedLaundryAddressDisplay}</p>
              )}
            </div>

            <div className="shrink-0 rounded-xl border border-[#C4D7F2] bg-[#F4F8FD] px-3.5 py-2 text-center">
              <div
                lang="en"
                dir="ltr"
                className="font-num text-xl sm:text-2xl font-bold tracking-wider text-[#C9332B] leading-none"
              >
                {formatInvoiceSerial(nextBatchNumber)}
              </div>
              <div className="mt-1 text-[11px] font-semibold text-[#4A6691]">
                {str.laundryServiceTitle}
              </div>
            </div>
          </div>

          <div className="mt-3.5 pt-3 border-t border-[#E4EEFA] flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs sm:text-sm text-[#4A6691]">
              {str.mrMessrs}{' '}
              <strong className="text-[#14346B]">
                {selectedHotel ? localizeHotelName(selectedHotel.name, lang) : '—'}
              </strong>
            </div>

            {summary.totalPieces > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuantities({});
                  invalidateDraftKey();
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[#C4D7F2] bg-[#F4F8FD] px-3 py-1.5 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{str.resetQuantities}</span>
              </button>
            )}
          </div>

          {/* Invoice Metadata Fields — Worker Name is automatic from authenticated account */}
          <div className="mt-4 pt-3.5 border-t border-[#E4EEFA] grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7 min-w-0">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-[#1B4D9E] truncate">{str.workerName}</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 shrink-0">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{str.workerAccountAutoLabel}</span>
                </span>
              </div>
              <div className="w-full min-h-[42px] rounded-lg border border-[#C4D7F2] bg-[#F4F8FD] px-3 flex items-center justify-between gap-2 text-sm font-bold text-[#14346B]">
                <span className="truncate">{currentUser.name}</span>
                <span dir="ltr" lang="en" className="text-[11px] font-normal text-[#4A6691] truncate">
                  {currentUser.email}
                </span>
              </div>
            </div>

            <div className="sm:col-span-5 min-w-0">
              <label className="flex items-center justify-between gap-1 text-xs font-bold text-[#1B4D9E] mb-1">
                <span className="truncate">{str.roomsCount}</span>
                <span className="text-[10px] font-medium text-[#6E8AB3] shrink-0">
                  {str.optional}
                </span>
              </label>
              <input
                type="text"
                lang="en"
                dir="ltr"
                inputMode="numeric"
                pattern="[0-9]*"
                value={roomsCount}
                onChange={(e) => {
                  setRoomsCount(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''));
                  invalidateDraftKey();
                }}
                placeholder={str.roomsPlaceholder}
                className={`w-full min-h-[42px] rounded-lg border border-[#C4D7F2] bg-white px-3 text-sm font-num ${
                  rtl ? 'text-right' : 'text-left'
                } text-[#14346B] placeholder:text-[#8AA4CC] focus:border-[#1B4D9E] focus:ring-2 focus:ring-[#1B4D9E]/15 focus:outline-none`}
              />
            </div>

            <div className="sm:col-span-12 min-w-0">
              <label className="block text-xs font-bold text-[#1B4D9E] mb-1">
                {str.invoiceNotes}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  invalidateDraftKey();
                }}
                placeholder={str.notesPlaceholder}
                className="w-full min-h-[42px] rounded-lg border border-[#C4D7F2] bg-white px-3 text-sm text-[#14346B] placeholder:text-[#8AA4CC] focus:border-[#1B4D9E] focus:ring-2 focus:ring-[#1B4D9E]/15 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Alerts inside Invoice Sheet */}
        {assignedLaundryId && summary.unpricedSelected.length > 0 && (
          <div
            role="alert"
            className="mx-3 sm:mx-5 mt-4 rounded-xl bg-red-50 border border-red-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[#C9332B] shrink-0 mt-0.5" />
              <div className="text-sm text-red-900">
                <div className="font-bold">
                  {str.unpricedBannerTitle} {assignedLaundryDisplay}
                </div>
                <p className="mt-1 text-red-800">
                  <strong>
                    {summary.unpricedSelected
                      .map((i) => localizeItemName(i.nameAr, i.nameEn, lang))
                      .join(' · ')}
                  </strong>{' '}
                  — {str.unpricedBannerBody}
                </p>
              </div>
            </div>
            {canOpenSettings && (
              <button
                type="button"
                onClick={() => onGoToSettings('laundries_prices')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C9332B] text-white text-xs font-bold hover:bg-red-800 shrink-0 cursor-pointer whitespace-nowrap"
              >
                {str.enterPriceNow}
              </button>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mx-3 sm:mx-5 mt-4 rounded-xl bg-red-50 border border-red-300 p-3.5 flex items-center gap-2.5 text-sm font-medium text-red-800"
          >
            <AlertCircle className="w-5 h-5 text-[#C9332B] shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Structured Blue-and-White Invoice Table */}
        <div className="p-2.5 sm:p-5 bg-white">
          <div className="hidden lg:grid lg:grid-cols-2 gap-4 items-start">
            {[colOneItems, colTwoItems].map((colItems, colIdx) => (
              <div
                key={colIdx}
                className="border border-[#1B4D9E] rounded-xl overflow-hidden bg-white"
              >
                <div className={`${invoiceRowGrid} bg-[#1B4D9E] text-white text-xs font-bold`}>
                  <div className={`px-3 py-2.5 ${headerDivider}`}>{str.colDescription}</div>
                  <div className={`px-2 py-2.5 text-center ${headerDivider}`}>{str.colQty}</div>
                  <div className="px-2 py-2.5 text-center">{str.colAmount}</div>
                </div>
                <div>{colItems.map(renderInvoiceItemRow)}</div>
              </div>
            ))}
          </div>

          <div className="lg:hidden border border-[#1B4D9E] rounded-xl overflow-hidden bg-white">
            <div className={`${invoiceRowGrid} bg-[#1B4D9E] text-white text-xs font-bold`}>
              <div className={`px-2.5 sm:px-3 py-2.5 ${headerDivider}`}>{str.colDescription}</div>
              <div className={`px-1 py-2.5 text-center ${headerDivider}`}>{str.colQty}</div>
              <div className="px-1 py-2.5 text-center">{str.colAmount}</div>
            </div>
            <div>{activeItems.map(renderInvoiceItemRow)}</div>
          </div>
        </div>

        {/* Invoice Footer: Total + Submit CTA */}
        <div className="p-4 sm:p-5 bg-[#EBF3FC] border-t border-[#1B4D9E]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center justify-between sm:justify-start gap-6">
              <div>
                <div className="text-xs font-bold text-[#4A6691]">{str.totalPieces}</div>
                <div
                  lang="en"
                  dir="ltr"
                  className="mt-0.5 text-2xl font-bold text-[#14346B] font-num"
                >
                  {summary.totalPieces}
                </div>
              </div>
              <div className="h-10 w-px bg-[#C4D7F2]" />
              <div>
                <div className="text-xs font-bold text-[#4A6691]">{str.totalAmount}</div>
                <div
                  lang="en"
                  dir="ltr"
                  className="mt-0.5 text-2xl font-bold text-[#1B4D9E] font-num"
                >
                  {formatMoney(summary.totalAmount, lang)}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={
                submitting ||
                !assignedLaundryId ||
                summary.totalPieces === 0 ||
                summary.unpricedSelected.length > 0
              }
              className="min-h-[48px] px-6 py-3 rounded-xl bg-[#1B4D9E] text-white font-bold text-sm hover:bg-[#153D7E] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Send className="w-4 h-4" />
              <span>
                {str.submitInvoicePrefix}{' '}
                <span lang="en" dir="ltr" className="font-num">
                  #{formatInvoiceSerial(nextBatchNumber)}
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Non-overlapping Inline Install App Button below the invoice sheet */}
      <div className="no-print flex justify-center sm:justify-end pt-1">
        <PWAInstallButton lang={lang} variant="inline" />
      </div>

      {/* Pre-Save Review Modal */}
      {showReviewModal && selectedHotel && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14346B]/50 p-0 sm:p-4 backdrop-blur-xs"
          onClick={() => !submitting && setShowReviewModal(false)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white border-2 border-[#1B4D9E] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1B4D9E] text-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 shrink-0" />
                <div>
                  <h2 className="text-sm sm:text-base font-bold">{str.reviewInvoiceTitle}</h2>
                  <p className="text-[11px] text-blue-100">{str.reviewInvoiceSubtitle}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowReviewModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-blue-100 hover:bg-white/15 cursor-pointer"
                aria-label={str.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] p-3.5 text-xs">
                <div>
                  <div className="text-[#4A6691]">{str.hotelLabel}</div>
                  <div className="font-bold text-[#14346B] text-sm mt-0.5">
                    {localizeHotelName(selectedHotel.name, lang)}
                  </div>
                </div>
                <div>
                  <div className="text-[#4A6691]">{str.laundryLabel}</div>
                  <div className="font-bold text-[#1B4D9E] text-sm mt-0.5">
                    {assignedLaundryDisplay}
                  </div>
                </div>
                <div>
                  <div className="text-[#4A6691]">{str.workerName}</div>
                  <div className="font-bold text-[#14346B] mt-0.5">{currentUser.name}</div>
                </div>
                {roomsCount.trim() !== '' && (
                  <div>
                    <div className="text-[#4A6691]">{str.roomsCount}</div>
                    <div lang="en" dir="ltr" className="font-num font-bold text-[#14346B] mt-0.5">
                      {roomsCount}
                    </div>
                  </div>
                )}
                {notes.trim() !== '' && (
                  <div className="col-span-2">
                    <div className="text-[#4A6691]">{str.noteLabel}</div>
                    <div className="font-semibold text-[#14346B] mt-0.5">{notes.trim()}</div>
                  </div>
                )}
              </div>

              <div className="border border-[#1B4D9E] rounded-xl overflow-hidden">
                <div className="grid grid-cols-[minmax(0,1fr)_56px_52px_72px] bg-[#1B4D9E] text-white text-xs font-bold">
                  <div className={`px-3 py-2 ${headerDivider}`}>{str.colDescription}</div>
                  <div className={`px-1.5 py-2 text-center ${headerDivider}`}>{str.colPrice}</div>
                  <div className={`px-1.5 py-2 text-center ${headerDivider}`}>{str.colQty}</div>
                  <div className="px-1.5 py-2 text-center">{str.colAmount}</div>
                </div>
                <div className="divide-y divide-[#D5E3F7] max-h-60 overflow-y-auto">
                  {summary.selectedLines.map((line) => (
                    <div
                      key={line.item.id}
                      className="grid grid-cols-[minmax(0,1fr)_56px_52px_72px] items-center text-xs bg-white"
                    >
                      <div className={`px-3 py-2 font-bold text-[#14346B] ${cellDivider}`}>
                        {localizeItemName(line.item.nameAr, line.item.nameEn, lang)}
                      </div>
                      <div
                        lang="en"
                        dir="ltr"
                        className={`px-1.5 py-2 text-center font-num text-[#4A6691] ${cellDivider}`}
                      >
                        {formatPriceShort(line.unitPrice)}
                      </div>
                      <div
                        lang="en"
                        dir="ltr"
                        className={`px-1.5 py-2 text-center font-num font-bold text-[#14346B] ${cellDivider}`}
                      >
                        {line.qty}
                      </div>
                      <div
                        lang="en"
                        dir="ltr"
                        className="px-1.5 py-2 text-center font-num font-bold text-[#1B4D9E]"
                      >
                        {formatPriceShort(line.lineTotal)}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 bg-[#EBF3FC] border-t border-[#1B4D9E] px-3.5 py-2.5">
                  <span className="text-xs font-bold text-[#1B4D9E]">{str.totalAmount}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-[#4A6691]">
                      <strong lang="en" dir="ltr" className="font-num text-[#14346B]">
                        {summary.totalPieces}
                      </strong>{' '}
                      {str.piecesWord}
                    </span>
                    <span lang="en" dir="ltr" className="font-num text-sm font-bold text-[#1B4D9E]">
                      {formatMoney(summary.totalAmount, lang)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[#C4D7F2] flex items-center gap-2.5 pb-safe bg-white">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowReviewModal(false)}
                className="flex-1 min-h-[48px] rounded-xl border border-[#C4D7F2] bg-white px-4 py-2.5 text-sm font-bold text-[#4A6691] hover:bg-[#F4F8FD] disabled:opacity-50 cursor-pointer"
              >
                {str.backToEditBtn}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmSave()}
                className="flex-[1.5] min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? str.submittingInvoice : str.confirmAndSaveBtn}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
