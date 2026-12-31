import crypto from 'crypto';
import express, { type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { and, asc, desc, eq, inArray, lt, max, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLog,
  restaurantDishIngredients,
  restaurantGuestOrders,
  restaurantImages,
  restaurantMenuItems,
  restaurantProducts,
  restaurantPurchaseInvoices,
  restaurantPurchaseItems,
  restaurantSalesLedger,
  restaurantServedOrders,
} from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import {
  requireAdminAccount,
  requireApprovedUser,
  type AuthRequest,
  type DbUser,
} from '../middleware/auth.ts';
import type {
  RestaurantBootstrapPayload,
  RestaurantCategory,
  RestaurantDeductedIngredient,
  RestaurantFinancialSummary,
  RestaurantGuestOrder,
  RestaurantGuestOrderStatus,
  RestaurantMenuItem,
  RestaurantProduct,
  RestaurantPurchaseInvoice,
  RestaurantSaleRecord,
  RestaurantServedOrder,
  ScannedPurchaseInvoiceItem,
  ScannedPurchaseInvoiceResult,
} from '../types.ts';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 450_000; // 450 KB decoded binary max (client compresses to ~45-110 KB WebP/JPEG)
const SERVED_RETENTION_DAYS = 7;
const PURGE_THROTTLE_MS = 15 * 60 * 1000; // Run at most once every 15 min on demand
let lastPurgeRunAt = 0;
const SCAN_TOKEN_SECRET =
  (process.env.ADMIN_SESSION_SECRET ?? '').trim() || crypto.randomBytes(32).toString('hex');
const SCAN_TOKEN_TTL_MS = 45 * 60 * 1000; // 45 minutes
const TOTAL_MISMATCH_TOLERANCE = 0.05;
const VALID_CATEGORIES = new Set<RestaurantCategory>([
  'breakfast',
  'breakfast_meals',
  'drinks',
  'appetizers',
  'main',
  'desserts',
]);
const VALID_UNITS = new Set(['كغ', 'جرام', 'لتر', 'مل', 'حبة', 'علبة', 'كرتون', 'قطعة', 'ربطة']);

const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const ENGLISH_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parsePositiveInt(val: unknown): number | null {
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function parseNonNegNumber(val: unknown, maxVal = 1_000_000): number | null {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > maxVal) return null;
  return n;
}

function parsePositiveNumber(val: unknown, maxVal = 1_000_000): number | null {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0 || n > maxVal) return null;
  return n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function isValidDateString(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 300) return false;
  return (
    /^\/assets\/restaurant\/[a-zA-Z0-9._-]+$/.test(trimmed) ||
    /^\/api\/restaurant\/images\/\d+$/.test(trimmed)
  );
}

function parseUploadedImageId(url: unknown): number | null {
  if (typeof url !== 'string') return null;
  const m = /^\/api\/restaurant\/images\/(\d+)$/.exec(url.trim());
  if (!m) return null;
  return parsePositiveInt(m[1]);
}

function normalizeSupplierKey(supplierName: string): string {
  return supplierName.trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeInvoiceNoKey(invoiceNumber: string): string {
  return invoiceNumber.trim().replace(/\s+/g, '').toLowerCase();
}

interface ScanTokenDraftPayload {
  supplierName: string;
  invoiceNumber: string;
  purchaseDate: string;
  taxAmount: number;
  discountAmount: number;
  printedTotal: number | null;
  notes: string | null;
  items: Array<{
    matchedProductId: number | null;
    nameAr: string;
    unit: string;
    quantity: number;
    unitCost: number;
  }>;
}

function canonicalScanPayloadString(userId: number, draft: ScanTokenDraftPayload): string {
  return JSON.stringify({
    u: userId,
    s: draft.supplierName.trim(),
    n: draft.invoiceNumber.trim(),
    d: draft.purchaseDate.trim(),
    t: round2(draft.taxAmount),
    c: round2(draft.discountAmount),
    p: draft.printedTotal !== null ? round2(draft.printedTotal) : null,
    m: draft.notes ? draft.notes.trim() : null,
    i: draft.items.map((it) => ({
      pid: it.matchedProductId ?? null,
      name: it.nameAr.trim(),
      unit: it.unit.trim(),
      q: round3(it.quantity),
      u: round2(it.unitCost),
    })),
  });
}

function signScanToken(userId: number, draft: ScanTokenDraftPayload): string {
  const exp = Date.now() + SCAN_TOKEN_TTL_MS;
  const body = `${exp}.${canonicalScanPayloadString(userId, draft)}`;
  const sig = crypto.createHmac('sha256', SCAN_TOKEN_SECRET).update(body).digest('hex');
  return `${exp}.${sig}`;
}

function verifyScanToken(
  token: string | null | undefined,
  userId: number,
  draft: ScanTokenDraftPayload,
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  const providedSig = parts[1];
  if (!Number.isFinite(exp) || exp < Date.now() || !/^[a-f0-9]{64}$/i.test(providedSig)) {
    return false;
  }
  const body = `${exp}.${canonicalScanPayloadString(userId, draft)}`;
  const expectedSig = crypto.createHmac('sha256', SCAN_TOKEN_SECRET).update(body).digest('hex');
  const bufA = Buffer.from(providedSig, 'hex');
  const bufB = Buffer.from(expectedSig, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function findDuplicatePurchaseInvoice(
  executor: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0],
  supplierName: string,
  invoiceNumber: string,
  excludeInvoiceId?: number,
): Promise<{ id: number; invoiceNumber: string; supplierName: string } | null> {
  const normSupplier = normalizeSupplierKey(supplierName);
  const normInvNo = normalizeInvoiceNoKey(invoiceNumber);
  if (!normSupplier || !normInvNo) return null;

  const whereCond = excludeInvoiceId
    ? and(
        sql`LOWER(REGEXP_REPLACE(TRIM(${restaurantPurchaseInvoices.supplierName}), '\\s+', ' ', 'g')) = ${normSupplier}`,
        sql`LOWER(REGEXP_REPLACE(TRIM(${restaurantPurchaseInvoices.invoiceNumber}), '\\s+', '', 'g')) = ${normInvNo}`,
        ne(restaurantPurchaseInvoices.id, excludeInvoiceId),
      )
    : and(
        sql`LOWER(REGEXP_REPLACE(TRIM(${restaurantPurchaseInvoices.supplierName}), '\\s+', ' ', 'g')) = ${normSupplier}`,
        sql`LOWER(REGEXP_REPLACE(TRIM(${restaurantPurchaseInvoices.invoiceNumber}), '\\s+', '', 'g')) = ${normInvNo}`,
      );

  const [existing] = await executor
    .select({
      id: restaurantPurchaseInvoices.id,
      invoiceNumber: restaurantPurchaseInvoices.invoiceNumber,
      supplierName: restaurantPurchaseInvoices.supplierName,
    })
    .from(restaurantPurchaseInvoices)
    .where(whereCond)
    .limit(1);

  return existing ?? null;
}

function decodeValidatedImageDataUrl(
  dataUrl: string,
): { finalMime: 'image/jpeg' | 'image/png' | 'image/webp'; canonicalBase64: string; sizeBytes: number } | { error: string } {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) {
    return { error: 'يرجى التقاط أو اختيار صورة فاتورة صالحة (JPG أو PNG أو WebP).' };
  }
  const declaredMime = match[1];
  const cleanedBase64 = match[2].replace(/\s+/g, '');
  const buf = Buffer.from(cleanedBase64, 'base64');
  if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
    return { error: 'حجم صورة الفاتورة كبير جدًا. الحد الأقصى 450 كيلوبايت.' };
  }
  const detectedMime = detectImageMagicBytes(buf);
  if (!detectedMime || !ALLOWED_IMAGE_MIMES.has(detectedMime)) {
    return { error: 'ملف صورة الفاتورة غير صالح أو تالف.' };
  }
  const finalMime = (detectedMime === declaredMime ? declaredMime : detectedMime) as
    | 'image/jpeg'
    | 'image/png'
    | 'image/webp';
  return {
    finalMime,
    canonicalBase64: buf.toString('base64'),
    sizeBytes: buf.length,
  };
}

function getDayForIsoDate(isoDate: string): { dayAr: string; dayEn: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) {
    return { dayAr: 'السبت', dayEn: 'Saturday' };
  }
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const weekdayIndex = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return {
    dayAr: ARABIC_DAYS[weekdayIndex] ?? 'السبت',
    dayEn: ENGLISH_DAYS[weekdayIndex] ?? 'Saturday',
  };
}

function normalizeUnit(raw: unknown): string {
  if (typeof raw !== 'string') return 'حبة';
  const s = raw.trim().toLowerCase();
  if (VALID_UNITS.has(raw.trim())) return raw.trim();
  if (/كيلو|كغم|كجم|kg|kilo/.test(s)) return 'كغ';
  if (/جرام|غرام|جم|gm|gram|\bg\b/.test(s)) return 'جرام';
  if (/لتر|ليتر|liter|litre|\bl\b/.test(s)) return 'لتر';
  if (/مل|ملل|ml/.test(s)) return 'مل';
  if (/علب|عبوة|باكيت|كيس|can|pack|box|bag|bottle|قارورة|زجاجة/.test(s)) return 'علبة';
  if (/كرتون|كراتين|صندوق|ctn|carton|case/.test(s)) return 'كرتون';
  if (/قطع|شريحة|piece|pc/.test(s)) return 'قطعة';
  if (/ربط|حزمة|شدة|bunch|bundle/.test(s)) return 'ربطة';
  return 'حبة';
}

function todayInSaudi(): { isoDate: string; dayAr: string; dayEn: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === 'year')?.value ?? '2026');
  const m = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const d = Number(parts.find((p) => p.type === 'day')?.value ?? '1');
  const isoDate = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const { dayAr, dayEn } = getDayForIsoDate(isoDate);
  return {
    isoDate,
    dayAr,
    dayEn,
  };
}

function detectImageMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function handleError(res: Response, label: string, err: unknown): void {
  console.error(`[Restaurant API Error] ${label}:`, err);
  res.status(500).json({ error: 'حدث خطأ في الخادم أثناء معالجة طلب المطعم.' });
}

async function recordRestaurantAudit(
  actor: DbUser,
  params: {
    entityType: 'restaurant_menu' | 'restaurant_product' | 'restaurant_purchase' | 'restaurant_order';
    entityId: number;
    action: string;
    reason?: string | null;
    beforeData?: unknown;
    afterData?: unknown;
  },
  txDb: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db,
): Promise<void> {
  await txDb.insert(auditLog).values({
    entityType: params.entityType,
    entityId: params.entityId,
    action: params.action,
    actorUserId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    reason: params.reason ?? null,
    beforeData: params.beforeData !== undefined ? JSON.stringify(params.beforeData) : null,
    afterData: params.afterData !== undefined ? JSON.stringify(params.afterData) : null,
  });
}

