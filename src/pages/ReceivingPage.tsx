import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Clock,
  Lock,
  MessageCircle,
  Minus,
  PackageCheck,
  Plus,
  Save,
  Unlock,
  X,
} from 'lucide-react';
import type { BatchRecord, BatchStatus } from '../types';
import { api } from '../lib/api';
import { formatDateTimeShort, statusTextColor, toEnglishDigits } from '../lib/format';
import {
  formatMoney,
  formatShortMoney,
  localizeHotelName,
  localizeItemName,
  localizeLaundryName,
  localizeStatus,
  t,
  type AppLang,
} from '../lib/i18n';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface ReceivingPageProps {
  lang: AppLang;
  batches: BatchRecord[];
  initialBatchId?: number | null;
  isAdminAccount: boolean;
  isAdminUnlocked: boolean;
  onRequestUnlock: () => void;
  onBatchUpdated: (updated: BatchRecord) => void;
  onOpenWhatsApp: (batch: BatchRecord) => void;
}

interface LineEdit {
  receivedQty: number;
  damagedQty: number;
}

export const ReceivingPage: React.FC<ReceivingPageProps> = ({
  lang,
  batches,
  initialBatchId,
  isAdminAccount,
  isAdminUnlocked,
  onRequestUnlock,
  onBatchUpdated,
  onOpenWhatsApp,
}) => {
  const str = t(lang);
  const [showCompleted, setShowCompleted] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(initialBatchId ?? null);
  const [edits, setEdits] = useState<Record<number, LineEdit>>({});
  const [receiveNotes, setReceiveNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [showCloseMissingConfirm, setShowCloseMissingConfirm] = useState(false);
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  // Preserve unsaved user edits during 30s background refreshes
  const dirtyRef = useRef(false);
  const lastLoadedBatchIdRef = useRef<number | null>(null);

  const visibleBatches = useMemo(() => {
    const filtered = showCompleted
      ? batches.filter((b) => b.status !== 'cancelled')
      : batches.filter((b) => b.status === 'in_laundry' || b.status === 'partially_received');

    // Overdue open batches appear FIRST (highest overdueDays first), then newest batchNumber
    return [...filtered].sort((a, b) => {
      const aOverdue = a.overdueDays > 0 ? 1 : 0;
      const bOverdue = b.overdueDays > 0 ? 1 : 0;
      if (aOverdue !== bOverdue) return bOverdue - aOverdue;
      if (a.overdueDays !== b.overdueDays) return b.overdueDays - a.overdueDays;
      return b.batchNumber - a.batchNumber;
    });
  }, [batches, showCompleted]);

  useEffect(() => {
    if (initialBatchId) {
      setSelectedBatchId(initialBatchId);
      const found = batches.find((b) => b.id === initialBatchId);
      if (
        found &&
        (found.status === 'fully_received' || found.status === 'completed_with_issues')
      ) {
        setShowCompleted(true);
      }
    }
  }, [initialBatchId, batches]);

  useEffect(() => {
    if (selectedBatchId && batches.some((b) => b.id === selectedBatchId)) return;
    if (visibleBatches.length > 0) {
      setSelectedBatchId(visibleBatches[0].id);
    } else {
      setSelectedBatchId(null);
    }
  }, [visibleBatches, selectedBatchId, batches]);

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId) ?? null,
    [batches, selectedBatchId],
  );

  const syncFormFromBatch = (batch: BatchRecord) => {
    const nextEdits: Record<number, LineEdit> = {};
    for (const item of batch.items) {
      nextEdits[item.id] = {
        receivedQty: item.receivedQty,
        damagedQty: item.damagedQty,
      };
    }
    setEdits(nextEdits);
    setReceiveNotes(batch.receiveNotes ?? '');
    dirtyRef.current = false;
    lastLoadedBatchIdRef.current = batch.id;
  };

  useEffect(() => {
    if (!selectedBatch) return;
    const switchedBatch = lastLoadedBatchIdRef.current !== selectedBatch.id;
    if (switchedBatch) {
      syncFormFromBatch(selectedBatch);
      setError(null);
      setSavedNotice(null);
    } else if (!dirtyRef.current) {
      syncFormFromBatch(selectedBatch);
    }
  }, [selectedBatch]);

  const isLocked = Boolean(
    selectedBatch && (selectedBatch.isReceivingClosed || selectedBatch.status === 'cancelled'),
  );

  const updateLine = (
    batchItemId: number,
    deliveredQty: number,
    field: 'receivedQty' | 'damagedQty',
    nextVal: number,
  ) => {
    if (isLocked) return;
    setError(null);
    setSavedNotice(null);
    dirtyRef.current = true;
    const safeVal = Math.max(0, Math.floor(nextVal));
    setEdits((prev) => {
      const current = prev[batchItemId] ?? { receivedQty: 0, damagedQty: 0 };
      const other = field === 'receivedQty' ? current.damagedQty : current.receivedQty;
      const clamped = Math.min(safeVal, Math.max(0, deliveredQty - other));
      return {
        ...prev,
        [batchItemId]: {
          ...current,
          [field]: clamped,
        },
      };
    });
  };

  const markAllReceivedClean = () => {
    if (!selectedBatch || isLocked) return;
    setError(null);
    setSavedNotice(null);
    dirtyRef.current = true;
    const next: Record<number, LineEdit> = {};
    for (const item of selectedBatch.items) {
      next[item.id] = { receivedQty: item.deliveredQty, damagedQty: 0 };
    }
    setEdits(next);
  };

  const liveStats = useMemo(() => {
    if (!selectedBatch) {
      return {
        delivered: 0,
        received: 0,
        damaged: 0,
        remaining: 0,
        inLaundry: 0,
        missing: 0,
        status: 'in_laundry' as BatchStatus,
      };
    }
    let delivered = 0;
    let received = 0;
    let damaged = 0;
    for (const item of selectedBatch.items) {
      const ed = edits[item.id] ?? { receivedQty: item.receivedQty, damagedQty: item.damagedQty };
      delivered += item.deliveredQty;
      received += ed.receivedQty;
      damaged += ed.damagedQty;
    }
    const remaining = Math.max(0, delivered - received - damaged);
    const missing = selectedBatch.closedWithMissing ? remaining : 0;
    const inLaundry = selectedBatch.closedWithMissing ? 0 : remaining;

    let status: BatchStatus = 'in_laundry';
    if (selectedBatch.status === 'cancelled') {
      status = 'cancelled';
    } else if (selectedBatch.closedWithMissing) {
      status = remaining > 0 || damaged > 0 ? 'completed_with_issues' : 'fully_received';
    } else if (received + damaged === 0) {
      status = 'in_laundry';
    } else if (remaining === 0) {
      status = damaged > 0 ? 'completed_with_issues' : 'fully_received';
    } else {
      status = 'partially_received';
    }

    return { delivered, received, damaged, remaining, inLaundry, missing, status };
  }, [selectedBatch, edits]);

  const submitReceiving = async (closeWithMissing: boolean) => {
    if (!selectedBatch || isLocked) return;
    setError(null);
    setSavedNotice(null);

    const payloadItems = selectedBatch.items.map((item) => {
      const ed = edits[item.id] ?? { receivedQty: 0, damagedQty: 0 };
      return {
        batchItemId: item.id,
        receivedQty: ed.receivedQty,
        damagedQty: ed.damagedQty,
      };
    });

    for (const item of selectedBatch.items) {
      const ed = edits[item.id] ?? { receivedQty: 0, damagedQty: 0 };
      if (ed.receivedQty < 0 || ed.damagedQty < 0) {
        setError(str.errNoNegative);
        return;
      }
      if (ed.receivedQty + ed.damagedQty > item.deliveredQty) {
        setError(str.errExceedsDelivered);
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await api.receiveBatch(selectedBatch.id, {
        receiveNotes: receiveNotes.trim(),
        items: payloadItems,
        closeWithMissing,
      });
      setShowCloseMissingConfirm(false);
      syncFormFromBatch(updated);
      onBatchUpdated(updated);
      setSavedNotice(
        `${str.savedReceivingMsg} ${localizeStatus(updated.status, lang)} (${str.inLaundryLabel}: ${updated.totalInLaundry} · ${str.missingLabel}: ${updated.totalMissing} · ${str.damagedLabel}: ${updated.totalDamaged})`,
      );
    } catch (err) {
      setShowCloseMissingConfirm(false);
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    const trimmed = reopenReason.trim();
    if (trimmed.length < 3) {
      setError(str.reasonRequiredErr);
      return;
    }

    setReopening(true);
    setError(null);
    try {
      const updated = await api.reopenBatch(selectedBatch.id, trimmed);
      setShowReopenModal(false);
      setReopenReason('');
      syncFormFromBatch(updated);
      onBatchUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setReopening(false);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1B4D9E]">{str.receivingTitle}</h1>
          <p className="mt-0.5 text-sm text-[#4A6691]">{str.receivingSubtitle}</p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EBF3FC] border border-[#C4D7F2] rounded-xl">
          <button
            type="button"
            onClick={() => setShowCompleted(false)}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
              !showCompleted ? 'bg-[#1B4D9E] text-white shadow-xs' : 'text-[#4A6691] hover:text-[#1B4D9E]'
            }`}
          >
            {str.pendingReceive}
          </button>
          <button
            type="button"
            onClick={() => setShowCompleted(true)}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap ${
              showCompleted ? 'bg-[#1B4D9E] text-white shadow-xs' : 'text-[#4A6691] hover:text-[#1B4D9E]'
            }`}
          >
            {str.allBatches}
          </button>
        </div>
      </div>

      {visibleBatches.length === 0 ? (
        <div className="invoice-sheet rounded-2xl p-8 text-center">
          <PackageCheck className="w-10 h-10 text-[#1B4D9E] mx-auto" />
          <div className="mt-3 text-base font-bold text-[#14346B]">{str.noPendingBatches}</div>
          <p className="mt-1 text-sm text-[#4A6691]">{str.noPendingDesc}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Batch Picker Column (Overdue Batches First) */}
          <div className="lg:col-span-4 space-y-2.5">
            <div className="text-xs font-bold text-[#1B4D9E]">
              {str.chooseInvoice}{' '}
              <span lang="en" dir="ltr" className="font-num">
                ({visibleBatches.length})
              </span>
            </div>
            <div className="space-y-2 max-h-[420px] lg:max-h-[680px] overflow-y-auto px-0.5">
              {visibleBatches.map((b) => {
                const active = b.id === selectedBatch?.id;
                const overdue = b.overdueDays > 0;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBatchId(b.id)}
                    className={`w-full text-start rounded-xl p-3.5 border transition cursor-pointer ${
                      active
                        ? 'bg-[#1B4D9E] text-white border-[#1B4D9E] shadow-xs'
                        : overdue
                          ? 'bg-red-50/70 text-[#14346B] border-red-300 hover:border-[#C9332B]'
                          : 'bg-white text-[#14346B] border-[#C4D7F2] hover:border-[#1B4D9E] shadow-[0_1px_2px_rgba(27,77,158,0.04)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-bold text-sm sm:text-base ${
                          active ? 'text-white' : 'text-[#C9332B]'
                        }`}
                      >
                        {str.invoiceLabel}{' '}
                        <span lang="en" dir="ltr" className="font-num">
                          #{String(b.batchNumber).padStart(4, '0')}
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {overdue && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                              active
                                ? 'bg-amber-400 text-[#14346B]'
                                : 'bg-[#C9332B] text-white'
                            }`}
                          >
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {str.overdueBadgePrefix}{' '}
                              <span lang="en" dir="ltr" className="font-num">
                                {b.overdueDays}
                              </span>{' '}
                              {str.daysUnit}
                            </span>
                          </span>
                        )}
                        {!overdue && (
                          <span
                            className={`text-xs font-bold ${
                              active ? 'text-blue-100' : statusTextColor(b.status)
                            }`}
                          >
                            {localizeStatus(b.status, lang)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className={`mt-1 text-sm font-bold ${active ? 'text-white' : 'text-[#14346B]'}`}>
                      {localizeHotelName(b.hotelName, lang)} · {localizeLaundryName(b.laundryName, lang)}
                    </div>
                    <div
                      className={`mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-num ${
                        active ? 'text-blue-100' : 'text-[#4A6691]'
                      }`}
                    >
                      <span>{b.deliveryDate}</span>
                      <span>·</span>
                      <span>
                        {str.deliveredLabel}: {b.totalPieces}
                      </span>
                      {b.totalInLaundry > 0 && (
                        <>
                          <span>·</span>
                          <span>
                            {str.inLaundryLabel}: {b.totalInLaundry}
                          </span>
                        </>
                      )}
                      {b.totalMissing > 0 && (
                        <>
                          <span>·</span>
                          <span className={active ? 'text-amber-200 font-bold' : 'text-[#C9332B] font-bold'}>
                            {str.missingLabel}: {b.totalMissing}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Batch Receiving Form */}
          {selectedBatch && (
            <div className="lg:col-span-8 space-y-4">
              <div className="invoice-sheet rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-[#C4D7F2] bg-white space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-lg font-bold text-[#14346B]">
                        <span className="font-num text-[#C9332B]">
                          {str.invoiceLabel} #{String(selectedBatch.batchNumber).padStart(4, '0')}
                        </span>
                        <span className="text-[#9AB6E0]">·</span>
                        <span className="text-[#1B4D9E]">
                          {localizeHotelName(selectedBatch.hotelName, lang)}
                        </span>
                        <span className="text-[#9AB6E0]">·</span>
                        <span className="text-base text-[#4A6691]">
                          {localizeLaundryName(selectedBatch.laundryName, lang)}
                        </span>
                        {selectedBatch.overdueDays > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#C9332B] text-white px-2 py-0.5 text-xs font-bold">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {str.overdueBadgePrefix}{' '}
                              <span lang="en" dir="ltr" className="font-num">
                                {selectedBatch.overdueDays}
                              </span>{' '}
                              {str.daysUnit}
                            </span>
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-[#4A6691] flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          {str.deliveryDate}:{' '}
                          <strong className="font-num text-[#14346B]">
                            {selectedBatch.deliveryDate}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>
                          {str.expectedReturnDateLabel}:{' '}
                          <strong className="font-num text-[#14346B]">
                            {selectedBatch.expectedReturnDate}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>
                          {str.workerName}:{' '}
                          <strong className="text-[#14346B]">{selectedBatch.workerName}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          {str.valueLabel}:{' '}
                          <strong className="font-num text-[#1B4D9E]">
                            {formatMoney(selectedBatch.totalAmount, lang)}
                          </strong>
                        </span>
                      </div>
                      {selectedBatch.receivedByName && (
                        <div className="mt-1 text-xs text-emerald-800 font-semibold">
                          {str.receivedByInfoLabel} {selectedBatch.receivedByName}
                          {selectedBatch.receivedAt && (
                            <span lang="en" dir="ltr" className="font-num text-[#4A6691] mx-1.5">
                              ({formatDateTimeShort(selectedBatch.receivedAt)})
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isLocked && (
                        <button
                          type="button"
                          onClick={markAllReceivedClean}
                          className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#1B4D9E] bg-[#EBF3FC] px-3.5 py-2 text-xs font-bold text-[#1B4D9E] hover:bg-[#DCE9FA] cursor-pointer whitespace-nowrap"
                        >
                          <CheckCheck className="w-4 h-4 text-[#1B4D9E]" />
                          <span>{str.markAllClean}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenWhatsApp(selectedBatch)}
                        className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>{str.whatsappShort}</span>
                      </button>
                    </div>
                  </div>

                  {/* Locked Banner + Manager Reopen Button */}
                  {isLocked && (
                    <div className="rounded-xl bg-[#F4F8FD] border border-[#9AB6E0] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2 text-xs sm:text-sm font-bold text-[#14346B]">
                        <Lock className="w-4 h-4 text-[#1B4D9E] shrink-0 mt-0.5" />
                        <span>{str.receivingLockedBanner}</span>
                      </div>
                      {isAdminAccount && selectedBatch.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAdminUnlocked) {
                              onRequestUnlock();
                            } else {
                              setReopenReason('');
                              setError(null);
                              setShowReopenModal(true);
                            }
                          }}
                          className="min-h-[40px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1B4D9E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#153D7E] cursor-pointer whitespace-nowrap"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>{str.reopenReceivingBtn}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Live Counters (Separating In-Laundry vs Missing) */}
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-3 border-t border-[#C4D7F2]">
                    <div>
                      <div className="text-xs text-[#4A6691]">{str.deliveredLabel}</div>
                      <div lang="en" dir="ltr" className="text-lg font-bold text-[#14346B] font-num">
                        {liveStats.delivered}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#4A6691]">{str.receivedLabel}</div>
                      <div lang="en" dir="ltr" className="text-lg font-bold text-emerald-700 font-num">
                        {liveStats.received}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#4A6691]">{str.damagedLabel}</div>
                      <div lang="en" dir="ltr" className="text-lg font-bold text-amber-700 font-num">
                        {liveStats.damaged}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#4A6691]">{str.inLaundryLabel}</div>
                      <div lang="en" dir="ltr" className="text-lg font-bold text-[#1B4D9E] font-num">
                        {liveStats.inLaundry}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#4A6691]">{str.missingLabel}</div>
                      <div lang="en" dir="ltr" className="text-lg font-bold text-[#C9332B] font-num">
                        {liveStats.missing}
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <div className="text-xs text-[#4A6691]">{str.expectedStatus}</div>
                      <div className={`text-xs sm:text-sm font-bold mt-1 ${statusTextColor(liveStats.status)}`}>
                        {localizeStatus(liveStats.status, lang)}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2">
                    <label className="block text-xs font-bold text-[#1B4D9E] mb-1">
                      {str.receiveNotes}
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={receiveNotes}
                      onChange={(e) => {
                        dirtyRef.current = true;
                        setReceiveNotes(e.target.value);
                      }}
                      placeholder={str.receiveNotesPlaceholder}
                      className="w-full min-h-[44px] rounded-xl border border-[#C4D7F2] bg-white px-3 text-sm text-[#14346B] placeholder:text-[#8AA4CC] focus:border-[#1B4D9E] focus:outline-none disabled:bg-[#F4F8FD] disabled:text-[#4A6691]"
                    />
                  </div>
                </div>

                {error && (
                  <div className="mx-4 sm:mx-5 mt-4 rounded-xl bg-red-50 border border-red-300 p-3.5 flex items-center gap-2.5 text-sm font-medium text-red-800">
                    <AlertCircle className="w-5 h-5 text-[#C9332B] shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {savedNotice && (
                  <div className="mx-4 sm:mx-5 mt-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-center gap-2.5 text-sm font-medium text-emerald-800">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span>{savedNotice}</span>
                  </div>
                )}

                {/* Item Receiving Rows */}
                <div className="p-4 sm:p-5 space-y-3 bg-[#F7FAFE]">
                  {selectedBatch.items.map((item) => {
                    const ed = edits[item.id] ?? {
                      receivedQty: item.receivedQty,
                      damagedQty: item.damagedQty,
                    };
                    const remaining = Math.max(0, item.deliveredQty - ed.receivedQty - ed.damagedQty);
                    const itemDisplay = localizeItemName(item.itemNameAr, item.itemNameEn, lang);

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl bg-white border border-[#C4D7F2] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-base font-bold text-[#14346B]">{itemDisplay}</div>
                            <div className="text-xs text-[#4A6691]">
                              {str.savedPrice}{' '}
                              <span className="font-num font-semibold text-[#1B4D9E]">
                                {formatShortMoney(item.unitPrice, lang)}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 text-xs font-num">
                            <span className="text-[#4A6691]">
                              {str.deliveredLabel}:{' '}
                              <strong className="text-[#14346B] text-sm">{item.deliveredQty}</strong>
                            </span>
                            <span className="text-[#9AB6E0]">|</span>
                            {selectedBatch.closedWithMissing ? (
                              <span
                                className={
                                  remaining > 0
                                    ? 'text-[#C9332B] font-bold'
                                    : 'text-emerald-700 font-bold'
                                }
                              >
                                {str.missingLabel}: <span className="text-sm">{remaining}</span>
                              </span>
                            ) : (
                              <span
                                className={
                                  remaining > 0
                                    ? 'text-[#1B4D9E] font-bold'
                                    : 'text-emerald-700 font-bold'
                                }
                              >
                                {str.inLaundryLabel}: <span className="text-sm">{remaining}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* Received Qty */}
                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-[#1B4D9E]">
                              {str.receivedCleanLabel}
                            </label>
                            <div className="flex items-center gap-2" dir="ltr">
                              <button
                                type="button"
                                disabled={isLocked || ed.receivedQty <= 0}
                                onClick={() =>
                                  updateLine(
                                    item.id,
                                    item.deliveredQty,
                                    'receivedQty',
                                    ed.receivedQty - 1,
                                  )
                                }
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#9AB6E0] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] disabled:opacity-35 cursor-pointer"
                                aria-label="-"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <input
                                type="text"
                                lang="en"
                                dir="ltr"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                disabled={isLocked}
                                value={String(ed.receivedQty)}
                                onChange={(e) => {
                                  const clean = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
                                  updateLine(
                                    item.id,
                                    item.deliveredQty,
                                    'receivedQty',
                                    Number(clean || 0),
                                  );
                                }}
                                className="flex-1 min-h-[44px] w-full rounded-xl border border-[#9AB6E0] bg-white text-center text-base font-bold text-[#14346B] font-num focus:border-[#1B4D9E] focus:outline-none disabled:bg-[#F4F8FD]"
                              />
                              <button
                                type="button"
                                disabled={
                                  isLocked || ed.receivedQty + ed.damagedQty >= item.deliveredQty
                                }
                                onClick={() =>
                                  updateLine(
                                    item.id,
                                    item.deliveredQty,
                                    'receivedQty',
                                    ed.receivedQty + 1,
                                  )
                                }
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#1B4D9E] text-white hover:bg-[#153D7E] disabled:opacity-35 cursor-pointer"
                                aria-label="+"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Damaged Qty */}
                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-amber-800">
                              {str.damagedLabel}
                            </label>
                            <div className="flex items-center gap-2" dir="ltr">
                              <button
                                type="button"
                                disabled={isLocked || ed.damagedQty <= 0}
                                onClick={() =>
                                  updateLine(
                                    item.id,
                                    item.deliveredQty,
                                    'damagedQty',
                                    ed.damagedQty - 1,
                                  )
                                }
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#9AB6E0] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] disabled:opacity-35 cursor-pointer"
                                aria-label="-"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <input
                                type="text"
                                lang="en"
                                dir="ltr"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                disabled={isLocked}
                                value={String(ed.damagedQty)}
                                onChange={(e) => {
                                  const clean = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
                                  updateLine(
                                    item.id,
                                    item.deliveredQty,
                                    'damagedQty',
                                    Number(clean || 0),
                                  );
                                }}
                                className="flex-1 min-h-[44px] w-full rounded-xl border border-[#9AB6E0] bg-white text-center text-base font-bold text-[#14346B] font-num focus:border-[#1B4D9E] focus:outline-none disabled:bg-[#F4F8FD]"
                              />
                              <button
                                type="button"
                                disabled={
                                  isLocked || ed.receivedQty + ed.damagedQty >= item.deliveredQty
                                }
                                onClick={() =>
                                  updateLine(
                                    item.id,
                                    item.deliveredQty,
                                    'damagedQty',
                                    ed.damagedQty + 1,
                                  )
                                }
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-35 cursor-pointer"
                                aria-label="+"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {!isLocked && (
                    <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void submitReceiving(false)}
                        className="flex-1 min-h-[50px] flex items-center justify-center gap-2 rounded-xl bg-[#1B4D9E] px-6 py-3 text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 active:scale-[0.98] transition cursor-pointer"
                      >
                        <Save className="w-4 h-4" />
                        <span>{saving ? str.saving : str.saveReceiving}</span>
                      </button>

                      {liveStats.remaining > 0 && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setShowCloseMissingConfirm(true)}
                          className="min-h-[50px] flex items-center justify-center gap-2 rounded-xl border-2 border-[#C9332B] bg-white px-5 py-3 text-sm font-bold text-[#C9332B] hover:bg-red-50 disabled:opacity-50 active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
                        >
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>{str.closeWithMissingBtn}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirm Close with Missing Dialog */}
      <ConfirmDialog
        lang={lang}
        open={showCloseMissingConfirm}
        title={str.closeWithMissingTitle}
        description={str.closeWithMissingDesc}
        confirmLabel={str.confirmCloseWithMissing}
        loading={saving}
        onConfirm={() => void submitReceiving(true)}
        onCancel={() => setShowCloseMissingConfirm(false)}
      />

      {/* Manager Reopen Modal (Mandatory Reason) */}
      {showReopenModal && selectedBatch && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#14346B]/50 p-4 backdrop-blur-xs"
          onClick={() => !reopening && setShowReopenModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border-2 border-[#1B4D9E] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1B4D9E] text-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Unlock className="w-4 h-4" />
                <h2 className="text-sm sm:text-base font-bold">{str.reopenModalTitle}</h2>
              </div>
              <button
                type="button"
                disabled={reopening}
                onClick={() => setShowReopenModal(false)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-blue-100 hover:bg-white/15 cursor-pointer"
                aria-label={str.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReopen} className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[#4A6691] leading-relaxed">
                {str.reopenModalDesc}
              </p>
              <div>
                <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">
                  {str.reasonLabel}
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  placeholder={str.reasonPlaceholder}
                  className="w-full rounded-xl border border-[#9AB6E0] p-3 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={reopening}
                  onClick={() => setShowReopenModal(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#4A6691] hover:bg-[#F4F8FD] cursor-pointer"
                >
                  {str.cancel}
                </button>
                <button
                  type="submit"
                  disabled={reopening || reopenReason.trim().length < 3}
                  className="flex-[1.5] min-h-[44px] rounded-xl bg-[#1B4D9E] text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
                >
                  {reopening ? str.processing : str.confirmReopenBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
