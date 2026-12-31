import type { RestaurantServedOrder } from '../types';
import { toEnglishDigits } from './format';

const OPTIMAL_IMAGE_MAX_DIM = 800;
const OPTIMAL_TARGET_BYTES = 110_000; // ~110 KB target: crisp viewing quality with minimal DB load

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.floor((b64Len * 3) / 4);
}

/**
 * Adaptively encodes a canvas to WebP (preferred for ~35% smaller size at equal visual clarity)
 * or JPEG fallback, preserving crisp viewing quality while targeting <= 110 KB for lightweight DB storage.
 */
export function compressCanvasToOptimalDataUrl(
  canvas: HTMLCanvasElement,
  targetBytes = OPTIMAL_TARGET_BYTES,
): string {
  const tryFormat = (mime: 'image/webp' | 'image/jpeg'): string | null => {
    const qualities = [0.78, 0.72, 0.66, 0.60, 0.54];
    let best = '';
    for (const q of qualities) {
      const encoded = canvas.toDataURL(mime, q);
      if (!encoded.startsWith(`data:${mime};base64,`)) {
        return null; // browser doesn't support this MIME encoder
      }
      best = encoded;
      if (estimateDataUrlBytes(encoded) <= targetBytes) {
        return encoded;
      }
    }
    return best || null;
  };

  const webp = tryFormat('image/webp');
  if (webp) return webp;
  return tryFormat('image/jpeg') ?? canvas.toDataURL('image/jpeg', 0.72);
}

const ARABIC_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const ENGLISH_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getDayNamesForIsoDate(isoDate: string): { dayAr: string; dayEn: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) {
    return { dayAr: '', dayEn: '' };
  }
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const idx = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return {
    dayAr: ARABIC_WEEKDAYS[idx] ?? '',
    dayEn: ENGLISH_WEEKDAYS[idx] ?? '',
  };
}

/**
 * Compresses a browser File into a lightweight crisp WebP/JPEG dataUrl.
 * Defaults to 800px / 110 KB for dish photos; pass maxDim=1200, targetBytes=240_000 for crisp receipt OCR.
 */