function mapProduct(row: typeof restaurantProducts.$inferSelect): RestaurantProduct {
  return {
    id: row.id,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    unit: row.unit,
    stockQty: round3(Number(row.stockQty)),
    minStockAlert: round3(Number(row.minStockAlert)),
    lastUnitCost: round2(Number(row.lastUnitCost)),
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapServedOrder(row: typeof restaurantServedOrders.$inferSelect): RestaurantServedOrder {
  let deductedItems: RestaurantDeductedIngredient[] = [];
  if (row.deductedSummary) {
    try {
      const parsed = JSON.parse(row.deductedSummary);
      if (Array.isArray(parsed)) deductedItems = parsed;
    } catch {
      deductedItems = [];
    }
  }
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    menuItemId: row.menuItemId,
    dishNameAr: row.dishNameAr,
    dishNameEn: row.dishNameEn,
    dishImageUrl: row.dishImageUrl ?? null,
    quantity: row.quantity,
    unitPrice: round2(Number(row.unitPrice)),
    totalAmount: round2(Number(row.totalAmount)),
    servedDate: row.servedDate,
    servedDayAr: row.servedDayAr,
    servedDayEn: row.servedDayEn,
    roomNumber: row.roomNumber ?? null,
    guestName: row.guestName ?? null,
    notes: row.notes ?? null,
    deductedItems,
    servedByUserId: row.servedByUserId ?? null,
    servedByName: row.servedByName,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapGuestOrder(row: typeof restaurantGuestOrders.$inferSelect): RestaurantGuestOrder {
  const status: RestaurantGuestOrderStatus =
    row.status === 'served' || row.status === 'cancelled' ? row.status : 'pending';
  return {
    id: row.id,
    requestNumber: row.requestNumber,
    menuItemId: row.menuItemId ?? null,
    dishNameAr: row.dishNameAr,
    dishNameEn: row.dishNameEn,
    dishImageUrl: row.dishImageUrl ?? null,
    quantity: row.quantity,
    unitPrice: round2(Number(row.unitPrice)),
    totalAmount: round2(Number(row.totalAmount)),
    roomNumber: row.roomNumber ?? null,
    guestName: row.guestName ?? null,
    notes: row.notes ?? null,
    status,
    servedOrderId: row.servedOrderId ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapSaleRecord(row: typeof restaurantSalesLedger.$inferSelect): RestaurantSaleRecord {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    servedOrderId: row.servedOrderId ?? null,
    menuItemId: row.menuItemId ?? null,
    dishNameAr: row.dishNameAr,
    dishNameEn: row.dishNameEn,
    quantity: row.quantity,
    unitPrice: round2(Number(row.unitPrice)),
    totalAmount: round2(Number(row.totalAmount)),
    saleDate: row.saleDate,
    saleDayAr: row.saleDayAr,
    saleDayEn: row.saleDayEn,
    servedByName: row.servedByName,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Automatically purges served dish records AND their captured photos older than 7 days
 * to keep PostgreSQL storage lightweight, while guaranteeing every sale remains permanently
 * recorded in restaurant_sales_ledger for Sales vs. Purchases Profit & Loss comparison.
 */
export async function purgeExpiredServedOrders(force = false): Promise<{
  deletedServedOrders: number;
  deletedImages: number;
}> {
  const nowMs = Date.now();
  if (!force && nowMs - lastPurgeRunAt < PURGE_THROTTLE_MS) {
    return { deletedServedOrders: 0, deletedImages: 0 };
  }
  lastPurgeRunAt = nowMs;

  const cutoff = new Date(nowMs - SERVED_RETENTION_DAYS * 24 * 60 * 60 * 1000);

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(9842209)`);

    // 1. Find all served dishes older than 7 days
    const expiredOrders = await tx
      .select()
      .from(restaurantServedOrders)
      .where(lt(restaurantServedOrders.createdAt, cutoff));

    if (expiredOrders.length > 0) {
      // 2. Guarantee every expired served order is preserved permanently in sales ledger (no image)
      await tx
        .insert(restaurantSalesLedger)
        .values(
          expiredOrders.map((o) => ({
            orderNumber: o.orderNumber,
            servedOrderId: o.id,
            menuItemId: o.menuItemId,
            dishNameAr: o.dishNameAr,
            dishNameEn: o.dishNameEn,
            quantity: o.quantity,
            unitPrice: o.unitPrice,
            totalAmount: o.totalAmount,
            saleDate: o.servedDate,
            saleDayAr: o.servedDayAr,
            saleDayEn: o.servedDayEn,
            servedByName: o.servedByName,
            createdAt: o.createdAt,
          })),
        )
        .onConflictDoNothing();

      // 3. Collect live-camera photo IDs referenced ONLY by expired served orders
      //    (protect static menu photos AND purchase invoice photos!)
      const [menuPhotoRows, purchasePhotoRows] = await Promise.all([
        tx.select({ imageUrl: restaurantMenuItems.imageUrl }).from(restaurantMenuItems),
        tx
          .select({ invoiceImageUrl: restaurantPurchaseInvoices.invoiceImageUrl })
          .from(restaurantPurchaseInvoices),
      ]);
      const protectedImageIds = new Set<number>();
      for (const m of menuPhotoRows) {
        const pid = parseUploadedImageId(m.imageUrl);
        if (pid) protectedImageIds.add(pid);
      }
      for (const p of purchasePhotoRows) {
        const pid = parseUploadedImageId(p.invoiceImageUrl);
        if (pid) protectedImageIds.add(pid);
      }

      const expiredIds = expiredOrders.map((o) => o.id);
      const candidateImageIds = new Set<number>();
      for (const o of expiredOrders) {
        const imgId = parseUploadedImageId(o.dishImageUrl);
        if (imgId && !protectedImageIds.has(imgId)) {
          candidateImageIds.add(imgId);
        }
      }

      // 4. Delete expired served orders completely
      await tx
        .delete(restaurantServedOrders)
        .where(inArray(restaurantServedOrders.id, expiredIds));

      // 5. Delete their live-camera photos from restaurant_images (if not referenced by any remaining served order)
      let deletedImages = 0;
      if (candidateImageIds.size > 0) {
        const remainingOrders = await tx
          .select({ dishImageUrl: restaurantServedOrders.dishImageUrl })
          .from(restaurantServedOrders);
        for (const rem of remainingOrders) {
          const remId = parseUploadedImageId(rem.dishImageUrl);
          if (remId) candidateImageIds.delete(remId);
        }

        const toDeleteImgIds = Array.from(candidateImageIds);
        if (toDeleteImgIds.length > 0) {
          const removedImgs = await tx
            .delete(restaurantImages)
            .where(inArray(restaurantImages.id, toDeleteImgIds))
            .returning({ id: restaurantImages.id });
          deletedImages = removedImgs.length;
        }
      }

      // 6. Clean up completed/cancelled guest order queue entries older than 7 days
      await tx
        .delete(restaurantGuestOrders)
        .where(
          and(
            ne(restaurantGuestOrders.status, 'pending'),
            lt(restaurantGuestOrders.createdAt, cutoff),
          ),
        );

      return { deletedServedOrders: expiredOrders.length, deletedImages };
    }

    // Even if no served orders expired, clean up old processed guest orders (>7 days)
    await tx
      .delete(restaurantGuestOrders)
      .where(
        and(
          ne(restaurantGuestOrders.status, 'pending'),
          lt(restaurantGuestOrders.createdAt, cutoff),
        ),
      );

    return { deletedServedOrders: 0, deletedImages: 0 };
  });
}

// Schedule automatic 7-day purge every 6 hours while server is running
const purgeInterval = setInterval(() => {
  void purgeExpiredServedOrders(true).catch((err) => {
    console.error('[Restaurant 7-Day Auto-Purge Error]:', err);
  });
}, 6 * 60 * 60 * 1000);
if (typeof purgeInterval.unref === 'function') {
  purgeInterval.unref();
}

async function buildMenuItems(
  productsById: Map<number, RestaurantProduct>,
): Promise<RestaurantMenuItem[]> {
  const [dishRows, ingRows] = await Promise.all([
    db
      .select()
      .from(restaurantMenuItems)
      .orderBy(asc(restaurantMenuItems.sortOrder), asc(restaurantMenuItems.id)),
    db.select().from(restaurantDishIngredients),
  ]);

  const ingByMenu = new Map<number, Array<typeof restaurantDishIngredients.$inferSelect>>();
  for (const ing of ingRows) {
    const list = ingByMenu.get(ing.menuItemId) ?? [];
    list.push(ing);
    ingByMenu.set(ing.menuItemId, list);
  }

  return dishRows.map((d) => {
    const rawIngs = ingByMenu.get(d.id) ?? [];
    const hydratedIngs = rawIngs.map((ing) => {
      const prod = productsById.get(ing.productId);
      return {
        id: ing.id,
        productId: ing.productId,
        productNameAr: prod?.nameAr ?? '',
        productNameEn: prod?.nameEn ?? '',
        unit: prod?.unit ?? 'حبة',
        quantityRequired: round3(Number(ing.quantityRequired)),
        currentStockQty: prod?.stockQty ?? 0,
      };
    });

    let maxServingsAvailable: number | null = null;
    if (hydratedIngs.length > 0) {
      let minCap = Infinity;
      for (const ing of hydratedIngs) {
        if (ing.quantityRequired <= 0) continue;
        const possible = Math.floor((ing.currentStockQty + 1e-9) / ing.quantityRequired);
        if (possible < minCap) minCap = possible;
      }
      maxServingsAvailable = Number.isFinite(minCap) ? Math.max(0, minCap) : 0;
    }

    const canServe =
      d.isAvailable && (maxServingsAvailable === null || maxServingsAvailable > 0);

    return {
      id: d.id,
      nameAr: d.nameAr,
      nameEn: d.nameEn,
      descriptionAr: d.descriptionAr,
      descriptionEn: d.descriptionEn,
      category: (VALID_CATEGORIES.has(d.category as RestaurantCategory)
        ? d.category
        : 'main') as RestaurantCategory,
      price: round2(Number(d.price)),
      imageUrl: d.imageUrl ?? null,
      isAvailable: d.isAvailable,
      sortOrder: d.sortOrder,
      ingredients: hydratedIngs,
      maxServingsAvailable,
      canServe,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  });
}

async function buildPurchaseInvoices(): Promise<RestaurantPurchaseInvoice[]> {
  const invRows = await db
    .select()
    .from(restaurantPurchaseInvoices)
    .orderBy(desc(restaurantPurchaseInvoices.purchaseDate), desc(restaurantPurchaseInvoices.id))
    .limit(300);

  if (invRows.length === 0) return [];
  const ids = invRows.map((i) => i.id);
  const itemRows = await db
    .select()
    .from(restaurantPurchaseItems)
    .where(inArray(restaurantPurchaseItems.invoiceId, ids))
    .orderBy(asc(restaurantPurchaseItems.id));

  const itemsByInv = new Map<number, RestaurantPurchaseInvoice['items']>();
  for (const row of itemRows) {
    const list = itemsByInv.get(row.invoiceId) ?? [];
    list.push({
      id: row.id,
      invoiceId: row.invoiceId,
      productId: row.productId,
      productNameAr: row.productNameAr,
      unit: row.unit,
      quantity: round3(Number(row.quantity)),
      unitCost: round2(Number(row.unitCost)),
      lineTotal: round2(Number(row.lineTotal)),
    });
    itemsByInv.set(row.invoiceId, list);
  }

  return invRows.map((inv) => ({
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    supplierName: inv.supplierName,
    purchaseDate: inv.purchaseDate,
    taxAmount: round2(Number(inv.taxAmount ?? 0)),
    discountAmount: round2(Number(inv.discountAmount ?? 0)),
    printedTotal:
      inv.printedTotal !== null && inv.printedTotal !== undefined
        ? round2(Number(inv.printedTotal))
        : null,
    totalAmount: round2(Number(inv.totalAmount)),
    invoiceImageUrl: inv.invoiceImageUrl ?? null,
    notes: inv.notes ?? null,
    createdByUserId: inv.createdByUserId ?? null,
    createdByName: inv.createdByName,
    createdAt: inv.createdAt.toISOString(),
    items: itemsByInv.get(inv.id) ?? [],
  }));
}

async function computeFinancialSummary(): Promise<RestaurantFinancialSummary> {
  const [[salesAgg], [purchasesAgg]] = await Promise.all([
    db
      .select({
        totalSales: sql<string>`COALESCE(SUM(${restaurantSalesLedger.totalAmount}), 0)`,
        salesCount: sql<number>`COUNT(*)::int`,
      })
      .from(restaurantSalesLedger),
    db
      .select({
        totalPurchases: sql<string>`COALESCE(SUM(${restaurantPurchaseInvoices.totalAmount}), 0)`,
        purchasesCount: sql<number>`COUNT(*)::int`,
      })
      .from(restaurantPurchaseInvoices),
  ]);

  const totalSales = round2(Number(salesAgg?.totalSales ?? 0));
  const totalPurchases = round2(Number(purchasesAgg?.totalPurchases ?? 0));
  return {
    totalSales,
    totalPurchases,
    netProfit: round2(totalSales - totalPurchases),
    salesCount: Number(salesAgg?.salesCount ?? 0),
    purchasesCount: Number(purchasesAgg?.purchasesCount ?? 0),
    retentionDays: SERVED_RETENTION_DAYS,
  };
}

async function loadBootstrapPayload(): Promise<RestaurantBootstrapPayload> {
  await ensureSeeded();
  // Automatically purge served dishes & photos older than 7 days (throttled to every 15 min)
  await purgeExpiredServedOrders(false).catch((err) => {
    console.error('[Restaurant 7-Day Auto-Purge Error]:', err);
  });

  const productRows = await db
    .select()
    .from(restaurantProducts)
    .where(eq(restaurantProducts.isActive, true))
    .orderBy(asc(restaurantProducts.nameAr));
  const products = productRows.map(mapProduct);
  const productsById = new Map(products.map((p) => [p.id, p]));

  const [menuItems, purchases, servedRows, guestOrderRows, salesRows, financialSummary] =
    await Promise.all([
      buildMenuItems(productsById),
      buildPurchaseInvoices(),
      db
        .select()
        .from(restaurantServedOrders)
        .orderBy(desc(restaurantServedOrders.id))
        .limit(100),
      db
        .select()
        .from(restaurantGuestOrders)
        .orderBy(
          sql`CASE WHEN ${restaurantGuestOrders.status} = 'pending' THEN 0 ELSE 1 END`,
          desc(restaurantGuestOrders.id),
        )
        .limit(80),
      db
        .select()
        .from(restaurantSalesLedger)
        .orderBy(desc(restaurantSalesLedger.saleDate), desc(restaurantSalesLedger.id))
        .limit(500),
      computeFinancialSummary(),
    ]);

  return {
    products,
    menuItems,
    purchases,
    servedOrders: servedRows.map(mapServedOrder),
    guestOrders: guestOrderRows.map(mapGuestOrder),
    salesLedger: salesRows.map(mapSaleRecord),
    financialSummary,
  };
}

export const restaurantRouter = express.Router();

// ============================================================================
// DISH IMAGE SERVING & UPLOAD (Persisted in Cloud SQL PostgreSQL)
// ============================================================================

restaurantRouter.get('/images/:id', async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'معرف الصورة غير صالح.' });
      return;
    }
    const [img] = await db
      .select()
      .from(restaurantImages)
      .where(eq(restaurantImages.id, id))
      .limit(1);

    if (!img || !ALLOWED_IMAGE_MIMES.has(img.mimeType)) {
      res.status(404).end();
      return;
    }

    const buf = Buffer.from(img.dataBase64, 'base64');
    res.setHeader('Content-Type', img.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  } catch (err) {
    handleError(res, 'GET /api/restaurant/images/:id', err);
  }
});

restaurantRouter.post(
  '/images',
  express.json({ limit: '3mb' }),
  requireApprovedUser,
  async (req: AuthRequest, res) => {
    try {
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({ error: 'يرجى اختيار صورة صالحة بصيغة JPG أو PNG أو WebP.' });
        return;
      }

      const declaredMime = match[1];
      const cleanedBase64 = match[2].replace(/\s+/g, '');
      const buf = Buffer.from(cleanedBase64, 'base64');

      if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
        res.status(400).json({ error: 'حجم الصورة كبير جدًا. الحد الأقصى بعد الضغط 450 كيلوبايت.' });
        return;
      }

      const detectedMime = detectImageMagicBytes(buf);
      if (!detectedMime || !ALLOWED_IMAGE_MIMES.has(detectedMime)) {
        res.status(400).json({ error: 'ملف الصورة غير صالح أو تالف.' });
        return;
      }

      // Use verified magic-bytes MIME rather than untrusted header
      const finalMime = detectedMime === declaredMime ? declaredMime : detectedMime;
      const [inserted] = await db
        .insert(restaurantImages)
        .values({
          mimeType: finalMime,
          dataBase64: buf.toString('base64'),
          sizeBytes: buf.length,
          createdByUserId: req.dbUser!.id,
        })
        .returning({ id: restaurantImages.id });

      res.status(201).json({
        id: inserted.id,
        imageUrl: `/api/restaurant/images/${inserted.id}`,
      });
    } catch (err) {
      handleError(res, 'POST /api/restaurant/images', err);
    }
  },
);

// ============================================================================
// RESTAURANT BOOTSTRAP
// ============================================================================

restaurantRouter.get('/bootstrap', requireApprovedUser, async (_req: AuthRequest, res) => {
  try {
    const payload = await loadBootstrapPayload();
    res.json(payload);
  } catch (err) {
    handleError(res, 'GET /api/restaurant/bootstrap', err);
  }
});

// ============================================================================
// PRODUCTS / INVENTORY
// ============================================================================

restaurantRouter.post('/products', requireApprovedUser, async (req: AuthRequest, res) => {
  try {
    const nameAr = typeof req.body?.nameAr === 'string' ? req.body.nameAr.trim() : '';
    const nameEn = typeof req.body?.nameEn === 'string' ? req.body.nameEn.trim() : '';
    const unitRaw = typeof req.body?.unit === 'string' ? req.body.unit.trim() : 'حبة';
    const unit = VALID_UNITS.has(unitRaw) ? unitRaw : 'حبة';
    const stockQty = parseNonNegNumber(req.body?.stockQty ?? 0);
    const minStockAlert = parseNonNegNumber(req.body?.minStockAlert ?? 5);
    const lastUnitCost = parseNonNegNumber(req.body?.lastUnitCost ?? 0);

    if (!nameAr || nameAr.length > 100) {
      res.status(400).json({ error: 'يرجى إدخال اسم المنتج بشكل صحيح.' });
      return;
    }
    if (stockQty === null || minStockAlert === null || lastUnitCost === null) {
      res.status(400).json({ error: 'يرجى إدخال كميات وأسعار صالحة.' });
      return;
    }

    const existing = await db
      .select()
      .from(restaurantProducts)
      .where(sql`LOWER(${restaurantProducts.nameAr}) = ${nameAr.toLowerCase()}`)
      .limit(1);
    if (existing.length > 0) {
      if (existing[0].isActive) {
        res.status(409).json({ error: 'يوجد منتج بهذا الاسم بالفعل.' });
        return;
      }
      const [reactivated] = await db
        .update(restaurantProducts)
        .set({
          nameAr,
          nameEn: nameEn.slice(0, 100),
          unit,
          stockQty: round3(stockQty).toFixed(3),
          minStockAlert: round3(minStockAlert).toFixed(3),
          lastUnitCost: round2(lastUnitCost).toFixed(2),
          isActive: true,
          updatedAt: new Date(),
        })
        .where(eq(restaurantProducts.id, existing[0].id))
        .returning();

      await recordRestaurantAudit(req.dbUser!, {
        entityType: 'restaurant_product',
        entityId: reactivated.id,
        action: 'create',
        afterData: { nameAr, unit, stockQty: round3(stockQty), reactivated: true },
      });

      res.status(201).json({ product: mapProduct(reactivated) });
      return;
    }

    const [created] = await db
      .insert(restaurantProducts)
      .values({
        nameAr,
        nameEn: nameEn.slice(0, 100),
        unit,
        stockQty: round3(stockQty).toFixed(3),
        minStockAlert: round3(minStockAlert).toFixed(3),
        lastUnitCost: round2(lastUnitCost).toFixed(2),
        isActive: true,
      })
      .returning();

    await recordRestaurantAudit(req.dbUser!, {
      entityType: 'restaurant_product',
      entityId: created.id,
      action: 'create',
      afterData: { nameAr, unit, stockQty: round3(stockQty) },
    });

    res.status(201).json({ product: mapProduct(created) });
  } catch (err) {
    handleError(res, 'POST /api/restaurant/products', err);
  }
});

restaurantRouter.patch(
  '/products/:id',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'معرف المنتج غير صالح.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(restaurantProducts)
        .where(eq(restaurantProducts.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'المنتج غير موجود.' });
        return;
      }

      const updates: Partial<typeof restaurantProducts.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (typeof req.body?.nameAr === 'string') {
        const trimmed = req.body.nameAr.trim();
        if (!trimmed || trimmed.length > 100) {
          res.status(400).json({ error: 'اسم المنتج غير صالح.' });
          return;
        }
        updates.nameAr = trimmed;
      }
      if (typeof req.body?.nameEn === 'string') {
        updates.nameEn = req.body.nameEn.trim().slice(0, 100);
      }
      if (typeof req.body?.unit === 'string' && VALID_UNITS.has(req.body.unit.trim())) {
        updates.unit = req.body.unit.trim();
      }
      if (req.body?.stockQty !== undefined) {
        const n = parseNonNegNumber(req.body.stockQty);
        if (n === null) {
          res.status(400).json({ error: 'الكمية المتوفرة غير صالحة.' });
          return;
        }
        updates.stockQty = round3(n).toFixed(3);
      }
      if (req.body?.minStockAlert !== undefined) {
        const n = parseNonNegNumber(req.body.minStockAlert);
        if (n === null) {
          res.status(400).json({ error: 'حد التنبيه غير صالح.' });
          return;
        }
        updates.minStockAlert = round3(n).toFixed(3);
      }
      if (req.body?.lastUnitCost !== undefined) {
        const n = parseNonNegNumber(req.body.lastUnitCost);
        if (n === null) {
          res.status(400).json({ error: 'سعر التكلفة غير صالح.' });
          return;
        }
        updates.lastUnitCost = round2(n).toFixed(2);
      }

      const [updated] = await db
        .update(restaurantProducts)
        .set(updates)
        .where(eq(restaurantProducts.id, id))
        .returning();

      await recordRestaurantAudit(req.dbUser!, {
        entityType: 'restaurant_product',
        entityId: id,
        action: 'update',
        reason: typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : null,
        beforeData: { stockQty: Number(existing.stockQty), unit: existing.unit },
        afterData: { stockQty: Number(updated.stockQty), unit: updated.unit },
      });

      res.json({ product: mapProduct(updated) });
    } catch (err) {
      handleError(res, 'PATCH /api/restaurant/products/:id', err);
    }
  },
);

restaurantRouter.delete(
  '/products/:id',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'معرف المنتج غير صالح.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(restaurantProducts)
        .where(eq(restaurantProducts.id, id))
        .limit(1);
      if (!existing || !existing.isActive) {
        res.status(404).json({ error: 'المنتج غير موجود.' });
        return;
      }

      await db.transaction(async (tx) => {
        // Detach product from menu dish recipes so menu dishes remain orderable
        await tx
          .delete(restaurantDishIngredients)
          .where(eq(restaurantDishIngredients.productId, id));

        // Preserve historical purchase invoice lines if referenced; otherwise hard delete
        const purchaseRef = await tx
          .select({ id: restaurantPurchaseItems.id })
          .from(restaurantPurchaseItems)
          .where(eq(restaurantPurchaseItems.productId, id))
          .limit(1);

        if (purchaseRef.length > 0) {
          await tx
            .update(restaurantProducts)
            .set({
              isActive: false,
              stockQty: '0.000',
              updatedAt: new Date(),
            })
            .where(eq(restaurantProducts.id, id));
        } else {
          await tx.delete(restaurantProducts).where(eq(restaurantProducts.id, id));
        }

        await recordRestaurantAudit(
          req.dbUser!,
          {
            entityType: 'restaurant_product',
            entityId: id,
            action: 'delete',
            beforeData: {
              nameAr: existing.nameAr,
              unit: existing.unit,
              stockQty: Number(existing.stockQty),
              archivedDueToInvoices: purchaseRef.length > 0,
            },
          },
          tx,
        );
      });

      const payload = await loadBootstrapPayload();
      res.json({
        deletedId: id,
        products: payload.products,
        menuItems: payload.menuItems,
      });
    } catch (err) {
      handleError(res, 'DELETE /api/restaurant/products/:id', err);
    }
  },
);

// ============================================================================
// GUEST MENU ITEMS (With Dish Photo + Recipe Ingredients)
// ============================================================================

function validateIngredientsInput(
  raw: unknown,
): Array<{ productId: number; quantityRequired: number }> | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return null;
  const dedup = new Map<number, number>();
  for (const entry of raw) {
    const productId = parsePositiveInt((entry as Record<string, unknown>)?.productId);
    const qty = parsePositiveNumber((entry as Record<string, unknown>)?.quantityRequired);
    if (!productId || qty === null) return null;
    dedup.set(productId, round3(qty));
  }
  return Array.from(dedup.entries()).map(([productId, quantityRequired]) => ({
    productId,
    quantityRequired,
  }));
}

restaurantRouter.post(
  '/menu',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const nameAr = typeof req.body?.nameAr === 'string' ? req.body.nameAr.trim() : '';
      const nameEn = typeof req.body?.nameEn === 'string' ? req.body.nameEn.trim() : '';
      const descriptionAr =
        typeof req.body?.descriptionAr === 'string' ? req.body.descriptionAr.trim().slice(0, 300) : '';
      const descriptionEn =
        typeof req.body?.descriptionEn === 'string' ? req.body.descriptionEn.trim().slice(0, 300) : '';
      const categoryRaw = typeof req.body?.category === 'string' ? req.body.category.trim() : 'main';
      const category: RestaurantCategory = VALID_CATEGORIES.has(categoryRaw as RestaurantCategory)
        ? (categoryRaw as RestaurantCategory)
        : 'main';
      const price = parsePositiveNumber(req.body?.price, 50_000);
      const imageUrlRaw = req.body?.imageUrl;
      const imageUrl =
        imageUrlRaw === null || imageUrlRaw === undefined || imageUrlRaw === ''
          ? null
          : isSafeImageUrl(imageUrlRaw)
            ? imageUrlRaw.trim()
            : 'INVALID';
      const isAvailable = req.body?.isAvailable !== false;
      const ingredients = validateIngredientsInput(req.body?.ingredients);

      if (!nameAr || nameAr.length > 120) {
        res.status(400).json({ error: 'يرجى إدخال اسم الطبق.' });
        return;
      }
      if (price === null) {
        res.status(400).json({ error: 'يرجى إدخال سعر طبق صالح أكبر من صفر.' });
        return;
      }
      if (imageUrl === 'INVALID') {
        res.status(400).json({ error: 'رابط صورة الطبق غير صالح.' });
        return;
      }
      if (ingredients === null) {
        res.status(400).json({ error: 'يرجى التحقق من مكونات الطبق والكميات المسحوبة.' });
        return;
      }

      if (ingredients.length > 0) {
        const prodIds = ingredients.map((i) => i.productId);
        const found = await db
          .select({ id: restaurantProducts.id })
          .from(restaurantProducts)
          .where(inArray(restaurantProducts.id, prodIds));
        if (found.length !== prodIds.length) {
          res.status(400).json({ error: 'أحد المنتجات المحددة في مكونات الطبق غير موجود.' });
          return;
        }
      }

      const createdId = await db.transaction(async (tx) => {
        const [{ maxSort }] = await tx
          .select({ maxSort: max(restaurantMenuItems.sortOrder) })
          .from(restaurantMenuItems);

        const [dish] = await tx
          .insert(restaurantMenuItems)
          .values({
            nameAr,
            nameEn: nameEn.slice(0, 120),
            descriptionAr,
            descriptionEn,
            category,
            price: round2(price).toFixed(2),
            imageUrl,
            isAvailable,
            sortOrder: (maxSort ?? 0) + 1,
          })
          .returning();

        if (ingredients.length > 0) {
          await tx.insert(restaurantDishIngredients).values(
            ingredients.map((ing) => ({
              menuItemId: dish.id,
              productId: ing.productId,
              quantityRequired: ing.quantityRequired.toFixed(3),
            })),
          );
        }

        await recordRestaurantAudit(
          req.dbUser!,
          {
            entityType: 'restaurant_menu',
            entityId: dish.id,
            action: 'create',
            afterData: { nameAr, price: round2(price), ingredientsCount: ingredients.length },
          },
          tx,
        );

        return dish.id;
      });

      const payload = await loadBootstrapPayload();
      const menuItem = payload.menuItems.find((m) => m.id === createdId);
      res.status(201).json({ menuItem, menuItems: payload.menuItems });
    } catch (err) {
      handleError(res, 'POST /api/restaurant/menu', err);
    }
  },
);

restaurantRouter.patch(
  '/menu/:id',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'معرف الطبق غير صالح.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(restaurantMenuItems)
        .where(eq(restaurantMenuItems.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'الطبق غير موجود في المنيو.' });
        return;
      }

      const updates: Partial<typeof restaurantMenuItems.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (typeof req.body?.nameAr === 'string') {
        const trimmed = req.body.nameAr.trim();
        if (!trimmed || trimmed.length > 120) {
          res.status(400).json({ error: 'اسم الطبق غير صالح.' });
          return;
        }
        updates.nameAr = trimmed;
      }
      if (typeof req.body?.nameEn === 'string') {
        updates.nameEn = req.body.nameEn.trim().slice(0, 120);
      }
      if (typeof req.body?.descriptionAr === 'string') {
        updates.descriptionAr = req.body.descriptionAr.trim().slice(0, 300);
      }
      if (typeof req.body?.descriptionEn === 'string') {
        updates.descriptionEn = req.body.descriptionEn.trim().slice(0, 300);
      }
      if (typeof req.body?.category === 'string') {
        const c = req.body.category.trim();
        if (VALID_CATEGORIES.has(c as RestaurantCategory)) {
          updates.category = c;
        }
      }
      if (req.body?.price !== undefined) {
        const p = parsePositiveNumber(req.body.price, 50_000);
        if (p === null) {
          res.status(400).json({ error: 'سعر الطبق غير صالح.' });
          return;
        }
        updates.price = round2(p).toFixed(2);
      }
      if (req.body?.imageUrl !== undefined) {
        if (req.body.imageUrl === null || req.body.imageUrl === '') {
          updates.imageUrl = null;
        } else if (isSafeImageUrl(req.body.imageUrl)) {
          updates.imageUrl = req.body.imageUrl.trim();
        } else {
          res.status(400).json({ error: 'رابط صورة الطبق غير صالح.' });
          return;
        }
      }
      if (typeof req.body?.isAvailable === 'boolean') {
        updates.isAvailable = req.body.isAvailable;
      }

      const hasIngredientsUpdate = req.body?.ingredients !== undefined;
      const ingredients = hasIngredientsUpdate
        ? validateIngredientsInput(req.body.ingredients)
        : null;
      if (hasIngredientsUpdate && ingredients === null) {
        res.status(400).json({ error: 'يرجى التحقق من مكونات الطبق.' });
        return;
      }

      if (ingredients && ingredients.length > 0) {
        const prodIds = ingredients.map((i) => i.productId);
        const found = await db
          .select({ id: restaurantProducts.id })
          .from(restaurantProducts)
          .where(inArray(restaurantProducts.id, prodIds));
        if (found.length !== prodIds.length) {
          res.status(400).json({ error: 'أحد المنتجات المحددة غير موجود.' });
          return;
        }
      }

      await db.transaction(async (tx) => {
        await tx
          .update(restaurantMenuItems)
          .set(updates)
          .where(eq(restaurantMenuItems.id, id));

        if (hasIngredientsUpdate && ingredients) {
          await tx
            .delete(restaurantDishIngredients)
            .where(eq(restaurantDishIngredients.menuItemId, id));

          if (ingredients.length > 0) {
            await tx.insert(restaurantDishIngredients).values(
              ingredients.map((ing) => ({
                menuItemId: id,
                productId: ing.productId,
                quantityRequired: ing.quantityRequired.toFixed(3),
              })),
            );
          }
        }

        await recordRestaurantAudit(
          req.dbUser!,
          {
            entityType: 'restaurant_menu',
            entityId: id,
            action: 'update',
            beforeData: { nameAr: existing.nameAr, price: Number(existing.price) },
            afterData: {
              nameAr: updates.nameAr ?? existing.nameAr,
              price: updates.price ? Number(updates.price) : Number(existing.price),
            },
          },
          tx,
        );
      });

      const payload = await loadBootstrapPayload();
      const menuItem = payload.menuItems.find((m) => m.id === id);
      res.json({ menuItem, menuItems: payload.menuItems });
    } catch (err) {
      handleError(res, 'PATCH /api/restaurant/menu/:id', err);
    }
  },
);

restaurantRouter.delete(
  '/menu/:id',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'معرف الطبق غير صالح.' });
        return;
      }
      const [existing] = await db
        .select()
        .from(restaurantMenuItems)
        .where(eq(restaurantMenuItems.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'الطبق غير موجود.' });
        return;
      }

      await db.delete(restaurantMenuItems).where(eq(restaurantMenuItems.id, id));
      await recordRestaurantAudit(req.dbUser!, {
        entityType: 'restaurant_menu',
        entityId: id,
        action: 'delete',
        beforeData: { nameAr: existing.nameAr, price: Number(existing.price) },
      });

      res.json({ ok: true });
    } catch (err) {
      handleError(res, 'DELETE /api/restaurant/menu/:id', err);
    }
  },
);

// ============================================================================
// PURCHASE INVOICES (قراءة للمراجعة أولًا + تأكيد الحفظ + تعديل/حذف للمدير فقط)
// ============================================================================

restaurantRouter.post(
  '/purchases/scan',
  express.json({ limit: '3mb' }),
  requireApprovedUser,
  async (req: AuthRequest, res) => {
    try {
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
      const decodedImg = decodeValidatedImageDataUrl(dataUrl);
      if ('error' in decodedImg) {
        res.status(400).json({ error: decodedImg.error });
        return;
      }

      const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'مفتاح قراءة الفواتير غير مُفعّل في الخادم حاليًا. يرجى التواصل مع الإدارة.',
        });
        return;
      }

      const existingProducts = await db
        .select({
          id: restaurantProducts.id,
          nameAr: restaurantProducts.nameAr,
          nameEn: restaurantProducts.nameEn,
          unit: restaurantProducts.unit,
        })
        .from(restaurantProducts)
        .where(eq(restaurantProducts.isActive, true))
        .orderBy(asc(restaurantProducts.nameAr));

      const inventoryListText =
        existingProducts.length > 0
          ? existingProducts
              .map((p) => `- id=${p.id} | ${p.nameAr}${p.nameEn ? ` (${p.nameEn})` : ''} | unit=${p.unit}`)
              .join('\n')
          : '(لا توجد منتجات مسجلة بعد)';

      const todayInfo = todayInSaudi();

      const prompt = [
        'أنت مساعد محاسبة دقيق لمطعم فندق في السعودية. استخرج بيانات فاتورة الشراء من الصورة بدقة تامة.',
        'المطلوب استخراجه:',
        '1) supplierName: اسم المورد أو المتجر أو السوبرماركت المطبوع على الفاتورة (بالعربية إن وُجد).',
        '2) invoiceNumber: رقم الفاتورة إن كان واضحًا، وإلا سلسلة فارغة "".',
        `3) purchaseDate: تاريخ الفاتورة بصيغة YYYY-MM-DD بالأرقام الإنجليزية فقط. إذا كان التاريخ هجريًا فحوّله للميلادي، وإذا لم يظهر تاريخ واضح فارجع "". (تاريخ اليوم المرجعي: ${todayInfo.isoDate})`,
        '4) items: قائمة الأصناف المشتراة في الفاتورة. لكل صنف:',
        '   - nameAr: اسم الصنف واضحًا ومختصرًا بالعربية.',
        '   - matchedProductId: رقم id المنتج المطابق من قائمة المخزون أدناه فقط إذا كان يطابقه فعليًا، وإلا null.',
        '   - unit: اختر وحدة واحدة فقط من: كغ، جرام، لتر، مل، حبة، علبة، كرتون، قطعة، ربطة.',
        '   - quantity: الكمية (رقم موجب؛ افتراضيًا 1 إن لم تُذكر).',
        '   - unitCost: سعر الوحدة الواحدة بالريال السعودي (إذا ذُكر الإجمالي فقط للسطر فاقسم الإجمالي على الكمية للحصول على سعر الوحدة).',
        '5) taxAmount: مبلغ الضريبة (ضريبة القيمة المضافة VAT) المضاف بشكل منفصل فوق مجموع الأصناف فقط. إذا كانت أسعار الأصناف شاملة للضريبة بالفعل أو لا توجد ضريبة مضافة منفصلة فأرجع 0.',
        '6) discountAmount: مبلغ الخصم المطروح من الفاتورة كرقم موجب (0 إن لم يوجد خصم).',
        '7) printedTotal: الإجمالي النهائي المطبوع للدفع في أسفل الفاتورة بالريال السعودي (رقم موجب)، أو null إذا لم يكن واضحًا.',
        '8) notes: ملاحظة مختصرة إن وُجدت، وإلا "".',
        '',
        'قائمة المنتجات الحالية في المخزون للمطابقة:',
        inventoryListText,
        '',
        'التزم بدقة بالأرقام الظاهرة على الفاتورة ولا تخترع أصنافًا غير موجودة في الصورة.',
      ].join('\n');

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        input: [
          {
            type: 'image',
            mime_type: decodedImg.finalMime,
            data: decodedImg.canonicalBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              supplierName: { type: 'string' },
              invoiceNumber: { type: 'string' },
              purchaseDate: { type: 'string' },
              taxAmount: { type: 'number' },
              discountAmount: { type: 'number' },
              printedTotal: { type: ['number', 'null'] },
              notes: { type: 'string' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    matchedProductId: { type: ['integer', 'null'] },
                    nameAr: { type: 'string' },
                    unit: { type: 'string' },
                    quantity: { type: 'number' },
                    unitCost: { type: 'number' },
                  },
                  required: ['nameAr', 'unit', 'quantity', 'unitCost'],
                },
              },
            },
            required: ['supplierName', 'invoiceNumber', 'purchaseDate', 'items'],
          },
        },
      });

      const rawText = (interaction.output_text ?? '').trim();
      let parsed: {
        supplierName?: unknown;
        invoiceNumber?: unknown;
        purchaseDate?: unknown;
        taxAmount?: unknown;
        discountAmount?: unknown;
        printedTotal?: unknown;
        notes?: unknown;
        items?: unknown;
      };
      try {
        const cleanedJson = rawText
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        parsed = JSON.parse(cleanedJson);
      } catch (parseErr) {
        console.error('[Purchase Scan JSON Parse Error]:', parseErr, rawText.slice(0, 300));
        res.status(422).json({
          error: 'تعذر قراءة بيانات الفاتورة من الصورة. يرجى إعادة التقاط صورة واضحة للفاتورة.',
        });
        return;
      }

      const productById = new Map(existingProducts.map((p) => [p.id, p]));
      const productByNameLower = new Map(
        existingProducts.map((p) => [p.nameAr.trim().toLowerCase(), p]),
      );

      const supplierName =
        (typeof parsed.supplierName === 'string' ? parsed.supplierName.trim().slice(0, 140) : '') ||
        'فاتورة مشتريات';
      const invoiceNumber =
        typeof parsed.invoiceNumber === 'string' ? parsed.invoiceNumber.trim().slice(0, 60) : '';
      const rawDate = typeof parsed.purchaseDate === 'string' ? parsed.purchaseDate.trim() : '';
      const purchaseDate =
        isValidDateString(rawDate) &&
        Number(rawDate.slice(0, 4)) >= 2000 &&
        Number(rawDate.slice(0, 4)) <= 2100
          ? rawDate
          : todayInfo.isoDate;
      const { dayAr: purchaseDayAr, dayEn: purchaseDayEn } = getDayForIsoDate(purchaseDate);
      const notes =
        typeof parsed.notes === 'string' && parsed.notes.trim()
          ? parsed.notes.trim().slice(0, 400)
          : null;

      const rawExtractedItems = Array.isArray(parsed.items) ? parsed.items : [];
      const extractedItems: ScannedPurchaseInvoiceItem[] = [];

      for (const entry of rawExtractedItems.slice(0, 60)) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const nameAr = typeof rec.nameAr === 'string' ? rec.nameAr.trim().slice(0, 100) : '';
        if (!nameAr) continue;

        let matchedProductId: number | null = null;
        const candidateId = parsePositiveInt(rec.matchedProductId);
        if (candidateId && productById.has(candidateId)) {
          matchedProductId = candidateId;
        } else {
          const exactMatch = productByNameLower.get(nameAr.toLowerCase());
          if (exactMatch) matchedProductId = exactMatch.id;
        }

        const matchedProd = matchedProductId ? productById.get(matchedProductId) : null;
        const unit = matchedProd ? matchedProd.unit : normalizeUnit(rec.unit);
        const qtyRaw = parsePositiveNumber(rec.quantity, 100_000);
        const costRaw = parseNonNegNumber(rec.unitCost, 100_000);
        const quantity = qtyRaw !== null ? round3(qtyRaw) : 1;
        const unitCost = costRaw !== null ? round2(costRaw) : 0;
        const lineTotal = round2(quantity * unitCost);

        extractedItems.push({
          matchedProductId,
          nameAr: matchedProd ? matchedProd.nameAr : nameAr,
          unit,
          quantity,
          unitCost,
          lineTotal,
        });
      }

      if (extractedItems.length === 0) {
        res.status(422).json({
          error: 'لم يتم العثور على أصناف واضحة في صورة الفاتورة. يرجى إعادة التصوير بوضوح وإضاءة جيدة.',
        });
        return;
      }

      const itemsSubtotal = round2(extractedItems.reduce((sum, it) => sum + it.lineTotal, 0));
      const taxParsed = parseNonNegNumber(parsed.taxAmount, 1_000_000);
      const discountParsed = parseNonNegNumber(parsed.discountAmount, 1_000_000);
      const printedParsed =
        parsed.printedTotal === null || parsed.printedTotal === undefined
          ? null
          : parseNonNegNumber(parsed.printedTotal, 10_000_000);

      let taxAmount = taxParsed !== null ? round2(taxParsed) : 0;
      const discountAmount = discountParsed !== null ? round2(discountParsed) : 0;
      const printedTotal = printedParsed !== null ? round2(printedParsed) : null;

      // Guard against double-counting VAT when item unit prices already include tax
      if (
        printedTotal !== null &&
        taxAmount > 0 &&
        Math.abs(round2(itemsSubtotal - discountAmount) - printedTotal) <= TOTAL_MISMATCH_TOLERANCE &&
        Math.abs(round2(itemsSubtotal + taxAmount - discountAmount) - printedTotal) >
          TOTAL_MISMATCH_TOLERANCE
      ) {
        taxAmount = 0;
      }

      const expectedTotal = round2(Math.max(0, itemsSubtotal + taxAmount - discountAmount));
      const hasTotalMismatch =
        printedTotal !== null && Math.abs(printedTotal - expectedTotal) > TOTAL_MISMATCH_TOLERANCE;
      const totalDifference = printedTotal !== null ? round2(printedTotal - expectedTotal) : 0;

      // Check duplicate supplier + invoice number (read-only) so review screen can warn immediately
      const duplicateMatch = await findDuplicatePurchaseInvoice(db, supplierName, invoiceNumber);

      const scanToken = signScanToken(req.dbUser!.id, {
        supplierName,
        invoiceNumber,
        purchaseDate,
        taxAmount,
        discountAmount,
        printedTotal,
        notes,
        items: extractedItems.map((it) => ({
          matchedProductId: it.matchedProductId,
          nameAr: it.nameAr,
          unit: it.unit,
          quantity: it.quantity,
          unitCost: it.unitCost,
        })),
      });

      const resultPayload: ScannedPurchaseInvoiceResult = {
        supplierName,
        invoiceNumber,
        purchaseDate,
        purchaseDayAr,
        purchaseDayEn,
        notes,
        items: extractedItems,
        itemsSubtotal,
        taxAmount,
        discountAmount,
        printedTotal,
        expectedTotal,
        hasTotalMismatch,
        totalDifference,
        isDuplicate: Boolean(duplicateMatch),
        duplicateInvoiceId: duplicateMatch?.id ?? null,
        scanToken,
      };

      res.status(200).json(resultPayload);
    } catch (err) {
      console.error('[POST /api/restaurant/purchases/scan Error]:', err);
      res.status(502).json({
        error: 'تعذر قراءة صورة الفاتورة حاليًا. يرجى إعادة المحاولة بصورة أوضح.',
      });
    }
  },
);

restaurantRouter.post(
  '/purchases',
  express.json({ limit: '3mb' }),
  requireApprovedUser,
  async (req: AuthRequest, res) => {
    try {
      const supplierName =
        typeof req.body?.supplierName === 'string' ? req.body.supplierName.trim() : '';
      const invoiceNumberRaw =
        typeof req.body?.invoiceNumber === 'string' ? req.body.invoiceNumber.trim() : '';
      const purchaseDate = isValidDateString(req.body?.purchaseDate)
        ? req.body.purchaseDate
        : todayInSaudi().isoDate;
      const notes =
        typeof req.body?.notes === 'string' && req.body.notes.trim()
          ? req.body.notes.trim().slice(0, 400)
          : null;

      const taxParsed =
        req.body?.taxAmount === undefined || req.body?.taxAmount === null || req.body?.taxAmount === ''
          ? 0
          : parseNonNegNumber(req.body?.taxAmount, 1_000_000);
      const discountParsed =
        req.body?.discountAmount === undefined ||
        req.body?.discountAmount === null ||
        req.body?.discountAmount === ''
          ? 0
          : parseNonNegNumber(req.body?.discountAmount, 1_000_000);
      const printedTotalParsed =
        req.body?.printedTotal === undefined ||
        req.body?.printedTotal === null ||
        req.body?.printedTotal === ''
          ? null
          : parseNonNegNumber(req.body?.printedTotal, 10_000_000);

      if (taxParsed === null || discountParsed === null) {
        res.status(400).json({ error: 'قيمة الضريبة أو الخصم غير صالحة.' });
        return;
      }
      if (
        req.body?.printedTotal !== undefined &&
        req.body?.printedTotal !== null &&
        req.body?.printedTotal !== '' &&
        printedTotalParsed === null
      ) {
        res.status(400).json({ error: 'قيمة إجمالي الفاتورة المطبوع غير صالحة.' });
        return;
      }

      const taxAmount = round2(taxParsed);
      const discountAmount = round2(discountParsed);
      const printedTotal = printedTotalParsed !== null ? round2(printedTotalParsed) : null;

      const invoiceImageDataUrl =
        typeof req.body?.invoiceImageDataUrl === 'string'
          ? req.body.invoiceImageDataUrl.trim()
          : '';
      const invoiceImageUrlRaw =
        typeof req.body?.invoiceImageUrl === 'string' ? req.body.invoiceImageUrl.trim() : '';

      let decodedNewImage: {
        finalMime: 'image/jpeg' | 'image/png' | 'image/webp';
        canonicalBase64: string;
        sizeBytes: number;
      } | null = null;
      let existingInvoiceImageUrl: string | null = null;

      if (invoiceImageDataUrl) {
        const decoded = decodeValidatedImageDataUrl(invoiceImageDataUrl);
        if ('error' in decoded) {
          res.status(400).json({ error: decoded.error });
          return;
        }
        decodedNewImage = decoded;
      } else if (invoiceImageUrlRaw) {
        const imgId = parseUploadedImageId(invoiceImageUrlRaw);
        if (!imgId) {
          res.status(400).json({ error: 'رابط صورة الفاتورة غير صالح.' });
          return;
        }
        const [imgExists] = await db
          .select({ id: restaurantImages.id })
          .from(restaurantImages)
          .where(eq(restaurantImages.id, imgId))
          .limit(1);
        if (!imgExists) {
          res.status(400).json({ error: 'صورة الفاتورة المحددة غير موجودة.' });
          return;
        }
        existingInvoiceImageUrl = `/api/restaurant/images/${imgId}`;
      }

      const idempotencyKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key'].trim().slice(0, 100)
          : typeof req.body?.idempotencyKey === 'string'
            ? req.body.idempotencyKey.trim().slice(0, 100)
            : null;

      if (!supplierName || supplierName.length > 140) {
        res.status(400).json({ error: 'يرجى إدخال اسم المورد.' });
        return;
      }

      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0 || rawItems.length > 100) {
        res.status(400).json({ error: 'يرجى إضافة منتج واحد على الأقل في فاتورة الشراء.' });
        return;
      }

      const parsedLines: Array<{
        productId: number | null;
        newProductNameAr: string | null;
        displayNameAr: string;
        unit: string;
        quantity: number;
        unitCost: number;
      }> = [];
      for (const line of rawItems) {
        const productId = parsePositiveInt(line?.productId);
        const newProductNameAr =
          typeof line?.newProductNameAr === 'string' ? line.newProductNameAr.trim().slice(0, 100) : '';
        const nameArFallback =
          typeof line?.nameAr === 'string' ? line.nameAr.trim().slice(0, 100) : newProductNameAr;
        const unit = normalizeUnit(line?.unit);
        const quantity = parsePositiveNumber(line?.quantity, 100_000);
        const unitCost = parseNonNegNumber(line?.unitCost, 100_000);
        if ((!productId && !nameArFallback) || quantity === null || unitCost === null) {
          res.status(400).json({ error: 'يرجى التحقق من الأصناف والكميات وأسعار الشراء في الفاتورة.' });
          return;
        }
        parsedLines.push({
          productId: productId ?? null,
          newProductNameAr: productId ? null : nameArFallback,
          displayNameAr: nameArFallback,
          unit,
          quantity: round3(quantity),
          unitCost: round2(unitCost),
        });
      }

      // Server-side anti-tampering enforcement: non-admin staff can ONLY confirm the exact scanned data
      if (req.dbUser!.role !== 'admin') {
        const scanToken = typeof req.body?.scanToken === 'string' ? req.body.scanToken.trim() : '';
        const tokenValid = verifyScanToken(scanToken, req.dbUser!.id, {
          supplierName,
          invoiceNumber: invoiceNumberRaw,
          purchaseDate,
          taxAmount,
          discountAmount,
          printedTotal,
          notes,
          items: parsedLines.map((l) => ({
            matchedProductId: l.productId,
            nameAr: l.displayNameAr,
            unit: l.unit,
            quantity: l.quantity,
            unitCost: l.unitCost,
          })),
        });
        if (!tokenValid) {
          res.status(403).json({
            error: 'لا يملك الموظف صلاحية تعديل بيانات الفاتورة قبل الحفظ. يرجى التأكيد كما قُرئت أو إعادة التصوير.',
          });
          return;
        }
      }

      const result = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(9842201)`);

        if (idempotencyKey) {
          const existingInv = await tx
            .select()
            .from(restaurantPurchaseInvoices)
            .where(eq(restaurantPurchaseInvoices.idempotencyKey, idempotencyKey))
            .limit(1);
          if (existingInv.length > 0) {
            return { duplicate: true, invoiceId: existingInv[0].id };
          }
        }

        // Prevent duplicate purchase invoice with the same supplier + invoice number
        if (invoiceNumberRaw) {
          const dupInvoice = await findDuplicatePurchaseInvoice(tx, supplierName, invoiceNumberRaw);
          if (dupInvoice) {
            throw Object.assign(
              new Error('هذه الفاتورة مسجلة مسبقًا بنفس اسم المورد ورقم الفاتورة ولا يمكن حفظها مرة أخرى.'),
              { httpStatus: 409 },
            );
          }
        }

        let invoiceImageUrl = existingInvoiceImageUrl;
        if (decodedNewImage) {
          const [insertedImg] = await tx
            .insert(restaurantImages)
            .values({
              mimeType: decodedNewImage.finalMime,
              dataBase64: decodedNewImage.canonicalBase64,
              sizeBytes: decodedNewImage.sizeBytes,
              createdByUserId: req.dbUser!.id,
            })
            .returning({ id: restaurantImages.id });
          invoiceImageUrl = `/api/restaurant/images/${insertedImg.id}`;
        }

        const allProducts = await tx.select().from(restaurantProducts);
        const prodById = new Map(allProducts.map((p) => [p.id, p]));
        const prodByNameLower = new Map(allProducts.map((p) => [p.nameAr.trim().toLowerCase(), p]));

        let itemsSubtotal = 0;
        const resolvedLines: Array<{
          productId: number;
          productNameAr: string;
          unit: string;
          quantity: number;
          unitCost: number;
          lineTotal: number;
        }> = [];

        for (const l of parsedLines) {
          let prod: typeof restaurantProducts.$inferSelect | undefined;
          if (l.productId) {
            prod = prodById.get(l.productId);
            if (!prod) {
              throw Object.assign(new Error('أحد المنتجات المختارة غير موجود في المخزون.'), {
                httpStatus: 400,
              });
            }
          } else if (l.newProductNameAr) {
            const existingByName = prodByNameLower.get(l.newProductNameAr.toLowerCase());
            if (existingByName) {
              prod = existingByName;
            } else {
              const [createdProd] = await tx
                .insert(restaurantProducts)
                .values({
                  nameAr: l.newProductNameAr,
                  nameEn: '',
                  unit: l.unit,
                  stockQty: '0.000',
                  minStockAlert: '5.000',
                  lastUnitCost: l.unitCost.toFixed(2),
                  isActive: true,
                })
                .returning();
              prod = createdProd;
              prodById.set(createdProd.id, createdProd);
              prodByNameLower.set(createdProd.nameAr.trim().toLowerCase(), createdProd);
            }
          }

          if (!prod) {
            throw Object.assign(new Error('تعذر تحديد الصنف في فاتورة الشراء.'), {
              httpStatus: 400,
            });
          }

          const lineTotal = round2(l.quantity * l.unitCost);
          itemsSubtotal = round2(itemsSubtotal + lineTotal);
          resolvedLines.push({
            productId: prod.id,
            productNameAr: prod.nameAr,
            unit: prod.unit,
            quantity: l.quantity,
            unitCost: l.unitCost,
            lineTotal,
          });
        }

        const grandTotal = round2(Math.max(0, itemsSubtotal + taxAmount - discountAmount));

        const [{ maxId }] = await tx
          .select({ maxId: max(restaurantPurchaseInvoices.id) })
          .from(restaurantPurchaseInvoices);
        const invoiceNumber =
          invoiceNumberRaw.slice(0, 60) || `PUR-${String((maxId ?? 0) + 1).padStart(4, '0')}`;

        const [inv] = await tx
          .insert(restaurantPurchaseInvoices)
          .values({
            invoiceNumber,
            supplierName,
            purchaseDate,
            taxAmount: taxAmount.toFixed(2),
            discountAmount: discountAmount.toFixed(2),
            printedTotal: printedTotal !== null ? printedTotal.toFixed(2) : null,
            totalAmount: grandTotal.toFixed(2),
            invoiceImageUrl,
            notes,
            createdByUserId: req.dbUser!.id,
            createdByName: req.dbUser!.name,
            idempotencyKey,
          })
          .returning();

        await tx.insert(restaurantPurchaseItems).values(
          resolvedLines.map((l) => ({
            invoiceId: inv.id,
            productId: l.productId,
            productNameAr: l.productNameAr,
            unit: l.unit,
            quantity: l.quantity.toFixed(3),
            unitCost: l.unitCost.toFixed(2),
            lineTotal: l.lineTotal.toFixed(2),
          })),
        );

        // Increment stock and ensure product is active ONLY after confirmation
        for (const l of resolvedLines) {
          await tx
            .update(restaurantProducts)
            .set({
              isActive: true,
              stockQty: sql`${restaurantProducts.stockQty} + ${l.quantity.toFixed(3)}::numeric`,
              lastUnitCost: l.unitCost.toFixed(2),
              updatedAt: new Date(),
            })
            .where(eq(restaurantProducts.id, l.productId));
        }

        await recordRestaurantAudit(
          req.dbUser!,
          {
            entityType: 'restaurant_purchase',
            entityId: inv.id,
            action: 'create',
            afterData: {
              invoiceNumber,
              supplierName,
              taxAmount,
              discountAmount,
              printedTotal,
              totalAmount: grandTotal,
              itemsCount: resolvedLines.length,
              hasInvoicePhoto: Boolean(invoiceImageUrl),
            },
          },
          tx,
        );

        return { duplicate: false, invoiceId: inv.id };
      });

      const payload = await loadBootstrapPayload();
      const invoice = payload.purchases.find((p) => p.id === result.invoiceId);
      res.status(result.duplicate ? 200 : 201).json({
        invoice,
        products: payload.products,
        menuItems: payload.menuItems,
        purchases: payload.purchases,
        salesLedger: payload.salesLedger,
        financialSummary: payload.financialSummary,
      });
    } catch (err) {
      const status = (err as { httpStatus?: number })?.httpStatus;
      if (status) {
        res.status(status).json({ error: (err as Error).message });
        return;
      }
      handleError(res, 'POST /api/restaurant/purchases', err);
    }
  },
);

