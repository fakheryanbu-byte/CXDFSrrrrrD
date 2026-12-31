import type { BatchRecord, BatchStatus, MonthlyReportResponse } from '../types';

const DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

export function toEnglishDigits(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

export function isValidSaudiMobile(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const cleaned = toEnglishDigits(phone).trim();
  return /^05\d{8}$/.test(cleaned);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return toEnglishDigits(`${y}-${m}-${d}`);
}

export function nextDayISO(dateStr: string): string {
  const parts = toEnglishDigits(dateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return todayISO();
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  dt.setDate(dt.getDate() + 1);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return toEnglishDigits(`${y}-${m}-${d}`);
}

export function currentMonthISO(): string {
  return todayISO().slice(0, 7);
}

export function formatDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return toEnglishDigits(iso);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return toEnglishDigits(`${y}-${m}-${d} ${hh}:${mm}`);
}

export function formatSAR(amount: number): string {
  const num = toEnglishDigits(
    Number(amount || 0).toLocaleString('en-US-u-nu-latn', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
  );
  return `${num} ر.س`;
}

export function formatPriceShort(price: number): string {
  return toEnglishDigits(
    Number(price).toLocaleString('en-US-u-nu-latn', {
      minimumFractionDigits: price % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }),
  );
}

export function statusLabel(status: BatchStatus): string {
  switch (status) {
    case 'in_laundry':
      return 'في المغسلة';
    case 'partially_received':
      return 'مستلم جزئيًا';
    case 'fully_received':
      return 'مستلم بالكامل';
    case 'completed_with_issues':
      return 'مكتمل مع تالف أو نواقص';
    case 'cancelled':
      return 'ملغاة';
  }
}

export function statusTextColor(status: BatchStatus): string {
  switch (status) {
    case 'in_laundry':
      return 'text-amber-700';
    case 'partially_received':
      return 'text-sky-700';
    case 'fully_received':
      return 'text-emerald-700';
    case 'completed_with_issues':
      return 'text-orange-700';
    case 'cancelled':
      return 'text-[#C9332B]';
  }
}

export function sanitizeWhatsAppPhone(raw: string): string {
  const digits = toEnglishDigits(raw).replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) {
    return `966${digits.slice(1)}`;
  }
  if (digits.startsWith('5') && digits.length === 9) {
    return `966${digits}`;
  }
  return digits;
}

export function buildWhatsAppMessage(batch: BatchRecord, hotelName: string): string {
  const headerHotel = toEnglishDigits(batch.hotelName || hotelName);
  const lines: string[] = [
    `*${headerHotel}*`,
    `━━━━━━━━━━━━━━━━`,
    `رقم الدفعة: #${batch.batchNumber}`,
    `الفندق: ${headerHotel}`,
    `المغسلة: ${toEnglishDigits(batch.laundryName)}`,
    `تاريخ التسليم: ${toEnglishDigits(batch.deliveryDate)}`,
    `الاستلام المتوقع: ${toEnglishDigits(batch.expectedReturnDate)}`,
  ];

  if (batch.roomsCount !== null && batch.roomsCount !== undefined) {
    lines.push(`عدد الغرف: ${batch.roomsCount}`);
  }
  lines.push(`━━━━━━━━━━━━━━━━`);
  lines.push(`*الأصناف والكميات:*`);

  for (const it of batch.items) {
    lines.push(
      `• ${toEnglishDigits(it.itemNameAr)}: ${it.deliveredQty} قطعة = ${formatPriceShort(it.lineTotal)} ر.س`,
    );
  }

  lines.push(`━━━━━━━━━━━━━━━━`);
  lines.push(`إجمالي القطع: ${batch.totalPieces} قطعة`);
  lines.push(`الإجمالي: ${formatSAR(batch.totalAmount)}`);

  if (batch.status === 'cancelled') {
    lines.push(`الحالة: ملغاة`);
    if (batch.cancelReason) {
      lines.push(`سبب الإلغاء: ${toEnglishDigits(batch.cancelReason)}`);
    }
  } else if (batch.status !== 'in_laundry') {
    lines.push(`حالة الاستلام: ${statusLabel(batch.status)}`);
    const parts = [`المستلم: ${batch.totalReceived}`];
    if (batch.totalInLaundry > 0) parts.push(`في المغسلة: ${batch.totalInLaundry}`);
    if (batch.totalMissing > 0) parts.push(`الناقص: ${batch.totalMissing}`);
    if (batch.totalDamaged > 0) parts.push(`التالف: ${batch.totalDamaged}`);
    lines.push(parts.join(' | '));
  }

  if (batch.notes) {
    lines.push(`ملاحظات: ${toEnglishDigits(batch.notes)}`);
  }

  return toEnglishDigits(lines.join('\n'));
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const clean = sanitizeWhatsAppPhone(phone);
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}

function escapeXml(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildExcelWorksheet(
  name: string,
  headers: string[],
  rows: Array<Array<string | number>>,
): string {
  const headerXml = `<Row ss:StyleID="Header">${headers
    .map((h) => `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('')}</Row>`;

  const bodyXml = rows
    .map(
      (row) =>
        `<Row>${row
          .map((cell) => {
            const isNum = typeof cell === 'number' && Number.isFinite(cell);
            const type = isNum ? 'Number' : 'String';
            return `<Cell><Data ss:Type="${type}">${escapeXml(cell)}</Data></Cell>`;
          })
          .join('')}</Row>`,
    )
    .join('');

  return `<Worksheet ss:Name="${escapeXml(name)}" ss:RightToLeft="1"><Table>${headerXml}${bodyXml}</Table></Worksheet>`;
}

export function exportMonthlyReportExcel(report: MonthlyReportResponse): void {
  const summaryHeaders = [
    'المغسلة',
    'العنوان',
    'عدد الدفعات',
    'إجمالي المسلّم',
    'إجمالي المستلم',
    'في المغسلة',
    'النواقص',
    'التوالف',
    'مستحق المغسلة (ر.س)',
    'قيمة التالف — للعلم فقط دون خصم (ر.س)',
    'قيمة الناقص — للعلم فقط دون خصم (ر.س)',
  ];
  const summaryRows: Array<Array<string | number>> = report.laundries.map((l) => [
    l.laundryName,
    l.laundryAddress,
    l.batchesCount,
    l.totalDelivered,
    l.totalReceived,
    l.totalInLaundry,
    l.totalMissing,
    l.totalDamaged,
    l.totalAmount,
    l.totalDamagedValue,
    l.totalMissingValue,
  ]);
  summaryRows.push([
    'الإجمالي العام',
    '',
    report.totals.batchesCount,
    report.totals.totalDelivered,
    report.totals.totalReceived,
    report.totals.totalInLaundry,
    report.totals.totalMissing,
    report.totals.totalDamaged,
    report.totals.totalAmount,
    report.totals.totalDamagedValue,
    report.totals.totalMissingValue,
  ]);
  // Dedicated info-only summary lines at bottom (no deduction from laundry due)
  summaryRows.push(['', '', '', '', '', '', '', '', '', '', '']);
  summaryRows.push([
    'قيمة التالف (للعلم فقط دون خصم من مستحق المغسلة)',
    '',
    '',
    '',
    '',
    '',
    '',
    report.totals.totalDamaged,
    report.totals.totalDamagedValue,
    '',
    '',
  ]);
  summaryRows.push([
    'قيمة الناقص (للعلم فقط دون خصم من مستحق المغسلة)',
    '',
    '',
    '',
    '',
    '',
    report.totals.totalMissing,
    '',
    report.totals.totalMissingValue,
    '',
    '',
  ]);

  const batchHeaders = [
    'رقم الدفعة',
    'الفندق',
    'المغسلة',
    'تاريخ التسليم',
    'الاستلام المتوقع',
    'الاستلام الفعلي',
    'عدد الغرف',
    'العامل',
    'المستلم (الموظف)',
    'الحالة',
    'المسلّم',
    'المستلم',
    'في المغسلة',
    'الناقص',
    'التالف',
    'مستحق المغسلة (ر.س)',
    'قيمة التالف للعلم (ر.س)',
    'قيمة الناقص للعلم (ر.س)',
    'ملاحظات',
  ];
  const batchRows: Array<Array<string | number>> = report.laundries.flatMap((l) =>
    l.batches.map((b) => [
      b.batchNumber,
      b.hotelName,
      b.laundryName,
      b.deliveryDate,
      b.expectedReturnDate,
      b.actualReturnDate ?? '-',
      b.roomsCount ?? '-',
      b.workerName,
      b.receivedByName ?? '-',
      statusLabel(b.status),
      b.totalPieces,
      b.totalReceived,
      b.totalInLaundry,
      b.totalMissing,
      b.totalDamaged,
      b.totalAmount,
      b.damagedValue,
      b.missingValue,
      b.notes ?? '',
    ]),
  );

  const itemHeaders = [
    'المغسلة',
    'الصنف (عربي)',
    'الصنف (إنجليزي)',
    'المسلّم',
    'المستلم',
    'في المغسلة',
    'الناقص',
    'التالف',
    'الإجمالي (ر.س)',
    'قيمة التالف للعلم (ر.س)',
    'قيمة الناقص للعلم (ر.س)',
  ];
  const itemRows: Array<Array<string | number>> = report.laundries.flatMap((l) =>
    l.itemBreakdown.map((it) => [
      l.laundryName,
      it.itemNameAr,
      it.itemNameEn,
      it.deliveredQty,
      it.receivedQty,
      it.inLaundryQty,
      it.missingQty,
      it.damagedQty,
      it.totalAmount,
      it.damagedValue,
      it.missingValue,
    ]),
  );

  const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1B4D9E" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 ${buildExcelWorksheet('ملخص المغاسل', summaryHeaders, summaryRows)}
 ${buildExcelWorksheet('تفصيل الدفعات', batchHeaders, batchRows)}
 ${buildExcelWorksheet('تفصيل الأصناف', itemHeaders, itemRows)}
</Workbook>`;

  const blob = new Blob([workbookXml], {
    type: 'application/vnd.ms-excel;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `كشف_المغاسل_${report.month}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