export async function compressImageFileToDataUrl(
  file: File,
  options?: { maxDim?: number; targetBytes?: number },
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح (JPG أو PNG أو WebP).');
  }

  const maxDim = options?.maxDim ?? OPTIMAL_IMAGE_MAX_DIM;
  const targetBytes = options?.targetBytes ?? OPTIMAL_TARGET_BYTES;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة ملف الصورة المختار.'));
      el.src = objectUrl;
    });

    let targetW = img.naturalWidth || img.width;
    let targetH = img.naturalHeight || img.height;

    if (targetW > maxDim || targetH > maxDim) {
      const ratio = Math.min(maxDim / targetW, maxDim / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('تعذر معالجة الصورة على هذا المتصفح.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return compressCanvasToOptimalDataUrl(canvas, targetBytes);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Returns true ONLY when the URL is a live kitchen photo uploaded to /api/restaurant/images/:id
 * (and never a static menu asset like /assets/restaurant/...).
 */
export function isFreshKitchenPhotoUrl(
  url: string | null | undefined,
  staticMenuImageUrl?: string | null,
): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!/^\/api\/restaurant\/images\/\d+$/.test(trimmed)) return false;
  if (staticMenuImageUrl && trimmed === staticMenuImageUrl.trim()) return false;
  return true;
}

/**
 * Builds a clean Arabic WhatsApp message for management follow-up containing:
 * Dish Name, Day, Date, Price, Kitchen Staff, and optional Room/Guest info.
 */
export function buildServedDishWhatsAppText(
  order: RestaurantServedOrder,
  hotelName: string,
): string {
  const amount = toEnglishDigits(order.totalAmount.toFixed(2));
  const lines = [
    `*${hotelName} — تقرير وجبة مطعم*`,
    `طلب رقم: #${toEnglishDigits(String(order.orderNumber))}`,
    `──────────────────`,
    `اسم الطبق: ${order.dishNameAr}${order.quantity > 1 ? ` (× ${toEnglishDigits(String(order.quantity))})` : ''}`,
    `اليوم: ${order.servedDayAr}`,
    `التاريخ: ${toEnglishDigits(order.servedDate)}`,
    `السعر: ${amount} ر.س`,
  ];

  if (order.servedByName) {
    lines.push(`إعداد وتقديم: ${order.servedByName}`);
  }
  if (order.roomNumber) {
    lines.push(`رقم الغرفة: ${toEnglishDigits(order.roomNumber)}`);
  }
  if (order.guestName) {
    lines.push(`الضيف: ${order.guestName}`);
  }
  if (order.notes) {
    lines.push(`ملاحظات: ${order.notes}`);
  }
  return lines.join('\n');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a crisp, high-resolution Arabic PNG breakfast/meal report card containing:
 * Fresh Live-Camera Dish Photo + Day + Date + Dish Name + Staff Name + Price — ready for WhatsApp.
 */
export async function renderServedDishCardBlob(
  order: RestaurantServedOrder,
  hotelName: string,
): Promise<Blob> {
  const W = 900;
  const H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Background
  ctx.fillStyle = '#F4F8FD';
  ctx.fillRect(0, 0, W, H);

  // Outer card
  ctx.save();
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#C4D7F2';
  ctx.stroke();
  ctx.restore();

  // Royal Blue Header
  ctx.save();
  drawRoundedRect(ctx, 36, 36, W - 72, 128, 28);
  ctx.fillStyle = '#1B4D9E';
  ctx.fill();
  ctx.fillRect(36, 130, W - 72, 34);
  ctx.restore();

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(`${hotelName} — المطعم`, W - 72, 96);

  ctx.fillStyle = '#CFE0FA';
  ctx.font = '600 22px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(
    `بطاقة وجبة مقدّمة (متابعة الإدارة)  •  رقم #${toEnglishDigits(String(order.orderNumber))}`,
    W - 72,
    138,
  );

  // Fresh Live-Camera Dish Photo Frame (never uses static menu assets)
  const photoX = 72;
  const photoY = 196;
  const photoW = W - 144;
  const photoH = 440;

  ctx.save();
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 22);
  ctx.clip();
  ctx.fillStyle = '#EBF3FC';
  ctx.fillRect(photoX, photoY, photoW, photoH);

  let photoDrawn = false;
  if (isFreshKitchenPhotoUrl(order.dishImageUrl)) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = order.dishImageUrl!;
      });
      // Cover fit
      const scale = Math.max(photoW / img.naturalWidth, photoH / img.naturalHeight);
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const dx = photoX + (photoW - drawW) / 2;
      const dy = photoY + (photoH - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      photoDrawn = true;
    } catch {
      photoDrawn = false;
    }
  }

  if (!photoDrawn) {
    ctx.fillStyle = '#4A6691';
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText('لم تُلتقط صورة حديثة بالكاميرا', photoX + photoW / 2, photoY + photoH / 2 + 10);
  }
  ctx.restore();

  // Dish Name Banner
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#14346B';
  ctx.font = 'bold 40px "IBM Plex Sans Arabic", sans-serif';
  const dishTitle =
    order.quantity > 1
      ? `${order.dishNameAr} (× ${toEnglishDigits(String(order.quantity))})`
      : order.dishNameAr;
  ctx.fillText(dishTitle, W - 72, 696);

  const metaParts: string[] = [];
  if (order.servedByName) metaParts.push(`بواسطة: ${order.servedByName}`);
  if (order.roomNumber) metaParts.push(`غرفة ${toEnglishDigits(order.roomNumber)}`);
  if (order.guestName) metaParts.push(order.guestName);
  if (metaParts.length > 0) {
    ctx.fillStyle = '#4A6691';
    ctx.font = '600 23px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(metaParts.join('  •  '), W - 72, 736);
  }

  // Details Grid (Day, Date, Total Amount)
  const boxY = 768;
  const boxH = 114;
  const gap = 20;
  const colW = (W - 144 - gap) / 2;

  // Day box (Right in RTL)
  drawRoundedRect(ctx, W - 72 - colW, boxY, colW, boxH, 18);
  ctx.fillStyle = '#F4F8FD';
  ctx.fill();
  ctx.strokeStyle = '#C4D7F2';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4A6691';
  ctx.font = '600 22px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('اليوم', W - 96, boxY + 42);
  ctx.fillStyle = '#14346B';
  ctx.font = 'bold 32px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(order.servedDayAr, W - 96, boxY + 88);

  // Date box (Left in RTL)
  drawRoundedRect(ctx, 72, boxY, colW, boxH, 18);
  ctx.fillStyle = '#F4F8FD';
  ctx.fill();
  ctx.strokeStyle = '#C4D7F2';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4A6691';
  ctx.font = '600 22px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('التاريخ', 72 + colW - 24, boxY + 42);
  ctx.fillStyle = '#14346B';
  ctx.font = 'bold 32px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(toEnglishDigits(order.servedDate), 72 + colW - 24, boxY + 88);

  // Total Amount Highlight Box
  const totalY = boxY + boxH + 22;
  const totalH = 108;
  drawRoundedRect(ctx, 72, totalY, W - 144, totalH, 20);
  ctx.fillStyle = '#1B4D9E';
  ctx.fill();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#CFE0FA';
  ctx.font = '600 24px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('السعر', W - 100, totalY + 62);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 42px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(`${toEnglishDigits(order.totalAmount.toFixed(2))} ر.س`, 104, totalY + 68);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to generate dish card image'));
      },
      'image/png',
      0.95,
    );
  });
}