// Manager-only: Edit a saved purchase invoice and atomically reconcile stock & P&L
restaurantRouter.patch(
  '/purchases/:id',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const invoiceId = parsePositiveInt(req.params.id);
      if (!invoiceId) {
        res.status(400).json({ error: 'معرف الفاتورة غير صالح.' });
        return;
      }

      const supplierName =
        typeof req.body?.supplierName === 'string' ? req.body.supplierName.trim() : '';
      const invoiceNumber =
        typeof req.body?.invoiceNumber === 'string' ? req.body.invoiceNumber.trim().slice(0, 60) : '';
      const purchaseDate = isValidDateString(req.body?.purchaseDate)
        ? req.body.purchaseDate
        : todayInSaudi().isoDate;
      const notes =
        typeof req.body?.notes === 'string' && req.body.notes.trim()
          ? req.body.notes.trim().slice(0, 400)
          : null;

      const taxParsed =
        req.body?.taxAmount === undefined || req.body?.taxAmount === null || req.body?.taxAmount === ''
          ? 0
          : parseNonNegNumber(req.body?.taxAmount, 1_000_000);
      const discountParsed =
        req.body?.discountAmount === undefined ||
        req.body?.discountAmount === null ||
        req.body?.discountAmount === ''
          ? 0
          : parseNonNegNumber(req.body?.discountAmount, 1_000_000);
      const printedTotalParsed =
        req.body?.printedTotal === undefined ||
        req.body?.printedTotal === null ||
        req.body?.printedTotal === ''
          ? null
          : parseNonNegNumber(req.body?.printedTotal, 10_000_000);

      if (!supplierName || supplierName.length > 140) {
        res.status(400).json({ error: 'يرجى إدخال اسم المورد.' });
        return;
      }
      if (!invoiceNumber) {
        res.status(400).json({ error: 'يرجى إدخال رقم الفاتورة.' });
        return;
      }
      if (taxParsed === null || discountParsed === null) {
        res.status(400).json({ error: 'قيمة الضريبة أو الخصم غير صالحة.' });
        return;
      }
      if (
        req.body?.printedTotal !== undefined &&
        req.body?.printedTotal !== null &&
        req.body?.printedTotal !== '' &&
        printedTotalParsed === null
      ) {
        res.status(400).json({ error: 'قيمة إجمالي الفاتورة المطبوع غير صالحة.' });
        return;
      }

      const taxAmount = round2(taxParsed);
      const discountAmount = round2(discountParsed);
      const printedTotal = printedTotalParsed !== null ? round2(printedTotalParsed) : null;

      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0 || rawItems.length > 100) {
        res.status(400).json({ error: 'يرجى وجود صنف واحد على الأقل في فاتورة الشراء.' });
        return;
      }

      const parsedLines: Array<{
        productId: number | null;
        newProductNameAr: string | null;
        unit: string;
        quantity: number;
        unitCost: number;
      }> = [];
      for (const line of rawItems) {
        const productId = parsePositiveInt(line?.productId);
        const newProductNameAr =
          typeof line?.newProductNameAr === 'string'
            ? line.newProductNameAr.trim().slice(0, 100)
            : typeof line?.nameAr === 'string'
              ? line.nameAr.trim().slice(0, 100)
              : '';
        const unit = normalizeUnit(line?.unit);
        const quantity = parsePositiveNumber(line?.quantity, 100_000);
        const unitCost = parseNonNegNumber(line?.unitCost, 100_000);
        if ((!productId && !newProductNameAr) || quantity === null || unitCost === null) {
          res.status(400).json({ error: 'يرجى التحقق من الأصناف والكميات وأسعار الشراء.' });
          return;
        }
        parsedLines.push({
          productId: productId ?? null,
          newProductNameAr: productId ? null : newProductNameAr,
          unit,
          quantity: round3(quantity),
          unitCost: round2(unitCost),
        });
      }

      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(9842201)`);

        const [existingInv] = await tx
          .select()
          .from(restaurantPurchaseInvoices)
          .where(eq(restaurantPurchaseInvoices.id, invoiceId))
          .limit(1);
        if (!existingInv) {
          throw Object.assign(new Error('فاتورة الشراء غير موجودة.'), { httpStatus: 404 });
        }

        const dupInvoice = await findDuplicatePurchaseInvoice(
          tx,
          supplierName,
          invoiceNumber,
          invoiceId,
        );
        if (dupInvoice) {
          throw Object.assign(
            new Error('توجد فاتورة أخرى مسجلة بنفس اسم المورد ورقم الفاتورة.'),
            { httpStatus: 409 },
          );
        }

        const oldItems = await tx
          .select()
          .from(restaurantPurchaseItems)
          .where(eq(restaurantPurchaseItems.invoiceId, invoiceId));

        const allProducts = await tx.select().from(restaurantProducts);
        const prodById = new Map(allProducts.map((p) => [p.id, p]));
        const prodByNameLower = new Map(allProducts.map((p) => [p.nameAr.trim().toLowerCase(), p]));

        let itemsSubtotal = 0;
        const resolvedLines: Array<{
          productId: number;
          productNameAr: string;
          unit: string;
          quantity: number;
          unitCost: number;
          lineTotal: number;
        }> = [];

        for (const l of parsedLines) {
          let prod: typeof restaurantProducts.$inferSelect | undefined;
          if (l.productId) {
            prod = prodById.get(l.productId);
            if (!prod) {
              throw Object.assign(new Error('أحد المنتجات المختارة غير موجود في المخزون.'), {
                httpStatus: 400,
              });
            }
          } else if (l.newProductNameAr) {
            const existingByName = prodByNameLower.get(l.newProductNameAr.toLowerCase());
            if (existingByName) {
              prod = existingByName;
            } else {
              const [createdProd] = await tx
                .insert(restaurantProducts)
                .values({
                  nameAr: l.newProductNameAr,
                  nameEn: '',
                  unit: l.unit,
                  stockQty: '0.000',
                  minStockAlert: '5.000',
                  lastUnitCost: l.unitCost.toFixed(2),
                  isActive: true,
                })
                .returning();
              prod = createdProd;
              prodById.set(createdProd.id, createdProd);
              prodByNameLower.set(createdProd.nameAr.trim().toLowerCase(), createdProd);
            }
          }

          if (!prod) {
            throw Object.assign(new Error('تعذر تحديد الصنف في فاتورة الشراء.'), {
              httpStatus: 400,
            });
          }

          const lineTotal = round2(l.quantity * l.unitCost);
          itemsSubtotal = round2(itemsSubtotal + lineTotal);
          resolvedLines.push({
            productId: prod.id,
            productNameAr: prod.nameAr,
            unit: prod.unit,
            quantity: l.quantity,
            unitCost: l.unitCost,
            lineTotal,
          });
        }

        const grandTotal = round2(Math.max(0, itemsSubtotal + taxAmount - discountAmount));

        // Calculate exact net stock delta per productId (newQty - oldQty)
        const stockDeltaByProduct = new Map<number, number>();
        for (const old of oldItems) {
          const prev = stockDeltaByProduct.get(old.productId) ?? 0;
          stockDeltaByProduct.set(old.productId, round3(prev - Number(old.quantity)));
        }
        const latestCostByProduct = new Map<number, number>();
        for (const l of resolvedLines) {
          const prev = stockDeltaByProduct.get(l.productId) ?? 0;
          stockDeltaByProduct.set(l.productId, round3(prev + l.quantity));
          latestCostByProduct.set(l.productId, l.unitCost);
        }

        await tx
          .update(restaurantPurchaseInvoices)
          .set({
            supplierName,
            invoiceNumber,
            purchaseDate,
            taxAmount: taxAmount.toFixed(2),
            discountAmount: discountAmount.toFixed(2),
            printedTotal: printedTotal !== null ? printedTotal.toFixed(2) : null,
            totalAmount: grandTotal.toFixed(2),
            notes,
          })
          .where(eq(restaurantPurchaseInvoices.id, invoiceId));

        await tx
          .delete(restaurantPurchaseItems)
          .where(eq(restaurantPurchaseItems.invoiceId, invoiceId));

        await tx.insert(restaurantPurchaseItems).values(
          resolvedLines.map((l) => ({
            invoiceId,
            productId: l.productId,
            productNameAr: l.productNameAr,
            unit: l.unit,
            quantity: l.quantity.toFixed(3),
            unitCost: l.unitCost.toFixed(2),
            lineTotal: l.lineTotal.toFixed(2),
          })),
        );

        for (const [productId, delta] of stockDeltaByProduct.entries()) {
          const nextCost = latestCostByProduct.get(productId);
          if (Math.abs(delta) > 1e-6) {
            await tx
              .update(restaurantProducts)
              .set({
                stockQty: sql`GREATEST(0, ${restaurantProducts.stockQty} + ${delta.toFixed(3)}::numeric)`,
                ...(nextCost !== undefined ? { lastUnitCost: nextCost.toFixed(2) } : {}),
                updatedAt: new Date(),
              })
              .where(eq(restaurantProducts.id, productId));
          } else if (nextCost !== undefined) {
            await tx
              .update(restaurantProducts)
              .set({
                lastUnitCost: nextCost.toFixed(2),
                updatedAt: new Date(),
              })
              .where(eq(restaurantProducts.id, productId));
          }
        }

        await recordRestaurantAudit(
          req.dbUser!,
          {
            entityType: 'restaurant_purchase',
            entityId: invoiceId,
            action: 'update',
            beforeData: {
              invoiceNumber: existingInv.invoiceNumber,
              supplierName: existingInv.supplierName,
              purchaseDate: existingInv.purchaseDate,
              totalAmount: Number(existingInv.totalAmount),
              itemsCount: oldItems.length,
            },
            afterData: {
              invoiceNumber,
              supplierName,
              purchaseDate,
              taxAmount,
              discountAmount,
              printedTotal,
              totalAmount: grandTotal,
              itemsCount: resolvedLines.length,
            },
          },
          tx,
        );
      });

      const payload = await loadBootstrapPayload();
      const invoice = payload.purchases.find((p) => p.id === invoiceId);
      res.json({
        invoice,
        products: payload.products,
        menuItems: payload.menuItems,
        purchases: payload.purchases,
        salesLedger: payload.salesLedger,
        financialSummary: payload.financialSummary,
      });
    } catch (err) {
      const status = (err as { httpStatus?: number })?.httpStatus;
      if (status) {
        res.status(status).json({ error: (err as Error).message });
        return;
      }
      handleError(res, 'PATCH /api/restaurant/purchases/:id', err);
    }
  },
);

// Manager-only: Delete a saved purchase invoice and atomically reverse its stock & P&L impact
restaurantRouter.delete(
  '/purchases/:id',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const invoiceId = parsePositiveInt(req.params.id);
      if (!invoiceId) {
        res.status(400).json({ error: 'معرف الفاتورة غير صالح.' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(9842201)`);

        const [existingInv] = await tx
          .select()
          .from(restaurantPurchaseInvoices)
          .where(eq(restaurantPurchaseInvoices.id, invoiceId))
          .limit(1);
        if (!existingInv) {
          throw Object.assign(new Error('فاتورة الشراء غير موجودة.'), { httpStatus: 404 });
        }

        const oldItems = await tx
          .select()
          .from(restaurantPurchaseItems)
          .where(eq(restaurantPurchaseItems.invoiceId, invoiceId));

        const qtyToSubtractByProduct = new Map<number, number>();
        for (const item of oldItems) {
          const prev = qtyToSubtractByProduct.get(item.productId) ?? 0;
          qtyToSubtractByProduct.set(item.productId, round3(prev + Number(item.quantity)));
        }

        for (const [productId, qty] of qtyToSubtractByProduct.entries()) {
          if (qty > 0) {
            await tx
              .update(restaurantProducts)
              .set({
                stockQty: sql`GREATEST(0, ${restaurantProducts.stockQty} - ${qty.toFixed(3)}::numeric)`,
                updatedAt: new Date(),
              })
              .where(eq(restaurantProducts.id, productId));
          }
        }

        await tx
          .delete(restaurantPurchaseInvoices)
          .where(eq(restaurantPurchaseInvoices.id, invoiceId));

        // Clean up invoice image if no other record references it
        const imgId = parseUploadedImageId(existingInv.invoiceImageUrl);
        if (imgId && existingInv.invoiceImageUrl) {
          const [stillReferenced] = await tx
            .select({ id: restaurantPurchaseInvoices.id })
            .from(restaurantPurchaseInvoices)
            .where(eq(restaurantPurchaseInvoices.invoiceImageUrl, existingInv.invoiceImageUrl))
            .limit(1);
          if (!stillReferenced) {
            await tx.delete(restaurantImages).where(eq(restaurantImages.id, imgId));
          }
        }

        await recordRestaurantAudit(
          req.dbUser!,
          {
            entityType: 'restaurant_purchase',
            entityId: invoiceId,
            action: 'delete',
            beforeData: {
              invoiceNumber: existingInv.invoiceNumber,
              supplierName: existingInv.supplierName,
              purchaseDate: existingInv.purchaseDate,
              totalAmount: Number(existingInv.totalAmount),
              itemsCount: oldItems.length,
            },
          },
          tx,
        );
      });

      const payload = await loadBootstrapPayload();
      res.json({
        products: payload.products,
        menuItems: payload.menuItems,
        purchases: payload.purchases,
        salesLedger: payload.salesLedger,
        financialSummary: payload.financialSummary,
      });
    } catch (err) {
      const status = (err as { httpStatus?: number })?.httpStatus;
      if (status) {
        res.status(status).json({ error: (err as Error).message });
        return;
      }
      handleError(res, 'DELETE /api/restaurant/purchases/:id', err);
    }
  },
);

