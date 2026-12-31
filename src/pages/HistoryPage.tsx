import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  History as HistoryIcon,
  MessageCircle,
  PackageCheck,
  Search,
  X,
} from 'lucide-react';
import type { AuditLogEntry, BatchRecord, Hotel, Laundry } from '../types';
import { api } from '../lib/api';
import { formatDateTimeShort, statusTextColor, toEnglishDigits } from '../lib/format';
import {
  formatMoney,
  formatShortMoney,
  isRTL,
  localizeAuditAction,
  localizeHotelName,
  localizeItemName,
  localizeLaundryName,
  localizeStatus,
  t,
  type AppLang,
} from '../lib/i18n';

interface HistoryPageProps {
  lang: AppLang;
  batches: BatchRecord[];
  hotels: Hotel[];
  laundries: Laundry[];
  isAdminAccount: boolean;
  isAdminUnlocked: boolean;
  onRequestUnlock: () => void;
  onGoToReceiving: (batchId: number) => void;
  onOpenWhatsApp: (batch: BatchRecord) => void;
  onBatchUpdated: (updated: BatchRecord) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  lang,
  batches,
  hotels,
  laundries,
  isAdminAccount,
  isAdminUnlocked,
  onRequestUnlock,
  onGoToReceiving,
  onOpenWhatsApp,
  onBatchUpdated,
}) => {
  const str = t(lang);
  const rtl = isRTL(lang);
  const [search, setSearch] = useState('');
  const [hotelFilter, setHotelFilter] = useState('all');
  const [laundryFilter, setLaundryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<BatchRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Edit quantities modal state
  const [editTarget, setEditTarget] = useState<BatchRecord | null>(null);
  const [editQtys, setEditQtys] = useState<Record<number, number>>({});
  const [editReason, setEditReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Audit log per batch (admin only)
  const [auditCache, setAuditCache] = useState<Record<number, AuditLogEntry[]>>({});
  const [loadingAuditId, setLoadingAuditId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = toEnglishDigits(search).trim().toLowerCase();
    return batches.filter((b) => {
      if (hotelFilter !== 'all' && String(b.hotelId ?? '') !== hotelFilter) return false;
      if (laundryFilter !== 'all' && String(b.laundryId) !== laundryFilter) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (fromDate && b.deliveryDate < fromDate) return false;
      if (toDate && b.deliveryDate > toDate) return false;
      if (q) {
        const hay = [
          String(b.batchNumber),
          b.hotelName,
          localizeHotelName(b.hotelName, lang),
          b.laundryName,
          localizeLaundryName(b.laundryName, lang),
          b.workerName,
          b.receivedByName ?? '',
          b.notes ?? '',
          b.receiveNotes ?? '',
          b.cancelReason ?? '',
          b.deliveryDate,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [batches, search, hotelFilter, laundryFilter, statusFilter, fromDate, toDate, lang]);

  const hasFilters =
    search !== '' ||
    hotelFilter !== 'all' ||
    laundryFilter !== 'all' ||
    statusFilter !== 'all' ||
    fromDate !== '' ||
    toDate !== '';

  const resetFilters = () => {
    setSearch('');
    setHotelFilter('all');
    setLaundryFilter('all');
    setStatusFilter('all');
    setFromDate('');
    setToDate('');
  };

  const loadBatchAudit = async (batchId: number) => {
    if (!isAdminAccount) return;
    setLoadingAuditId(batchId);
    try {
      const logs = await api.getBatchAudit(batchId);
      setAuditCache((prev) => ({ ...prev, [batchId]: logs }));
    } catch {
      // ignore audit fetch errors gracefully
    } finally {
      setLoadingAuditId((curr) => (curr === batchId ? null : curr));
    }
  };

  const toggleExpand = (batchId: number) => {
    if (expandedId === batchId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(batchId);
    if (isAdminAccount) {
      void loadBatchAudit(batchId);
    }
  };

  const openCancelModal = (batch: BatchRecord) => {
    if (!isAdminUnlocked) {
      onRequestUnlock();
      return;
    }
    setActionError(null);
    setCancelReason('');
    setCancelTarget(batch);
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      setActionError(str.reasonRequiredErr);
      return;
    }

    setCancelling(true);
    setActionError(null);
    try {
      const updated = await api.cancelBatch(cancelTarget.id, trimmed);
      onBatchUpdated(updated);
      setCancelTarget(null);
      setCancelReason('');
      if (expandedId === updated.id) {
        void loadBatchAudit(updated.id);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setCancelling(false);
    }
  };

  const openEditQuantitiesModal = (batch: BatchRecord) => {
    if (!isAdminUnlocked) {
      onRequestUnlock();
      return;
    }
    setActionError(null);
    const map: Record<number, number> = {};
    for (const it of batch.items) {
      map[it.id] = it.deliveredQty;
    }
    setEditQtys(map);
    setEditReason('');
    setEditTarget(batch);
  };

  const handleConfirmEditQuantities = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const trimmed = editReason.trim();
    if (trimmed.length < 3) {
      setActionError(str.reasonRequiredErr);
      return;
    }

    const itemsPayload = editTarget.items.map((it) => ({
      batchItemId: it.id,
      deliveredQty: Math.max(0, Math.floor(editQtys[it.id] ?? 0)),
    }));

    if (!itemsPayload.some((it) => it.deliveredQty > 0)) {
      setActionError(str.errAtLeastOne);
      return;
    }

    setSavingEdit(true);
    setActionError(null);
    try {
      const updated = await api.editBatchQuantities(editTarget.id, {
        items: itemsPayload,
        reason: trimmed,
      });
      onBatchUpdated(updated);
      setEditTarget(null);
      setEditReason('');
      if (expandedId === updated.id) {
        void loadBatchAudit(updated.id);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingEdit(false);
    }
  };

  const formatAuditValue = (obj: Record<string, unknown> | null): string => {
    if (!obj) return '';
    const parts: string[] = [];
    if (obj['status']) parts.push(localizeStatus(obj['status'] as BatchRecord['status'], lang));
    if (obj['totalPieces'] !== undefined) parts.push(`${str.totalPieces}: ${obj['totalPieces']}`);
    if (obj['totalReceived'] !== undefined) parts.push(`${str.receivedLabel}: ${obj['totalReceived']}`);
    if (obj['totalDamaged'] !== undefined) parts.push(`${str.damagedLabel}: ${obj['totalDamaged']}`);
    if (obj['totalMissing'] !== undefined) parts.push(`${str.missingLabel}: ${obj['totalMissing']}`);
    if (obj['totalAmount'] !== undefined) parts.push(formatMoney(Number(obj['totalAmount']), lang));
    return parts.join(' · ');
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1B4D9E]">{str.historyTitle}</h1>
          <p className="mt-0.5 text-sm text-[#4A6691]">
            {str.shownInvoices}{' '}
            <span lang="en" dir="ltr" className="font-num font-bold text-[#1B4D9E]">
              {filtered.length}
            </span>
          </p>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#1B4D9E] bg-white px-3.5 py-2 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>{str.clearFilters}</span>
          </button>
        )}
      </div>

      {/* Filters Bar */}
      <div className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4 space-y-3">
        <div className="relative">
          <Search
            className={`w-4 h-4 text-[#4A6691] absolute ${
              rtl ? 'right-3.5' : 'left-3.5'
            } top-1/2 -translate-y-1/2 pointer-events-none`}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={str.searchPlaceholder}
            className={`w-full min-h-[46px] rounded-xl border border-[#9AB6E0] bg-white ${
              rtl ? 'pr-10 pl-4' : 'pl-10 pr-4'
            } text-sm text-[#14346B] placeholder:text-[#8AA4CC] focus:border-[#1B4D9E] focus:outline-none`}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-[#4A6691] mb-1">
              {str.hotelLabel}
            </label>
            <select
              value={hotelFilter}
              onChange={(e) => setHotelFilter(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
            >
              <option value="all">{str.allHotels}</option>
              {hotels.map((h) => (
                <option key={h.id} value={String(h.id)}>
                  {localizeHotelName(h.name, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#4A6691] mb-1">
              {str.laundryLabel}
            </label>
            <select
              value={laundryFilter}
              onChange={(e) => setLaundryFilter(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
            >
              <option value="all">{str.allLaundries}</option>
              {laundries.map((l) => (
                <option key={l.id} value={String(l.id)}>
                  {localizeLaundryName(l.name, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#4A6691] mb-1">
              {str.statusCol}
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
            >
              <option value="all">{str.allStatuses}</option>
              <option value="in_laundry">{localizeStatus('in_laundry', lang)}</option>
              <option value="partially_received">{localizeStatus('partially_received', lang)}</option>
              <option value="fully_received">{localizeStatus('fully_received', lang)}</option>
              <option value="completed_with_issues">
                {localizeStatus('completed_with_issues', lang)}
              </option>
              <option value="cancelled">{localizeStatus('cancelled', lang)}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#1B4D9E] mb-1">
              {str.fromDateLabel}
            </label>
            <input
              type="date"
              lang="en"
              dir="ltr"
              value={fromDate}
              onChange={(e) => setFromDate(toEnglishDigits(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm font-num text-left text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#1B4D9E] mb-1">
              {str.toDateLabel}
            </label>
            <input
              type="date"
              lang="en"
              dir="ltr"
              value={toDate}
              onChange={(e) => setToDate(toEnglishDigits(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm font-num text-left text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Batches List */}
      {filtered.length === 0 ? (
        <div className="invoice-sheet rounded-2xl p-8 text-center text-sm text-[#4A6691]">
          {str.noMatchingInvoices}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((batch) => {
            const expanded = expandedId === batch.id;
            const isCancelled = batch.status === 'cancelled';
            const canEditQuantities =
              isAdminAccount &&
              !isCancelled &&
              !batch.isReceivingClosed &&
              batch.status === 'in_laundry' &&
              batch.totalReceived === 0 &&
              batch.totalDamaged === 0;
            const auditEntries = auditCache[batch.id];

            return (
              <article
                key={batch.id}
                className={`rounded-2xl border shadow-[0_1px_2px_rgba(27,77,158,0.04)] overflow-hidden transition ${
                  isCancelled
                    ? 'bg-slate-50/90 border-slate-300 opacity-85'
                    : batch.overdueDays > 0
                      ? 'bg-white border-red-300 hover:border-[#C9332B]'
                      : 'bg-white border-[#C4D7F2] hover:border-[#1B4D9E]/60'
                }`}
              >
                <div className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-base sm:text-lg font-bold font-num ${
                            isCancelled ? 'text-slate-500 line-through' : 'text-[#C9332B]'
                          }`}
                        >
                          {str.invoiceLabel} #{String(batch.batchNumber).padStart(4, '0')}
                        </span>
                        <span className="text-[#9AB6E0]">·</span>
                        <span className="text-base font-bold text-[#1B4D9E]">
                          {localizeHotelName(batch.hotelName, lang)}
                        </span>
                        <span className="text-[#9AB6E0]">·</span>
                        <span className="text-sm font-semibold text-[#4A6691]">
                          {localizeLaundryName(batch.laundryName, lang)}
                        </span>
                        <span className="text-[#9AB6E0]">·</span>
                        <span className={`text-xs font-bold ${statusTextColor(batch.status)}`}>
                          {localizeStatus(batch.status, lang)}
                        </span>
                        {batch.overdueDays > 0 && !isCancelled && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#C9332B] text-white px-2 py-0.5 text-[11px] font-bold">
                            <Clock className="w-3 h-3" />
                            <span>
                              {str.overdueBadgePrefix}{' '}
                              <span lang="en" dir="ltr" className="font-num">
                                {batch.overdueDays}
                              </span>{' '}
                              {str.daysUnit}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 text-xs text-[#4A6691] flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          {str.deliveryDate}:{' '}
                          <strong lang="en" dir="ltr" className="font-num text-[#14346B]">
                            {batch.deliveryDate}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>
                          {str.expectedReturnDateLabel}:{' '}
                          <strong lang="en" dir="ltr" className="font-num text-[#14346B]">
                            {batch.expectedReturnDate}
                          </strong>
                        </span>
                        {batch.actualReturnDate && (
                          <>
                            <span>·</span>
                            <span>
                              {str.actualReturnDate}:{' '}
                              <strong lang="en" dir="ltr" className="font-num text-[#14346B]">
                                {batch.actualReturnDate}
                              </strong>
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span>
                          {str.workerName}:{' '}
                          <strong className="text-[#14346B]">{batch.workerName}</strong>
                        </span>
                        {batch.receivedByName && (
                          <>
                            <span>·</span>
                            <span>
                              {str.receivedByInfoLabel}{' '}
                              <strong className="text-emerald-800">{batch.receivedByName}</strong>
                            </span>
                          </>
                        )}
                        {batch.roomsCount !== null && (
                          <>
                            <span>·</span>
                            <span>
                              {str.roomsCount}:{' '}
                              <strong lang="en" dir="ltr" className="font-num text-[#14346B]">
                                {batch.roomsCount}
                              </strong>
                            </span>
                          </>
                        )}
                      </div>

                      {isCancelled && (
                        <div className="mt-2 rounded-lg bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs text-slate-700 space-y-0.5">
                          {batch.cancelledByName && (
                            <div>
                              <strong>{str.cancelledByLabel}</strong> {batch.cancelledByName}
                              {batch.cancelledAt && (
                                <span lang="en" dir="ltr" className="font-num mx-1.5">
                                  ({formatDateTimeShort(batch.cancelledAt)})
                                </span>
                              )}
                            </div>
                          )}
                          {batch.cancelReason && (
                            <div>
                              <strong>{str.cancelReasonLabel}</strong> {batch.cancelReason}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="text-end">
                      <div
                        lang="en"
                        dir="ltr"
                        className={`text-lg font-bold font-num ${
                          isCancelled ? 'text-slate-400 line-through' : 'text-[#1B4D9E]'
                        }`}
                      >
                        {formatMoney(batch.totalAmount, lang)}
                      </div>
                      <div className="text-xs text-[#4A6691] font-num mt-0.5">
                        {str.deliveredLabel} {batch.totalPieces} · {str.receivedLabel}{' '}
                        {batch.totalReceived}
                        {batch.totalInLaundry > 0 && !isCancelled && (
                          <span className="text-[#1B4D9E] font-bold">
                            {' '}
                            · {str.inLaundryLabel} {batch.totalInLaundry}
                          </span>
                        )}
                        {batch.totalMissing > 0 && (
                          <span className="text-[#C9332B] font-bold">
                            {' '}
                            · {str.missingLabel} {batch.totalMissing}
                          </span>
                        )}
                        {batch.totalDamaged > 0 && (
                          <span className="text-amber-700 font-bold">
                            {' '}
                            · {str.damagedLabel} {batch.totalDamaged}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions Row */}
                  <div className="mt-4 pt-3 border-t border-[#EBF3FC] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => onGoToReceiving(batch.id)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1B4D9E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#153D7E] cursor-pointer whitespace-nowrap"
                        >
                          <PackageCheck className="w-4 h-4" />
                          <span>
                            {batch.isReceivingClosed
                              ? str.reviewReceiving
                              : str.recordReceiving}
                          </span>
                        </button>
                      )}

                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => onOpenWhatsApp(batch)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>{str.whatsappShort}</span>
                        </button>
                      )}

                      {canEditQuantities && (
                        <button
                          type="button"
                          onClick={() => openEditQuantitiesModal(batch)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#9AB6E0] bg-white px-3.5 py-2 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="w-4 h-4" />
                          <span>{str.editQuantitiesBtn}</span>
                        </button>
                      )}

                      {isAdminAccount && !isCancelled && (
                        <button
                          type="button"
                          onClick={() => openCancelModal(batch)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-bold text-[#C9332B] hover:bg-red-50 cursor-pointer whitespace-nowrap"
                        >
                          <Ban className="w-4 h-4" />
                          <span>{str.cancelInvoiceBtn}</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(batch.id)}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer whitespace-nowrap"
                    >
                      <span>{expanded ? str.hideDetails : str.itemDetails}</span>
                      {expanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-[#C4D7F2] bg-[#F7FAFE] p-4 sm:p-5 space-y-4">
                    <div className="overflow-x-auto border border-[#1B4D9E] rounded-xl bg-white">
                      <table className="w-full text-start text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-[#1B4D9E] text-white">
                            <th className="py-2.5 px-3 font-bold text-start">{str.colDescription}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.colPrice}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.deliveredLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.receivedLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.damagedLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.inLaundryLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.missingLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-end">{str.colAmount}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#C4D7F2]">
                          {batch.items.map((it) => (
                            <tr key={it.id} className="hover:bg-[#F7FAFE]">
                              <td className="py-2.5 px-3 font-bold text-[#14346B]">
                                {localizeItemName(it.itemNameAr, it.itemNameEn, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-num text-[#4A6691]">
                                {formatShortMoney(it.unitPrice, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-num font-bold text-[#14346B]">
                                {it.deliveredQty}
                              </td>
                              <td className="py-2.5 px-3 text-center font-num text-emerald-700 font-semibold">
                                {it.receivedQty}
                              </td>
                              <td className="py-2.5 px-3 text-center font-num text-amber-700 font-semibold">
                                {it.damagedQty}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-center font-num font-bold ${
                                  it.inLaundryQty > 0 ? 'text-[#1B4D9E]' : 'text-[#9AB6E0]'
                                }`}
                              >
                                {it.inLaundryQty}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-center font-num font-bold ${
                                  it.missingQty > 0 ? 'text-[#C9332B]' : 'text-[#9AB6E0]'
                                }`}
                              >
                                {it.missingQty}
                              </td>
                              <td className="py-2.5 px-3 text-end font-num font-bold text-[#1B4D9E]">
                                {formatShortMoney(it.lineTotal, lang)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {(batch.notes || batch.receiveNotes) && (
                      <div className="pt-2 border-t border-[#C4D7F2] text-xs text-[#4A6691] space-y-1">
                        {batch.notes && (
                          <div>
                            <strong className="text-[#14346B]">{str.deliveryNotesLabel}</strong>{' '}
                            {batch.notes}
                          </div>
                        )}
                        {batch.receiveNotes && (
                          <div>
                            <strong className="text-[#14346B]">{str.receiveNotesLabel}</strong>{' '}
                            {batch.receiveNotes}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Admin-Only Audit Trail Section */}
                    {isAdminAccount && (
                      <div className="pt-3 border-t border-[#C4D7F2] space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B4D9E]">
                          <HistoryIcon className="w-4 h-4" />
                          <span>{str.auditLogTitle}</span>
                        </div>
                        {loadingAuditId === batch.id ? (
                          <div className="text-xs text-[#4A6691]">{str.loadingAuditLog}</div>
                        ) : !auditEntries || auditEntries.length === 0 ? (
                          <div className="text-xs text-[#4A6691]">{str.auditLogEmpty}</div>
                        ) : (
                          <div className="space-y-2">
                            {auditEntries.map((entry) => {
                              const beforeText = formatAuditValue(entry.beforeData);
                              const afterText = formatAuditValue(entry.afterData);
                              return (
                                <div
                                  key={entry.id}
                                  className="rounded-xl bg-white border border-[#C4D7F2] p-3 text-xs space-y-1"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold text-[#1B4D9E]">
                                      {localizeAuditAction(entry.action, lang)}
                                    </span>
                                    <span lang="en" dir="ltr" className="font-num text-[#4A6691]">
                                      {formatDateTimeShort(entry.createdAt)}
                                    </span>
                                  </div>
                                  <div className="text-[#14346B]">
                                    <strong>{entry.actorName}</strong>{' '}
                                    <span dir="ltr" lang="en" className="text-[#4A6691] font-num">
                                      ({entry.actorEmail})
                                    </span>
                                  </div>
                                  {entry.reason && (
                                    <div className="text-[#C9332B] font-semibold">
                                      {str.reasonLabel}: {entry.reason}
                                    </div>
                                  )}
                                  {(beforeText || afterText) && (
                                    <div className="text-[11px] text-[#4A6691] space-y-0.5 pt-1 border-t border-[#EBF3FC]">
                                      {beforeText && (
                                        <div>
                                          <strong className="text-[#14346B]">{str.beforeLabel}</strong>{' '}
                                          {beforeText}
                                        </div>
                                      )}
                                      {afterText && (
                                        <div>
                                          <strong className="text-[#14346B]">{str.afterLabel}</strong>{' '}
                                          {afterText}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Cancel Invoice Modal (Mandatory Reason) */}
      {cancelTarget && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#14346B]/50 p-4 backdrop-blur-xs"
          onClick={() => !cancelling && setCancelTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border-2 border-[#C9332B] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#C9332B] text-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ban className="w-4 h-4" />
                <h2 className="text-sm sm:text-base font-bold">
                  {str.cancelInvoiceTitle}{' '}
                  <span lang="en" dir="ltr" className="font-num">
                    #{String(cancelTarget.batchNumber).padStart(4, '0')}
                  </span>
                </h2>
              </div>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-red-100 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCancel} className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[#4A6691] leading-relaxed">
                {str.cancelInvoiceDesc}
              </p>

              <div>
                <label className="block text-xs font-bold text-[#14346B] mb-1.5">
                  {str.reasonLabel}
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => {
                    setCancelReason(e.target.value);
                    setActionError(null);
                  }}
                  placeholder={str.reasonPlaceholder}
                  className="w-full rounded-xl border border-[#9AB6E0] p-3 text-sm text-[#14346B] focus:border-[#C9332B] focus:outline-none"
                />
              </div>

              {actionError && (
                <div className="rounded-xl bg-red-50 border border-red-300 px-3 py-2 text-xs font-bold text-[#C9332B] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setCancelTarget(null)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#4A6691] hover:bg-[#F4F8FD] cursor-pointer"
                >
                  {str.cancel}
                </button>
                <button
                  type="submit"
                  disabled={cancelling || cancelReason.trim().length < 3}
                  className="flex-[1.5] min-h-[44px] rounded-xl bg-[#C9332B] text-sm font-bold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                >
                  {cancelling ? str.processing : str.confirmCancelInvoice}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manager Edit Quantities Modal (Before Receiving Starts) */}
      {editTarget && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14346B]/50 p-0 sm:p-4 backdrop-blur-xs"
          onClick={() => !savingEdit && setEditTarget(null)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white border-2 border-[#1B4D9E] shadow-xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1B4D9E] text-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4" />
                <h2 className="text-sm sm:text-base font-bold">
                  {str.editQuantitiesTitle}{' '}
                  <span lang="en" dir="ltr" className="font-num">
                    #{String(editTarget.batchNumber).padStart(4, '0')}
                  </span>
                </h2>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditTarget(null)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-blue-100 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmEditQuantities} className="p-5 overflow-y-auto space-y-4">
              <p className="text-xs text-[#4A6691] leading-relaxed">{str.editQuantitiesDesc}</p>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {editTarget.items.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#14346B] truncate">
                        {localizeItemName(it.itemNameAr, it.itemNameEn, lang)}
                      </div>
                      <div className="text-[11px] font-num text-[#4A6691]">
                        {formatShortMoney(it.unitPrice, lang)}
                      </div>
                    </div>
                    <input
                      type="text"
                      lang="en"
                      dir="ltr"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={String(editQtys[it.id] ?? 0)}
                      onChange={(e) => {
                        const clean = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
                        setEditQtys((prev) => ({ ...prev, [it.id]: Number(clean || 0) }));
                        setActionError(null);
                      }}
                      className="w-20 min-h-[40px] rounded-lg border border-[#9AB6E0] bg-white text-center text-sm font-bold font-num text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                  {str.reasonLabel}
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={2}
                  value={editReason}
                  onChange={(e) => {
                    setEditReason(e.target.value);
                    setActionError(null);
                  }}
                  placeholder={str.reasonPlaceholder}
                  className="w-full rounded-xl border border-[#9AB6E0] p-3 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
              </div>

              {actionError && (
                <div className="rounded-xl bg-red-50 border border-red-300 px-3 py-2 text-xs font-bold text-[#C9332B] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pb-safe">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditTarget(null)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#4A6691] hover:bg-[#F4F8FD] cursor-pointer"
                >
                  {str.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || editReason.trim().length < 3}
                  className="flex-[1.5] min-h-[44px] rounded-xl bg-[#1B4D9E] text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit ? str.processing : str.saveQuantitiesBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
