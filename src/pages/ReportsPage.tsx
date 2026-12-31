import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, FileSpreadsheet, Info, Printer, RefreshCw } from 'lucide-react';
import type { Hotel, Laundry, MonthlyReportResponse } from '../types';
import { api } from '../lib/api';
import {
  currentMonthISO,
  exportMonthlyReportExcel,
  statusTextColor,
  toEnglishDigits,
} from '../lib/format';
import {
  formatMoney,
  localizeAddress,
  localizeHotelName,
  localizeItemName,
  localizeLaundryName,
  localizeStatus,
  t,
  type AppLang,
} from '../lib/i18n';

interface ReportsPageProps {
  lang: AppLang;
  hotels: Hotel[];
  laundries: Laundry[];
}

const MONTH_NUMBERS = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
];

const YEAR_OPTIONS = ['2024', '2025', '2026', '2027', '2028', '2029', '2030'];

export const ReportsPage: React.FC<ReportsPageProps> = ({ lang, hotels, laundries }) => {
  const str = t(lang);
  const initialYM = currentMonthISO().split('-');
  const [selectedYear, setSelectedYear] = useState<string>(initialYM[0] || '2026');
  const [selectedMonthNum, setSelectedMonthNum] = useState<string>(initialYM[1] || '01');
  const month = `${selectedYear}-${selectedMonthNum}`;

  const [hotelId, setHotelId] = useState<string>('all');
  const [laundryId, setLaundryId] = useState<string>('all');
  const [report, setReport] = useState<MonthlyReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getMonthlyReport(month, laundryId, hotelId);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.loadError);
    } finally {
      setLoading(false);
    }
  }, [month, laundryId, hotelId, str.loadError]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  return (
    <div className="space-y-6 pb-8">
      {/* Screen Header & Controls */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1B4D9E]">{str.reportsTitle}</h1>
          <p className="mt-0.5 text-sm text-[#4A6691]">{str.reportsSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!report}
            onClick={() => report && exportMonthlyReportExcel(report)}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{str.exportExcel}</span>
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={() => window.print()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#1B4D9E] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#153D7E] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>{str.printPdf}</span>
          </button>
        </div>
      </div>

      {/* Filters (Year & Month selectors always using English 0-9 digits) */}
      <div className="no-print rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">{str.yearLabel}</label>
          <select
            lang="en"
            dir="ltr"
            value={selectedYear}
            onChange={(e) => setSelectedYear(toEnglishDigits(e.target.value))}
            className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm font-bold font-num text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
          >
            {YEAR_OPTIONS.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">{str.monthLabel}</label>
          <select
            lang="en"
            dir="ltr"
            value={selectedMonthNum}
            onChange={(e) => setSelectedMonthNum(toEnglishDigits(e.target.value))}
            className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3 text-sm font-bold font-num text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
          >
            {MONTH_NUMBERS.map((m) => (
              <option key={m} value={m}>
                {m} ({selectedYear}-{m})
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">{str.hotelLabel}</label>
          <select
            value={hotelId}
            onChange={(e) => setHotelId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
          >
            <option value="all">{str.allHotels}</option>
            {hotels.map((h) => (
              <option key={h.id} value={String(h.id)}>
                {localizeHotelName(h.name, lang)}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-bold text-[#1B4D9E] mb-1.5">{str.laundryLabel}</label>
          <select
            value={laundryId}
            onChange={(e) => setLaundryId(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#9AB6E0] bg-white px-3.5 text-sm text-[#14346B] focus:border-[#1B4D9E] focus:outline-none"
          >
            <option value="all">{str.allLaundries}</option>
            {laundries.map((l) => (
              <option key={l.id} value={String(l.id)}>
                {localizeLaundryName(l.name, lang)}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <button
            type="button"
            onClick={() => void loadReport()}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1B4D9E] bg-white px-4 py-2 text-sm font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{str.refresh}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-xl bg-red-50 border border-red-300 p-4 flex items-center gap-2.5 text-sm font-medium text-red-800">
          <AlertCircle className="w-5 h-5 text-[#C9332B] shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !report && (
        <div className="invoice-sheet rounded-2xl p-10 text-center text-sm text-[#4A6691]">
          {str.loadingReport}
        </div>
      )}

      {report && (
        <div className="space-y-6">
          {/* Print Header */}
          <div className="hidden print-only border-b-2 border-[#1B4D9E] pb-4 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-[#1B4D9E]">{str.appSystemName}</h1>
                <p className="text-sm text-[#14346B] mt-1">
                  {localizeHotelName(report.hotelName, lang)} — {str.monthlyStatementSubtitle}
                </p>
              </div>
              <div className="text-end text-sm font-num">
                <div>
                  {str.monthLabel}:{' '}
                  <strong lang="en" dir="ltr" className="text-[#1B4D9E]">
                    {toEnglishDigits(report.month)}
                  </strong>
                </div>
                <div className="text-xs text-[#4A6691] mt-0.5">
                  {str.printDate} {new Date().toISOString().slice(0, 10)}
                </div>
              </div>
            </div>
          </div>

          {/* Overall Totals Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            <div className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4">
              <div className="text-xs text-[#4A6691]">{str.invoicesCount}</div>
              <div lang="en" dir="ltr" className="mt-1 text-xl font-bold text-[#14346B] font-num">
                {report.totals.batchesCount}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4">
              <div className="text-xs text-[#4A6691]">{str.totalDelivered}</div>
              <div lang="en" dir="ltr" className="mt-1 text-xl font-bold text-[#14346B] font-num">
                {report.totals.totalDelivered}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4">
              <div className="text-xs text-[#4A6691]">{str.totalReceived}</div>
              <div lang="en" dir="ltr" className="mt-1 text-xl font-bold text-emerald-700 font-num">
                {report.totals.totalReceived}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4">
              <div className="text-xs text-[#4A6691]">{str.totalInLaundry}</div>
              <div lang="en" dir="ltr" className="mt-1 text-xl font-bold text-[#1B4D9E] font-num">
                {report.totals.totalInLaundry}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4">
              <div className="text-xs text-[#4A6691]">{str.totalMissing}</div>
              <div lang="en" dir="ltr" className="mt-1 text-xl font-bold text-[#C9332B] font-num">
                {report.totals.totalMissing}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#C4D7F2] shadow-[0_1px_2px_rgba(27,77,158,0.04)] p-4">
              <div className="text-xs text-[#4A6691]">{str.totalDamaged}</div>
              <div lang="en" dir="ltr" className="mt-1 text-xl font-bold text-amber-700 font-num">
                {report.totals.totalDamaged}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-2xl bg-[#1B4D9E] text-white p-4">
              <div className="text-xs text-blue-100">{str.monthlyDue}</div>
              <div lang="en" dir="ltr" className="mt-1 text-lg sm:text-xl font-bold font-num">
                {formatMoney(report.totals.totalAmount, lang)}
              </div>
            </div>
          </div>

          {/* Informational Damaged & Missing Values Strip (Never deducted from laundry due) */}
          <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-white border border-amber-200 px-4 py-3">
              <div>
                <div className="text-xs font-bold text-amber-900">{str.damagedValueInfoLabel}</div>
                <div className="text-[11px] text-amber-700 mt-0.5 flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>{str.infoOnlyNoDeduction}</span>
                </div>
              </div>
              <div lang="en" dir="ltr" className="font-num text-base font-bold text-amber-800 shrink-0">
                {formatMoney(report.totals.totalDamagedValue, lang)}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-white border border-red-200 px-4 py-3">
              <div>
                <div className="text-xs font-bold text-[#C9332B]">{str.missingValueInfoLabel}</div>
                <div className="text-[11px] text-red-700 mt-0.5 flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>{str.infoOnlyNoDeduction}</span>
                </div>
              </div>
              <div lang="en" dir="ltr" className="font-num text-base font-bold text-[#C9332B] shrink-0">
                {formatMoney(report.totals.totalMissingValue, lang)}
              </div>
            </div>
          </div>

          {/* Per-Laundry Statement Sections */}
          {report.laundries.map((l) => (
            <section
              key={l.laundryId}
              className="print-break-inside-avoid invoice-sheet rounded-2xl overflow-hidden"
            >
              <div className="bg-[#1B4D9E] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold">
                    {localizeLaundryName(l.laundryName, lang)}
                  </h2>
                  <div className="text-xs text-blue-100 mt-0.5">
                    {localizeAddress(l.laundryAddress, lang) || str.noAddress} · {str.invoicesCount}:{' '}
                    <span lang="en" dir="ltr" className="font-num font-bold text-white">
                      {l.batchesCount}
                    </span>
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-xs text-blue-100">{str.monthlyDue}</div>
                  <div lang="en" dir="ltr" className="text-xl font-bold font-num">
                    {formatMoney(l.totalAmount, lang)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 px-5 py-3.5 bg-[#EBF3FC] border-b border-[#C4D7F2] text-xs sm:text-sm">
                <div>
                  {str.deliveredLabel}:{' '}
                  <strong lang="en" dir="ltr" className="font-num text-[#14346B]">
                    {l.totalDelivered}
                  </strong>
                </div>
                <div>
                  {str.receivedLabel}:{' '}
                  <strong lang="en" dir="ltr" className="font-num text-emerald-700">
                    {l.totalReceived}
                  </strong>
                </div>
                <div>
                  {str.inLaundryLabel}:{' '}
                  <strong lang="en" dir="ltr" className="font-num text-[#1B4D9E]">
                    {l.totalInLaundry}
                  </strong>
                </div>
                <div>
                  {str.missingLabel}:{' '}
                  <strong lang="en" dir="ltr" className="font-num text-[#C9332B]">
                    {l.totalMissing}
                  </strong>
                </div>
                <div>
                  {str.damagedLabel}:{' '}
                  <strong lang="en" dir="ltr" className="font-num text-amber-700">
                    {l.totalDamaged}
                  </strong>
                </div>
              </div>

              {/* Per-Laundry Informational Damaged & Missing Value Rows */}
              <div className="px-5 py-2.5 bg-amber-50/50 border-b border-[#C4D7F2] flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs">
                <div className="text-amber-900">
                  <span className="font-semibold">{str.damagedValueInfoLabel}: </span>
                  <strong lang="en" dir="ltr" className="font-num">
                    {formatMoney(l.totalDamagedValue, lang)}
                  </strong>
                </div>
                <div className="text-[#C9332B]">
                  <span className="font-semibold">{str.missingValueInfoLabel}: </span>
                  <strong lang="en" dir="ltr" className="font-num">
                    {formatMoney(l.totalMissingValue, lang)}
                  </strong>
                </div>
              </div>

              {l.batches.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#4A6691] bg-white">
                  {str.noBatchesInMonth}
                </div>
              ) : (
                <div className="p-5 space-y-5 bg-white">
                  {/* Items Summary Table */}
                  <div>
                    <h3 className="text-xs font-bold text-[#1B4D9E] mb-2">
                      {str.itemsMonthlySummary}
                    </h3>
                    <div className="overflow-x-auto border border-[#1B4D9E] rounded-xl">
                      <table className="w-full text-start text-xs sm:text-sm">
                        <thead className="bg-[#EBF3FC] border-b border-[#1B4D9E] text-[#1B4D9E]">
                          <tr>
                            <th className="py-2.5 px-3 font-bold text-start">{str.colDescription}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.deliveredLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.receivedLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.inLaundryLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.missingLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.damagedLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-end">{str.colAmount}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#C4D7F2]">
                          {l.itemBreakdown.map((it) => (
                            <tr key={it.itemId}>
                              <td className="py-2.5 px-3 font-bold text-[#14346B]">
                                {localizeItemName(it.itemNameAr, it.itemNameEn, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-num font-bold text-[#14346B]">
                                {it.deliveredQty}
                              </td>
                              <td className="py-2.5 px-3 text-center font-num text-emerald-700">
                                {it.receivedQty}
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
                              <td
                                className={`py-2.5 px-3 text-center font-num font-bold ${
                                  it.damagedQty > 0 ? 'text-amber-700' : 'text-[#9AB6E0]'
                                }`}
                              >
                                {it.damagedQty}
                              </td>
                              <td className="py-2.5 px-3 text-end font-num font-bold text-[#1B4D9E]">
                                {formatMoney(it.totalAmount, lang)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Batches Table */}
                  <div>
                    <h3 className="text-xs font-bold text-[#1B4D9E] mb-2">
                      {str.invoicesBreakdown}
                    </h3>
                    <div className="overflow-x-auto border border-[#1B4D9E] rounded-xl">
                      <table className="w-full text-start text-xs sm:text-sm">
                        <thead className="bg-[#EBF3FC] border-b border-[#1B4D9E] text-[#1B4D9E]">
                          <tr>
                            <th className="py-2.5 px-3 font-bold text-start">{str.invoiceLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-start">{str.hotelLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-start">{str.deliveryDate}</th>
                            <th className="py-2.5 px-3 font-bold text-start">{str.workerName}</th>
                            <th className="py-2.5 px-3 font-bold text-start">{str.statusCol}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.deliveredLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.receivedLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.inLaundryLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.missingLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-center">{str.damagedLabel}</th>
                            <th className="py-2.5 px-3 font-bold text-end">{str.colAmount}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#C4D7F2]">
                          {l.batches.map((b) => (
                            <tr key={b.id}>
                              <td className="py-2.5 px-3 font-num font-bold text-[#C9332B]">
                                #{String(b.batchNumber).padStart(4, '0')}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-[#14346B]">
                                {localizeHotelName(b.hotelName, lang)}
                              </td>
                              <td className="py-2.5 px-3 font-num text-[#4A6691]">{b.deliveryDate}</td>
                              <td className="py-2.5 px-3 text-[#14346B]">{b.workerName}</td>
                              <td className={`py-2.5 px-3 font-bold ${statusTextColor(b.status)}`}>
                                {localizeStatus(b.status, lang)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-num text-[#14346B]">
                                {b.totalPieces}
                              </td>
                              <td className="py-2.5 px-3 text-center font-num text-emerald-700">
                                {b.totalReceived}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-center font-num font-bold ${
                                  b.totalInLaundry > 0 ? 'text-[#1B4D9E]' : 'text-[#9AB6E0]'
                                }`}
                              >
                                {b.totalInLaundry}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-center font-num font-bold ${
                                  b.totalMissing > 0 ? 'text-[#C9332B]' : 'text-[#9AB6E0]'
                                }`}
                              >
                                {b.totalMissing}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-center font-num font-bold ${
                                  b.totalDamaged > 0 ? 'text-amber-700' : 'text-[#9AB6E0]'
                                }`}
                              >
                                {b.totalDamaged}
                              </td>
                              <td className="py-2.5 px-3 text-end font-num font-bold text-[#1B4D9E]">
                                {formatMoney(b.totalAmount, lang)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </section>
          ))}

          {/* Print Signature Footer */}
          <div className="hidden print-only pt-10 grid grid-cols-3 gap-6 text-center text-sm text-[#14346B]">
            <div>
              <div className="font-bold text-[#1B4D9E]">{str.linenOfficer}</div>
              <div className="mt-8 border-t border-[#9AB6E0] pt-1">{str.signature}</div>
            </div>
            <div>
              <div className="font-bold text-[#1B4D9E]">{str.laundryRep}</div>
              <div className="mt-8 border-t border-[#9AB6E0] pt-1">{str.signature}</div>
            </div>
            <div>
              <div className="font-bold text-[#1B4D9E]">{str.hotelMgmt}</div>
              <div className="mt-8 border-t border-[#9AB6E0] pt-1">{str.approval}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