// ============================================================================
// SERVE / DISPATCH DISH (تقديم وإرسال الطبق + سحب تلقائي من المنتجات المتوفرة)
// ============================================================================

async function executeServeDishInTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  actor: DbUser,
  params: {
    menuItemId: number;
    quantity: number;
    roomNumber: string | null;
    guestName: string | null;
    notes: string | null;
    preparedImageUrl?: string | null;
    idempotencyKey: string | null;
  },
): Promise<{ duplicate: boolean; order: RestaurantServedOrder }> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(9842202)`);

  if (params.idempotencyKey) {
    const existingOrder = await tx
      .select()
      .from(restaurantServedOrders)
      .where(eq(restaurantServedOrders.idempotencyKey, params.idempotencyKey))
      .limit(1);
    if (existingOrder.length > 0) {
      return { duplicate: true, order: mapServedOrder(existingOrder[0]) };
    }
  }

  const [dish] = await tx
    .select()
    .from(restaurantMenuItems)
    .where(eq(restaurantMenuItems.id, params.menuItemId))
    .limit(1);

  if (!dish) {
    throw Object.assign(new Error('الطبق غير موجود في المنيو.'), { httpStatus: 404 });
  }
  if (!dish.isAvailable) {
    throw Object.assign(new Error('هذا الطبق غير متاح حاليًا في المنيو.'), { httpStatus: 409 });
  }

  const ingRows = await tx
    .select()
    .from(restaurantDishIngredients)
    .where(eq(restaurantDishIngredients.menuItemId, params.menuItemId));

  const deductedItems: RestaurantDeductedIngredient[] = [];

  if (ingRows.length > 0) {
    const prodIds = ingRows.map((i) => i.productId);
    const prodRows = await tx
      .select()
      .from(restaurantProducts)
      .where(inArray(restaurantProducts.id, prodIds));
    const prodMap = new Map(prodRows.map((p) => [p.id, p]));

    const shortages: string[] = [];
    for (const ing of ingRows) {
      const prod = prodMap.get(ing.productId);
      const needed = round3(Number(ing.quantityRequired) * params.quantity);
      const available = prod ? round3(Number(prod.stockQty)) : 0;
      if (!prod || available + 1e-9 < needed) {
        shortages.push(
          `${prod?.nameAr ?? 'منتج'} (المطلوب: ${needed} ${prod?.unit ?? ''}، المتوفر: ${available} ${prod?.unit ?? ''})`,
        );
      }
    }

    if (shortages.length > 0) {
      throw Object.assign(
        new Error(`المنتجات المتوفرة غير كافية لتحضير الطبق: ${shortages.join(' • ')}`),
        { httpStatus: 409, code: 'INSUFFICIENT_STOCK' },
      );
    }

    for (const ing of ingRows) {
      const prod = prodMap.get(ing.productId)!;
      const needed = round3(Number(ing.quantityRequired) * params.quantity);
      const newStock = Math.max(0, round3(Number(prod.stockQty) - needed));

      await tx
        .update(restaurantProducts)
        .set({
          stockQty: newStock.toFixed(3),
          updatedAt: new Date(),
        })
        .where(eq(restaurantProducts.id, prod.id));

      deductedItems.push({
        productId: prod.id,
        productNameAr: prod.nameAr,
        unit: prod.unit,
        deductedQty: needed,
      });
    }
  }

  const [[{ maxServedOrder }], [{ maxLedgerOrder }]] = await Promise.all([
    tx.select({ maxServedOrder: max(restaurantServedOrders.orderNumber) }).from(restaurantServedOrders),
    tx.select({ maxLedgerOrder: max(restaurantSalesLedger.orderNumber) }).from(restaurantSalesLedger),
  ]);
  const nextOrderNumber = Math.max(maxServedOrder ?? 0, maxLedgerOrder ?? 0) + 1;

  const unitPrice = round2(Number(dish.price));
  const totalAmount = round2(unitPrice * params.quantity);
  const { isoDate, dayAr, dayEn } = todayInSaudi();

  const uploadedImageId = parseUploadedImageId(params.preparedImageUrl);
  if (!uploadedImageId) {
    throw Object.assign(
      new Error('يلزم التقاط صورة حديثة للطبق بالكاميرا قبل الحفظ والإرسال للإدارة.'),
      { httpStatus: 400, code: 'PREPARED_PHOTO_REQUIRED' },
    );
  }

  const [imgRow] = await tx
    .select({ id: restaurantImages.id })
    .from(restaurantImages)
    .where(eq(restaurantImages.id, uploadedImageId))
    .limit(1);
  if (!imgRow) {
    throw Object.assign(
      new Error('صورة الطبق الملتقطة غير موجودة. يرجى إعادة التصوير بالكاميرا.'),
      { httpStatus: 400, code: 'PREPARED_PHOTO_NOT_FOUND' },
    );
  }

  // Strictly store ONLY the worker's live-captured photo (never fallback to static menu photo)
  const finalDishImageUrl = `/api/restaurant/images/${uploadedImageId}`;
  if (dish.imageUrl && dish.imageUrl === finalDishImageUrl) {
    throw Object.assign(
      new Error('لا يمكن استخدام صورة المنيو الثابتة؛ يلزم التقاط صورة حديثة بالكاميرا.'),
      { httpStatus: 400, code: 'STATIC_MENU_PHOTO_FORBIDDEN' },
    );
  }

  const [insertedOrder] = await tx
    .insert(restaurantServedOrders)
    .values({
      orderNumber: nextOrderNumber,
      menuItemId: dish.id,
      dishNameAr: dish.nameAr,
      dishNameEn: dish.nameEn,
      dishImageUrl: finalDishImageUrl,
      quantity: params.quantity,
      unitPrice: unitPrice.toFixed(2),
      totalAmount: totalAmount.toFixed(2),
      servedDate: isoDate,
      servedDayAr: dayAr,
      servedDayEn: dayEn,
      roomNumber: params.roomNumber,
      guestName: params.guestName,
      notes: params.notes,
      deductedSummary: JSON.stringify(deductedItems),
      servedByUserId: actor.id,
      servedByName: actor.name,
      idempotencyKey: params.idempotencyKey,
    })
    .returning();

  // Persist permanent lightweight sales entry (no photo) for Purchases Profit & Loss comparison
  await tx
    .insert(restaurantSalesLedger)
    .values({
      orderNumber: nextOrderNumber,
      servedOrderId: insertedOrder.id,
      menuItemId: dish.id,
      dishNameAr: dish.nameAr,
      dishNameEn: dish.nameEn,
      quantity: params.quantity,
      unitPrice: unitPrice.toFixed(2),
      totalAmount: totalAmount.toFixed(2),
      saleDate: isoDate,
      saleDayAr: dayAr,
      saleDayEn: dayEn,
      servedByName: actor.name,
    })
    .onConflictDoNothing();

  await recordRestaurantAudit(
    actor,
    {
      entityType: 'restaurant_order',
      entityId: insertedOrder.id,
      action: 'serve_dish',
      afterData: {
        orderNumber: nextOrderNumber,
        dishNameAr: dish.nameAr,
        quantity: params.quantity,
        totalAmount,
        deductedItems,
      },
    },
    tx,
  );

  return { duplicate: false, order: mapServedOrder(insertedOrder) };
}

restaurantRouter.post('/served', requireApprovedUser, async (req: AuthRequest, res) => {
  try {
    const menuItemId = parsePositiveInt(req.body?.menuItemId);
    const quantity = parsePositiveInt(req.body?.quantity ?? 1);
    const roomNumber =
      typeof req.body?.roomNumber === 'string' && req.body.roomNumber.trim()
        ? req.body.roomNumber.trim().slice(0, 40)
        : null;
    const guestName =
      typeof req.body?.guestName === 'string' && req.body.guestName.trim()
        ? req.body.guestName.trim().slice(0, 100)
        : null;
    const notes =
      typeof req.body?.notes === 'string' && req.body.notes.trim()
        ? req.body.notes.trim().slice(0, 300)
        : null;
    const preparedImageId = parseUploadedImageId(req.body?.preparedImageUrl);
    const preparedImageUrl = preparedImageId ? `/api/restaurant/images/${preparedImageId}` : null;
    const idempotencyKey =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim().slice(0, 100)
        : typeof req.body?.idempotencyKey === 'string'
          ? req.body.idempotencyKey.trim().slice(0, 100)
          : null;

    if (!menuItemId) {
      res.status(400).json({ error: 'يرجى اختيار الطبق المراد تقديمه.' });
      return;
    }
    if (!quantity || quantity > 500) {
      res.status(400).json({ error: 'يرجى إدخال كمية صالحة للطبق.' });
      return;
    }
    if (!preparedImageUrl) {
      res.status(400).json({
        error: 'يلزم التقاط صورة حديثة للطبق بالكاميرا قبل الحفظ والإرسال.',
        code: 'PREPARED_PHOTO_REQUIRED',
      });
      return;
    }

    const result = await db.transaction((tx) =>
      executeServeDishInTx(tx, req.dbUser!, {
        menuItemId,
        quantity,
        roomNumber,
        guestName,
        notes,
        preparedImageUrl,
        idempotencyKey,
      }),
    );

    const payload = await loadBootstrapPayload();
    res.status(result.duplicate ? 200 : 201).json({
      order: result.order,
      products: payload.products,
      menuItems: payload.menuItems,
      servedOrders: payload.servedOrders,
      guestOrders: payload.guestOrders,
      salesLedger: payload.salesLedger,
      financialSummary: payload.financialSummary,
    });
  } catch (err) {
    const httpErr = err as { httpStatus?: number; code?: string };
    if (httpErr?.httpStatus) {
      res.status(httpErr.httpStatus).json({
        error: (err as Error).message,
        code: httpErr.code,
      });
      return;
    }
    handleError(res, 'POST /api/restaurant/served', err);
  }
});

// ============================================================================
// GUEST MENU ORDERS (طلب الضيف من المنيو -> ينتقل إلى تقديم وإرسال طبق)
// ============================================================================

restaurantRouter.post('/guest-orders', requireApprovedUser, async (req: AuthRequest, res) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ error: 'يرجى اختيار صنف واحد على الأقل للطلب.' });
      return;
    }

    const mergedByMenuId = new Map<number, number>();
    for (const entry of rawItems) {
      const menuItemId = parsePositiveInt((entry as Record<string, unknown>)?.menuItemId);
      const quantity = parsePositiveInt((entry as Record<string, unknown>)?.quantity);
      if (!menuItemId || !quantity || quantity > 100) {
        res.status(400).json({ error: 'يرجى التحقق من الأصناف والكميات المطلوبة.' });
        return;
      }
      const nextQty = (mergedByMenuId.get(menuItemId) ?? 0) + quantity;
      if (nextQty > 100) {
        res.status(400).json({ error: 'الكمية المطلوبة لصنف واحد كبيرة جدًا.' });
        return;
      }
      mergedByMenuId.set(menuItemId, nextQty);
    }

    const roomNumber =
      typeof req.body?.roomNumber === 'string' && req.body.roomNumber.trim()
        ? req.body.roomNumber.trim().slice(0, 40)
        : null;
    const guestName =
      typeof req.body?.guestName === 'string' && req.body.guestName.trim()
        ? req.body.guestName.trim().slice(0, 100)
        : null;
    const notes =
      typeof req.body?.notes === 'string' && req.body.notes.trim()
        ? req.body.notes.trim().slice(0, 300)
        : null;
    const idempotencyKey =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim().slice(0, 100)
        : typeof req.body?.idempotencyKey === 'string'
          ? req.body.idempotencyKey.trim().slice(0, 100)
          : null;

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(9842203)`);

      if (idempotencyKey) {
        const existing = await tx
          .select()
          .from(restaurantGuestOrders)
          .where(eq(restaurantGuestOrders.idempotencyKey, idempotencyKey));
        if (existing.length > 0) {
          return { duplicate: true, orders: existing.map(mapGuestOrder) };
        }
      }

      const menuIds = Array.from(mergedByMenuId.keys());
      const dishRows = await tx
        .select()
        .from(restaurantMenuItems)
        .where(inArray(restaurantMenuItems.id, menuIds));

      if (dishRows.length !== menuIds.length) {
        throw Object.assign(new Error('أحد الأصناف المطلوبة غير موجود في المنيو.'), {
          httpStatus: 404,
        });
      }

      const dishById = new Map(dishRows.map((d) => [d.id, d]));
      for (const dish of dishRows) {
        if (!dish.isAvailable) {
          throw Object.assign(new Error(`الصنف «${dish.nameAr}» غير متاح حاليًا.`), {
            httpStatus: 409,
          });
        }
      }

      const [{ maxReq }] = await tx
        .select({ maxReq: max(restaurantGuestOrders.requestNumber) })
        .from(restaurantGuestOrders);
      const requestNumber = (maxReq ?? 0) + 1;

      const insertedRows: Array<typeof restaurantGuestOrders.$inferSelect> = [];
      for (const [menuItemId, quantity] of mergedByMenuId.entries()) {
        const dish = dishById.get(menuItemId)!;
        const unitPrice = round2(Number(dish.price));
        const totalAmount = round2(unitPrice * quantity);
        const [inserted] = await tx
          .insert(restaurantGuestOrders)
          .values({
            requestNumber,
            menuItemId: dish.id,
            dishNameAr: dish.nameAr,
            dishNameEn: dish.nameEn,
            dishImageUrl: dish.imageUrl,
            quantity,
            unitPrice: unitPrice.toFixed(2),
            totalAmount: totalAmount.toFixed(2),
            roomNumber,
            guestName,
            notes,
            status: 'pending',
            createdByUserId: req.dbUser!.id,
            idempotencyKey,
          })
          .returning();
        insertedRows.push(inserted);
      }

      await recordRestaurantAudit(
        req.dbUser!,
        {
          entityType: 'restaurant_order',
          entityId: insertedRows[0]?.id ?? requestNumber,
          action: 'guest_order_create',
          afterData: {
            requestNumber,
            roomNumber,
            guestName,
            items: insertedRows.map((r) => ({
              dishNameAr: r.dishNameAr,
              quantity: r.quantity,
              totalAmount: Number(r.totalAmount),
            })),
          },
        },
        tx,
      );

      return { duplicate: false, orders: insertedRows.map(mapGuestOrder) };
    });

    const payload = await loadBootstrapPayload();
    res.status(result.duplicate ? 200 : 201).json({
      orders: result.orders,
      guestOrders: payload.guestOrders,
    });
  } catch (err) {
    const httpErr = err as { httpStatus?: number; code?: string };
    if (httpErr?.httpStatus) {
      res.status(httpErr.httpStatus).json({ error: (err as Error).message, code: httpErr.code });
      return;
    }
    handleError(res, 'POST /api/restaurant/guest-orders', err);
  }
});

restaurantRouter.post(
  '/guest-orders/:id/serve',
  requireApprovedUser,
  async (req: AuthRequest, res) => {
    try {
      const guestOrderId = parsePositiveInt(req.params.id);
      if (!guestOrderId) {
        res.status(400).json({ error: 'معرف طلب الضيف غير صالح.' });
        return;
      }

      const preparedImageId = parseUploadedImageId(req.body?.preparedImageUrl);
      if (!preparedImageId) {
        res.status(400).json({
          error: 'يلزم التقاط صورة حديثة للطبق بالكاميرا قبل الاعتماد والإرسال.',
          code: 'PREPARED_PHOTO_REQUIRED',
        });
        return;
      }
      const preparedImageUrl = `/api/restaurant/images/${preparedImageId}`;

      const servedOrder = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(9842202)`);

        const [guestOrder] = await tx
          .select()
          .from(restaurantGuestOrders)
          .where(eq(restaurantGuestOrders.id, guestOrderId))
          .limit(1);

        if (!guestOrder) {
          throw Object.assign(new Error('طلب الضيف غير موجود.'), { httpStatus: 404 });
        }
        if (guestOrder.status !== 'pending') {
          throw Object.assign(new Error('تمت معالجة هذا الطلب مسبقًا.'), { httpStatus: 409 });
        }
        if (!guestOrder.menuItemId) {
          throw Object.assign(new Error('الصنف المرتبط بهذا الطلب لم يعد موجودًا في المنيو.'), {
            httpStatus: 409,
          });
        }

        const { order } = await executeServeDishInTx(tx, req.dbUser!, {
          menuItemId: guestOrder.menuItemId,
          quantity: guestOrder.quantity,
          roomNumber: guestOrder.roomNumber,
          guestName: guestOrder.guestName,
          notes: guestOrder.notes,
          preparedImageUrl,
          idempotencyKey: `guest-order-serve-${guestOrder.id}`,
        });

        await tx
          .update(restaurantGuestOrders)
          .set({
            status: 'served',
            servedOrderId: order.id,
            updatedAt: new Date(),
          })
          .where(eq(restaurantGuestOrders.id, guestOrder.id));

        return order;
      });

      const payload = await loadBootstrapPayload();
      res.status(201).json({
        order: servedOrder,
        products: payload.products,
        menuItems: payload.menuItems,
        servedOrders: payload.servedOrders,
        guestOrders: payload.guestOrders,
        salesLedger: payload.salesLedger,
        financialSummary: payload.financialSummary,
      });
    } catch (err) {
      const httpErr = err as { httpStatus?: number; code?: string };
      if (httpErr?.httpStatus) {
        res.status(httpErr.httpStatus).json({ error: (err as Error).message, code: httpErr.code });
        return;
      }
      handleError(res, 'POST /api/restaurant/guest-orders/:id/serve', err);
    }
  },
);

restaurantRouter.post(
  '/guest-orders/:id/cancel',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const guestOrderId = parsePositiveInt(req.params.id);
      if (!guestOrderId) {
        res.status(400).json({ error: 'معرف طلب الضيف غير صالح.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(restaurantGuestOrders)
        .where(eq(restaurantGuestOrders.id, guestOrderId))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'طلب الضيف غير موجود.' });
        return;
      }
      if (existing.status !== 'pending') {
        res.status(409).json({ error: 'لا يمكن إلغاء طلب تمت معالجته مسبقًا.' });
        return;
      }

      await db
        .update(restaurantGuestOrders)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(restaurantGuestOrders.id, guestOrderId));

      await recordRestaurantAudit(req.dbUser!, {
        entityType: 'restaurant_order',
        entityId: guestOrderId,
        action: 'guest_order_cancel',
        beforeData: { requestNumber: existing.requestNumber, dishNameAr: existing.dishNameAr },
      });

      const payload = await loadBootstrapPayload();
      res.json({ guestOrders: payload.guestOrders });
    } catch (err) {
      handleError(res, 'POST /api/restaurant/guest-orders/:id/cancel', err);
    }
  },
);

