import 'dotenv/config';
import express, { type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, asc, count, desc, eq, gte, inArray, lte, max, ne, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  auditLog,
  batchItems,
  batches,
  hotelSettings,
  hotels,
  items,
  laundries,
  laundryPrices,
  userHotels,
  users,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { restaurantRouter } from './src/routes/restaurant.ts';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  canAccessHotel,
  extractAdminSessionHeader,
  hashPasscode,
  isLegacyStaffEmail,
  isOwnerAdminEmail,
  issueAdminSessionToken,
  requireAdminAccount,
  requireAdminUnlocked,
  requireApprovedUser,
  requireFirebaseUser,
  requireOwnerAdminUnlocked,
  revokeAdminSessionToken,
  revokeAllAdminSessionsForUser,
  timingSafeStringEqual,
  verifyPasscodeHash,
  type AuthRequest,
  type DbUser,
} from './src/middleware/auth.ts';
import type {
  AuditLogEntry,
  BatchRecord,
  BatchStatus,
  Hotel,
  MonthlyLaundryReport,
  UserRole,
  UserStatus,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use('/api/restaurant/images', express.json({ limit: '3mb' }));
app.use(express.json({ limit: '1mb' }));

function handleRouteError(res: Response, label: string, error: unknown): void {
  console.error(`[API Error] ${label}:`, error);
  res.status(500).json({ error: 'حدث خطأ في الخادم أثناء معالجة الطلب. يرجى المحاولة لاحقًا.' });
}

function parsePositiveInt(val: unknown): number | null {
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function isValidDateString(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isValidSaudiMobile(phone: string): boolean {
  return /^05\d{8}$/.test(phone);
}

function todayInSaudiISO(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function computeOverdueDays(expectedReturnDate: string, status: BatchStatus): number {
  if (status !== 'in_laundry' && status !== 'partially_received') return 0;
  const today = todayInSaudiISO();
  if (today <= expectedReturnDate) return 0;
  const [ty, tm, td] = today.split('-').map(Number);
  const [ey, em, ed] = expectedReturnDate.split('-').map(Number);
  const tMs = Date.UTC(ty, (tm || 1) - 1, td || 1);
  const eMs = Date.UTC(ey, (em || 1) - 1, ed || 1);
  const diff = Math.floor((tMs - eMs) / (24 * 60 * 60 * 1000));
  return Math.max(0, diff);
}

async function recordAudit(
  actor: DbUser,
  params: {
    entityType: 'batch' | 'user' | 'settings';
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

async function getNextBatchNumber(): Promise<number> {
  const [row] = await db.select({ maxNum: max(batches.batchNumber) }).from(batches);
  const currentMax = row?.maxNum ?? 100;
  return Math.max(101, Number(currentMax) + 1);
}

function normalizeDigitsServer(value: string): string {
  const map: Record<string, string> = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  };
  return value.replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F]/g, (ch) => map[ch] ?? ch);
}

function sanitizeRoomNumbers(input: unknown): string[] {
  const rawTokens: string[] = [];
  if (Array.isArray(input)) {
    for (const entry of input) {
      if (typeof entry === 'string' || typeof entry === 'number') {
        rawTokens.push(String(entry));
      }
    }
  } else if (typeof input === 'string') {
    rawTokens.push(input);
  } else {
    return [];
  }

  const unique = new Set<string>();
  const MAX_ROOMS = 500;

  for (const raw of rawTokens) {
    const normalized = normalizeDigitsServer(raw);
    const parts = normalized.split(/[\s,،;؛\n\r]+/);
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
          for (let n = low; n <= high && unique.size < MAX_ROOMS; n += 1) {
            unique.add(String(n));
          }
          continue;
        }
      }
      const cleaned = token.slice(0, 20);
      if (cleaned && unique.size < MAX_ROOMS) {
        unique.add(cleaned);
      }
    }
  }

  return Array.from(unique).sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }),
  );
}

function parseStoredRoomNumbers(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return sanitizeRoomNumbers(parsed);
  } catch {
    return [];
  }
}

async function getHydratedHotels(): Promise<Hotel[]> {
  const [hotelRows, laundryRows] = await Promise.all([
    db.select().from(hotels).orderBy(asc(hotels.sortOrder), asc(hotels.id)),
    db.select().from(laundries),
  ]);
  const laundryMap = new Map(laundryRows.map((l) => [l.id, l]));
  return hotelRows.map((h) => {
    const l = h.laundryId ? laundryMap.get(h.laundryId) : undefined;
    return {
      id: h.id,
      name: h.name,
      phone: h.phone ?? null,
      roomNumbers: parseStoredRoomNumbers(h.roomNumbers),
      laundryId: h.laundryId ?? null,
      laundryName: l?.name ?? null,
      laundryAddress: l?.address ?? null,
      sortOrder: h.sortOrder,
      isActive: h.isActive,
      createdAt: h.createdAt.toISOString(),
    };
  });
}

async function hydrateUsersList() {
  const [userRows, linkRows] = await Promise.all([
    db.select().from(users).orderBy(desc(users.requestedAt), asc(users.id)),
    db.select().from(userHotels),
  ]);
  const hotelsByUser = new Map<number, number[]>();
  for (const link of linkRows) {
    const arr = hotelsByUser.get(link.userId) ?? [];
    arr.push(link.hotelId);
    hotelsByUser.set(link.userId, arr);
  }
  return userRows.map((u) => {
    const owner = isOwnerAdminEmail(u.email);
    const legacy = isLegacyStaffEmail(u.email);
    const status: UserStatus = owner
      ? 'approved'
      : (['pending', 'approved', 'rejected', 'disabled'].includes(u.status)
          ? (u.status as UserStatus)
          : 'pending');
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      name: u.name,
      role: (owner ? 'admin' : u.role === 'admin' ? 'admin' : 'worker') as UserRole,
      status,
      isActive: owner ? true : u.isActive && status === 'approved',
      photoUrl: u.photoUrl ?? null,
      allowedHotelIds: hotelsByUser.get(u.id) ?? [],
      isOwnerAdmin: owner,
      isLegacy: legacy,
      requestedAt: u.requestedAt.toISOString(),
      approvedAt: u.approvedAt ? u.approvedAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
    };
  });
}

async function hydrateBatches(batchRows: Array<typeof batches.$inferSelect>): Promise<BatchRecord[]> {
  if (batchRows.length === 0) return [];

  const batchIds = batchRows.map((b) => b.id);
  const laundryIds = [...new Set(batchRows.map((b) => b.laundryId))];

  const [laundryRows, itemRows] = await Promise.all([
    db.select().from(laundries).where(inArray(laundries.id, laundryIds)),
    db
      .select()
      .from(batchItems)
      .where(inArray(batchItems.batchId, batchIds))
      .orderBy(asc(batchItems.id)),
  ]);

  const laundryMap = new Map(laundryRows.map((l) => [l.id, l]));
  const itemsByBatch = new Map<number, typeof itemRows>();

  for (const row of itemRows) {
    const arr = itemsByBatch.get(row.batchId) ?? [];
    arr.push(row);
    itemsByBatch.set(row.batchId, arr);
  }

  return batchRows.map((b) => {
    const laundry = laundryMap.get(b.laundryId);
    const status = b.status as BatchStatus;
    const isCancelled = status === 'cancelled';

    const lines = (itemsByBatch.get(b.id) ?? []).map((it) => {
      const remaining = Math.max(0, it.deliveredQty - it.receivedQty - it.damagedQty);
      const inLaundryQty = isCancelled ? 0 : b.closedWithMissing ? 0 : remaining;
      const missingQty = isCancelled ? 0 : b.closedWithMissing ? remaining : 0;
      return {
        id: it.id,
        batchId: it.batchId,
        itemId: it.itemId,
        itemNameAr: it.itemNameAr,
        itemNameEn: it.itemNameEn,
        unitPrice: Number(it.unitPrice),
        deliveredQty: it.deliveredQty,
        receivedQty: it.receivedQty,
        damagedQty: it.damagedQty,
        inLaundryQty,
        missingQty,
        lineTotal: Number(it.lineTotal),
      };
    });

    const totalReceived = lines.reduce((sum, l) => sum + l.receivedQty, 0);
    const totalDamaged = lines.reduce((sum, l) => sum + l.damagedQty, 0);
    const totalInLaundry = lines.reduce((sum, l) => sum + l.inLaundryQty, 0);
    const totalMissing = lines.reduce((sum, l) => sum + l.missingQty, 0);
    const damagedValue = Number(
      lines.reduce((sum, l) => sum + l.damagedQty * l.unitPrice, 0).toFixed(2),
    );
    const missingValue = Number(
      lines.reduce((sum, l) => sum + l.missingQty * l.unitPrice, 0).toFixed(2),
    );

    return {
      id: b.id,
      batchNumber: b.batchNumber,
      hotelId: b.hotelId ?? null,
      hotelName: b.hotelName,
      laundryId: b.laundryId,
      laundryName: laundry?.name ?? 'مغسلة غير معروفة',
      laundryAddress: laundry?.address ?? '',
      laundryPhone: laundry?.phone ?? null,
      deliveryDate: b.deliveryDate,
      expectedReturnDate: b.expectedReturnDate,
      actualReturnDate: b.actualReturnDate ?? null,
      roomsCount: b.roomsCount ?? null,
      workerName: b.workerName,
      notes: b.notes ?? null,
      receiveNotes: b.receiveNotes ?? null,
      status,
      totalPieces: b.totalPieces,
      totalReceived,
      totalDamaged,
      totalInLaundry,
      totalMissing,
      totalAmount: Number(b.totalAmount),
      damagedValue,
      missingValue,
      createdByUserId: b.createdByUserId ?? null,
      receivedByUserId: b.receivedByUserId ?? null,
      receivedByName: b.receivedByName ?? null,
      receivedAt: b.receivedAt ? b.receivedAt.toISOString() : null,
      isReceivingClosed: b.isReceivingClosed,
      closedWithMissing: b.closedWithMissing,
      cancelledAt: b.cancelledAt ? b.cancelledAt.toISOString() : null,
      cancelledByName: b.cancelledByName ?? null,
      cancelReason: b.cancelReason ?? null,
      overdueDays: computeOverdueDays(b.expectedReturnDate, status),
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
      items: lines,
    };
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Per-user + real IP (via trust proxy) rate limiting for manager passcode attempts (max 10 per 5 min)
const unlockAttempts = new Map<string, { count: number; resetAt: number }>();

function checkUnlockRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = unlockAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    unlockAttempts.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 10) return false;
  entry.count += 1;
  return true;
}

function serializeHotelSettings(row: {
  id: number;
  hotelName: string;
  city: string;
  phone: string | null;
  notes: string | null;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    hotelName: row.hotelName,
    city: row.city,
    phone: row.phone,
    notes: row.notes,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function verifyCurrentManagerPasscode(candidate: string): Promise<boolean> {
  const [settingsRow] = await db
    .select({ managerPasscodeHash: hotelSettings.managerPasscodeHash })
    .from(hotelSettings)
    .orderBy(asc(hotelSettings.id))
    .limit(1);
  if (settingsRow?.managerPasscodeHash) {
    return verifyPasscodeHash(candidate, settingsRow.managerPasscodeHash);
  }
  const envPasscode = (process.env['ADMIN_PASSCODE'] ?? '').trim();
  if (envPasscode) {
    return timingSafeStringEqual(candidate, envPasscode);
  }
  return false;
}

// ============================================================================
// AUTH & MANAGER UNLOCK ROUTES
// ============================================================================

app.get('/api/auth/me', requireFirebaseUser, async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

app.post('/api/admin/unlock', requireApprovedUser, requireAdminAccount, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    const rateKey = `user:${user.id}:${clientIp}`;
    if (!checkUnlockRateLimit(rateKey)) {
      res.status(429).json({
        error: 'تم تجاوز عدد المحاولات المسموح بها. يرجى الانتظار بضع دقائق ثم المحاولة مجددًا.',
      });
      return;
    }

    const rawPasscode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!rawPasscode || rawPasscode.length > 128) {
      res.status(400).json({ error: 'يرجى إدخال الرقم السري للمدير.' });
      return;
    }

    const matched = await verifyCurrentManagerPasscode(rawPasscode);
    if (!matched) {
      res.status(401).json({ error: 'الرقم السري غير صحيح.' });
      return;
    }

    unlockAttempts.delete(rateKey);
    const adminSessionToken = issueAdminSessionToken(user.id, user.uid ?? user.email);
    res.json({
      adminSessionToken,
      idleTimeoutMs: ADMIN_IDLE_TIMEOUT_MS,
      user,
    });
  } catch (error) {
    handleRouteError(res, 'POST /api/admin/unlock', error);
  }
});

app.post('/api/admin/lock', requireApprovedUser, (req: AuthRequest, res) => {
  const token = extractAdminSessionHeader(req);
  if (token) revokeAdminSessionToken(token);
  res.json({ ok: true });
});

app.post(
  '/api/admin/passcode',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const currentPasscode =
        typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode : '';
      const newPasscode =
        typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';

      if (!currentPasscode) {
        res.status(400).json({ error: 'يرجى إدخال الرقم السري الحالي.' });
        return;
      }
      if (newPasscode.length < 3 || newPasscode.length > 64) {
        res.status(400).json({ error: 'يجب أن يكون الرقم السري الجديد بين 3 و 64 حرفًا أو رقمًا.' });
        return;
      }

      const matched = await verifyCurrentManagerPasscode(currentPasscode.trim());
      if (!matched) {
        res.status(401).json({ error: 'الرقم السري الحالي غير صحيح.' });
        return;
      }

      const hashed = hashPasscode(newPasscode);
      const existing = await db
        .select({ id: hotelSettings.id })
        .from(hotelSettings)
        .orderBy(asc(hotelSettings.id))
        .limit(1);

      let settingsId = 1;
      if (existing.length > 0) {
        settingsId = existing[0].id;
        await db
          .update(hotelSettings)
          .set({ managerPasscodeHash: hashed, updatedAt: new Date() })
          .where(eq(hotelSettings.id, settingsId));
      } else {
        const [inserted] = await db
          .insert(hotelSettings)
          .values({
            hotelName: 'فندق فخر ينبع',
            city: 'ينبع',
            managerPasscodeHash: hashed,
          })
          .returning();
        settingsId = inserted.id;
      }

      await recordAudit(req.dbUser!, {
        entityType: 'settings',
        entityId: settingsId,
        action: 'passcode_change',
      });

      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, 'POST /api/admin/passcode', error);
    }
  },
);

// ============================================================================
// BOOTSTRAP ROUTE
// ============================================================================

app.get('/api/bootstrap', requireApprovedUser, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;

    const [
      settingsRows,
      allHotels,
      laundryRows,
      itemRows,
      priceRows,
      nextBatchNumber,
      pendingUsersRows,
    ] = await Promise.all([
      db.select().from(hotelSettings).orderBy(asc(hotelSettings.id)).limit(1),
      getHydratedHotels(),
      db.select().from(laundries).orderBy(asc(laundries.id)),
      db.select().from(items).orderBy(asc(items.sortOrder), asc(items.id)),
      db.select().from(laundryPrices),
      getNextBatchNumber(),
      user.isOwnerAdmin && isOwnerAdminEmail(user.email)
        ? db
            .select({ id: users.id, email: users.email })
            .from(users)
            .where(eq(users.status, 'pending'))
        : Promise.resolve([]),
    ]);

    const visibleHotels =
      user.role === 'admin'
        ? allHotels
        : allHotels.filter((h) => user.allowedHotelIds.includes(h.id));

    const pendingUsersCount = pendingUsersRows.filter((u) => !isLegacyStaffEmail(u.email)).length;

    const settings = settingsRows[0] ?? {
      id: 1,
      hotelName: 'فندق فخر ينبع',
      city: 'ينبع',
      phone: null,
      notes: null,
      updatedAt: new Date(),
    };

    res.json({
      user,
      hotelSettings: serializeHotelSettings(settings),
      hotels: visibleHotels,
      laundries: laundryRows.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
      items: itemRows.map((i) => ({
        ...i,
        createdAt: i.createdAt.toISOString(),
      })),
      prices: priceRows.map((p) => ({
        id: p.id,
        laundryId: p.laundryId,
        itemId: p.itemId,
        price: p.price === null ? null : Number(p.price),
        updatedAt: p.updatedAt.toISOString(),
      })),
      staffNames: [user.name],
      nextBatchNumber,
      pendingUsersCount,
      isAdminSessionUnlocked: Boolean(req.adminSessionUnlocked),
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/bootstrap', error);
  }
});

// ============================================================================
// HOTELS ROUTES
// ============================================================================

app.get('/api/hotels', requireApprovedUser, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;
    const list = await getHydratedHotels();
    const visible =
      user.role === 'admin' ? list : list.filter((h) => user.allowedHotelIds.includes(h.id));
    res.json({ hotels: visible });
  } catch (error) {
    handleRouteError(res, 'GET /api/hotels', error);
  }
});

app.post('/api/hotels', requireApprovedUser, requireOwnerAdminUnlocked, async (req: AuthRequest, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const phone =
      typeof req.body?.phone === 'string' && req.body.phone.trim()
        ? req.body.phone.trim()
        : null;
    const laundryId =
      req.body?.laundryId === null || req.body?.laundryId === undefined || req.body?.laundryId === ''
        ? null
        : parsePositiveInt(req.body.laundryId);

    if (!name || name.length > 150) {
      res.status(400).json({ error: 'يرجى إدخال اسم الفندق بشكل صحيح.' });
      return;
    }

    if (phone !== null && !isValidSaudiMobile(phone)) {
      res.status(400).json({ error: 'رقم جوال الفندق يجب أن يكون 10 أرقام سعودية ويبدأ بـ 05.' });
      return;
    }

    const existing = await db.select().from(hotels).where(eq(hotels.name, name)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'يوجد فندق مسجل بهذا الاسم مسبقًا.' });
      return;
    }

    if (laundryId !== null) {
      const l = await db.select().from(laundries).where(eq(laundries.id, laundryId)).limit(1);
      if (l.length === 0) {
        res.status(400).json({ error: 'المغسلة المختارة غير موجودة.' });
        return;
      }
    }

    const roomNumbers = sanitizeRoomNumbers(req.body?.roomNumbers);
    const [maxRow] = await db.select({ maxSort: max(hotels.sortOrder) }).from(hotels);
    const nextSort = (maxRow?.maxSort ?? 0) + 1;

    const [inserted] = await db
      .insert(hotels)
      .values({
        name,
        phone,
        roomNumbers: JSON.stringify(roomNumbers),
        laundryId,
        sortOrder: nextSort,
        isActive: true,
      })
      .returning();

    const list = await getHydratedHotels();
    const hydrated = list.find((h) => h.id === inserted.id);
    res.status(201).json({ hotel: hydrated });
  } catch (error) {
    handleRouteError(res, 'POST /api/hotels', error);
  }
});

app.patch(
  '/api/hotels/:id',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف الفندق غير صالح.' });
        return;
      }

      const updates: Partial<typeof hotels.$inferInsert> = {};
      if (typeof req.body?.name === 'string') {
        const name = req.body.name.trim();
        if (!name || name.length > 150) {
          res.status(400).json({ error: 'اسم الفندق غير صالح.' });
          return;
        }
        updates.name = name;
      }

      if (req.body?.phone !== undefined) {
        const cleanedPhone =
          typeof req.body.phone === 'string' && req.body.phone.trim()
            ? req.body.phone.trim()
            : null;
        if (cleanedPhone !== null && !isValidSaudiMobile(cleanedPhone)) {
          res
            .status(400)
            .json({ error: 'رقم جوال الفندق يجب أن يكون 10 أرقام سعودية ويبدأ بـ 05.' });
          return;
        }
        updates.phone = cleanedPhone;
      }

      if (req.body?.laundryId !== undefined) {
        if (req.body.laundryId === null || req.body.laundryId === '') {
          updates.laundryId = null;
        } else {
          const lid = parsePositiveInt(req.body.laundryId);
          if (!lid) {
            res.status(400).json({ error: 'معرف المغسلة غير صالح.' });
            return;
          }
          const l = await db.select().from(laundries).where(eq(laundries.id, lid)).limit(1);
          if (l.length === 0) {
            res.status(404).json({ error: 'المغسلة المختارة غير موجودة.' });
            return;
          }
          updates.laundryId = lid;
        }
      }

      if (req.body?.roomNumbers !== undefined) {
        const sanitizedRooms = sanitizeRoomNumbers(req.body.roomNumbers);
        updates.roomNumbers = JSON.stringify(sanitizedRooms);
      }

      if (typeof req.body?.isActive === 'boolean') {
        updates.isActive = req.body.isActive;
      }

      if (Object.keys(updates).length === 0) {
        res.status(400).json({ error: 'لا توجد بيانات لتحديثها.' });
        return;
      }

      const [updated] = await db
        .update(hotels)
        .set(updates)
        .where(eq(hotels.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'الفندق غير موجود.' });
        return;
      }

      const list = await getHydratedHotels();
      const hydrated = list.find((h) => h.id === updated.id);
      res.json({ hotel: hydrated });
    } catch (error) {
      handleRouteError(res, 'PATCH /api/hotels/:id', error);
    }
  },
);

app.delete(
  '/api/hotels/:id',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف الفندق غير صالح.' });
        return;
      }

      const [deleted] = await db.delete(hotels).where(eq(hotels.id, id)).returning();
      if (!deleted) {
        res.status(404).json({ error: 'الفندق غير موجود.' });
        return;
      }

      res.json({ deletedId: id });
    } catch (error) {
      handleRouteError(res, 'DELETE /api/hotels/:id', error);
    }
  },
);

// ============================================================================
// LAUNDRIES ROUTES
// ============================================================================

app.get('/api/laundries', requireApprovedUser, async (_req, res) => {
  try {
    await ensureSeeded();
    const rows = await db.select().from(laundries).orderBy(asc(laundries.id));
    res.json({
      laundries: rows.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })),
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/laundries', error);
  }
});

app.post(
  '/api/laundries',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
      const phone =
        typeof req.body?.phone === 'string' && req.body.phone.trim()
          ? req.body.phone.trim()
          : null;
      const notes =
        typeof req.body?.notes === 'string' && req.body.notes.trim()
          ? req.body.notes.trim()
          : null;

      if (!name || name.length > 150) {
        res.status(400).json({ error: 'يرجى إدخال اسم المغسلة بشكل صحيح.' });
        return;
      }

      if (phone !== null && !isValidSaudiMobile(phone)) {
        res.status(400).json({ error: 'رقم جوال المغسلة يجب أن يكون 10 أرقام سعودية ويبدأ بـ 05.' });
        return;
      }

      const existing = await db.select().from(laundries).where(eq(laundries.name, name)).limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: 'توجد مغسلة مسجلة بهذا الاسم مسبقًا.' });
        return;
      }

      const created = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(laundries)
          .values({ name, address, phone, notes, isActive: true })
          .returning();

        const allItems = await tx.select({ id: items.id }).from(items);
        if (allItems.length > 0) {
          await tx
            .insert(laundryPrices)
            .values(
              allItems.map((it) => ({
                laundryId: inserted.id,
                itemId: it.id,
                price: null,
              })),
            )
            .onConflictDoNothing();
        }
        return inserted;
      });

      res.status(201).json({
        laundry: { ...created, createdAt: created.createdAt.toISOString() },
      });
    } catch (error) {
      handleRouteError(res, 'POST /api/laundries', error);
    }
  },
);

app.patch(
  '/api/laundries/:id',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف المغسلة غير صالح.' });
        return;
      }

      const updates: Partial<typeof laundries.$inferInsert> = {};
      if (typeof req.body?.name === 'string') {
        const name = req.body.name.trim();
        if (!name || name.length > 150) {
          res.status(400).json({ error: 'اسم المغسلة غير صالح.' });
          return;
        }
        updates.name = name;
      }
      if (typeof req.body?.address === 'string') {
        updates.address = req.body.address.trim();
      }
      if (req.body?.phone !== undefined) {
        const cleanedPhone =
          typeof req.body.phone === 'string' && req.body.phone.trim()
            ? req.body.phone.trim()
            : null;
        if (cleanedPhone !== null && !isValidSaudiMobile(cleanedPhone)) {
          res
            .status(400)
            .json({ error: 'رقم جوال المغسلة يجب أن يكون 10 أرقام سعودية ويبدأ بـ 05.' });
          return;
        }
        updates.phone = cleanedPhone;
      }
      if (req.body?.notes !== undefined) {
        updates.notes =
          typeof req.body.notes === 'string' && req.body.notes.trim()
            ? req.body.notes.trim()
            : null;
      }
      if (typeof req.body?.isActive === 'boolean') {
        updates.isActive = req.body.isActive;
      }

      if (Object.keys(updates).length === 0) {
        res.status(400).json({ error: 'لا توجد بيانات لتحديثها.' });
        return;
      }

      const [updated] = await db
        .update(laundries)
        .set(updates)
        .where(eq(laundries.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'المغسلة غير موجودة.' });
        return;
      }

      res.json({
        laundry: { ...updated, createdAt: updated.createdAt.toISOString() },
      });
    } catch (error) {
      handleRouteError(res, 'PATCH /api/laundries/:id', error);
    }
  },
);

app.delete(
  '/api/laundries/:id',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف المغسلة غير صالح.' });
        return;
      }

      const [{ value: batchCount }] = await db
        .select({ value: count() })
        .from(batches)
        .where(eq(batches.laundryId, id));

      if (batchCount > 0) {
        res.status(409).json({
          error: 'لا يمكن حذف المغسلة لوجود دفعات مرتبطة بها في السجل. يمكنك تعطيلها بدلًا من ذلك.',
        });
        return;
      }

      const [deleted] = await db.delete(laundries).where(eq(laundries.id, id)).returning();
      if (!deleted) {
        res.status(404).json({ error: 'المغسلة غير موجودة.' });
        return;
      }

      res.json({ deletedId: id });
    } catch (error) {
      handleRouteError(res, 'DELETE /api/laundries/:id', error);
    }
  },
);

// ============================================================================
// ITEMS ROUTES
// ============================================================================

app.get('/api/items', requireApprovedUser, async (_req, res) => {
  try {
    await ensureSeeded();
    const rows = await db.select().from(items).orderBy(asc(items.sortOrder), asc(items.id));
    res.json({
      items: rows.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })),
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/items', error);
  }
});

app.post('/api/items', requireApprovedUser, requireOwnerAdminUnlocked, async (req: AuthRequest, res) => {
  try {
    const nameAr = typeof req.body?.nameAr === 'string' ? req.body.nameAr.trim() : '';
    const nameEn = typeof req.body?.nameEn === 'string' ? req.body.nameEn.trim() : '';

    if (!nameAr || !nameEn) {
      res.status(400).json({ error: 'يرجى إدخال اسم الصنف بالعربي والإنجليزي.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [maxRow] = await tx.select({ maxSort: max(items.sortOrder) }).from(items);
      const nextSort = (maxRow?.maxSort ?? 0) + 1;

      const [inserted] = await tx
        .insert(items)
        .values({
          nameAr,
          nameEn,
          sortOrder: nextSort,
          isActive: true,
        })
        .returning();

      const allLaundries = await tx.select({ id: laundries.id }).from(laundries);
      if (allLaundries.length > 0) {
        await tx
          .insert(laundryPrices)
          .values(
            allLaundries.map((l) => ({
              laundryId: l.id,
              itemId: inserted.id,
              price: null,
            })),
          )
          .onConflictDoNothing();
      }
      return inserted;
    });

    res.status(201).json({
      item: { ...created, createdAt: created.createdAt.toISOString() },
    });
  } catch (error) {
    handleRouteError(res, 'POST /api/items', error);
  }
});

app.patch(
  '/api/items/:id',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف الصنف غير صالح.' });
        return;
      }

      const updates: Partial<typeof items.$inferInsert> = {};
      if (typeof req.body?.nameAr === 'string') {
        const nameAr = req.body.nameAr.trim();
        if (!nameAr) {
          res.status(400).json({ error: 'الاسم العربي للصنف مطلوب.' });
          return;
        }
        updates.nameAr = nameAr;
      }
      if (typeof req.body?.nameEn === 'string') {
        const nameEn = req.body.nameEn.trim();
        if (!nameEn) {
          res.status(400).json({ error: 'الاسم الإنجليزي للصنف مطلوب.' });
          return;
        }
        updates.nameEn = nameEn;
      }
      if (typeof req.body?.isActive === 'boolean') {
        updates.isActive = req.body.isActive;
      }

      const [updated] = await db.update(items).set(updates).where(eq(items.id, id)).returning();
      if (!updated) {
        res.status(404).json({ error: 'الصنف غير موجود.' });
        return;
      }

      res.json({ item: { ...updated, createdAt: updated.createdAt.toISOString() } });
    } catch (error) {
      handleRouteError(res, 'PATCH /api/items/:id', error);
    }
  },
);

app.delete(
  '/api/items/:id',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف الصنف غير صالح.' });
        return;
      }

      const [{ value: usageCount }] = await db
        .select({ value: count() })
        .from(batchItems)
        .where(eq(batchItems.itemId, id));

      if (usageCount > 0) {
        res.status(409).json({
          error: 'لا يمكن حذف هذا الصنف لأنه مستخدم في دفعات سابقة. يمكنك تعطيله بدلًا من ذلك.',
        });
        return;
      }

      const [deleted] = await db.delete(items).where(eq(items.id, id)).returning();
      if (!deleted) {
        res.status(404).json({ error: 'الصنف غير موجود.' });
        return;
      }
      res.json({ deletedId: id });
    } catch (error) {
      handleRouteError(res, 'DELETE /api/items/:id', error);
    }
  },
);

// ============================================================================
// PRICES ROUTES
// ============================================================================

app.put(
  '/api/prices',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const rawUpdates = Array.isArray(req.body?.updates) ? req.body.updates : [req.body];

      const validated: Array<{ laundryId: number; itemId: number; price: string | null }> = [];

      for (const entry of rawUpdates) {
        const laundryId = parsePositiveInt(entry?.laundryId);
        const itemId = parsePositiveInt(entry?.itemId);
        if (!laundryId || !itemId) {
          res.status(400).json({ error: 'معرف المغسلة أو الصنف غير صالح.' });
          return;
        }

        let priceStr: string | null = null;
        if (entry.price !== null && entry.price !== undefined && entry.price !== '') {
          const numericVal = Number(entry.price);
          if (!Number.isFinite(numericVal) || numericVal < 0) {
            res
              .status(400)
              .json({ error: 'السعر يجب أن يكون رقمًا موجبًا أو فارغًا (غير مسعّر).' });
            return;
          }
          priceStr = numericVal.toFixed(2);
        }

        validated.push({ laundryId, itemId, price: priceStr });
      }

      const savedRows = await db.transaction(async (tx) => {
        const results = [];
        for (const v of validated) {
          const [row] = await tx
            .insert(laundryPrices)
            .values({
              laundryId: v.laundryId,
              itemId: v.itemId,
              price: v.price,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [laundryPrices.laundryId, laundryPrices.itemId],
              set: {
                price: v.price,
                updatedAt: new Date(),
              },
            })
            .returning();
          results.push({
            id: row.id,
            laundryId: row.laundryId,
            itemId: row.itemId,
            price: row.price === null ? null : Number(row.price),
            updatedAt: row.updatedAt.toISOString(),
          });
        }
        return results;
      });

      res.json({ prices: savedRows });
    } catch (error) {
      handleRouteError(res, 'PUT /api/prices', error);
    }
  },
);

// ============================================================================
// BATCHES ROUTES (Hotel-scoped for workers, Idempotent, Audit-logged)
// ============================================================================

app.get('/api/batches', requireApprovedUser, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;
    const conditions = [];

    if (user.role !== 'admin') {
      if (user.allowedHotelIds.length === 0) {
        res.json({ batches: [] });
        return;
      }
      conditions.push(inArray(batches.hotelId, user.allowedHotelIds));
    }

    const hotelIdParam = req.query['hotelId'];
    if (hotelIdParam && hotelIdParam !== 'all') {
      const hid = parsePositiveInt(hotelIdParam);
      if (hid) {
        if (!canAccessHotel(user, hid)) {
          res.status(403).json({ error: 'غير مصرح لك بعرض فواتير هذا الفندق.' });
          return;
        }
        conditions.push(eq(batches.hotelId, hid));
      }
    }

    const laundryIdParam = req.query['laundryId'];
    if (laundryIdParam && laundryIdParam !== 'all') {
      const lid = parsePositiveInt(laundryIdParam);
      if (lid) conditions.push(eq(batches.laundryId, lid));
    }

    const statusParam = req.query['status'];
    if (
      statusParam === 'in_laundry' ||
      statusParam === 'partially_received' ||
      statusParam === 'fully_received' ||
      statusParam === 'completed_with_issues' ||
      statusParam === 'cancelled'
    ) {
      conditions.push(eq(batches.status, statusParam));
    }

    const fromDate = req.query['fromDate'];
    if (isValidDateString(fromDate)) {
      conditions.push(gte(batches.deliveryDate, fromDate));
    }

    const toDate = req.query['toDate'];
    if (isValidDateString(toDate)) {
      conditions.push(lte(batches.deliveryDate, toDate));
    }

    const rows = await db
      .select()
      .from(batches)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(batches.batchNumber));

    let hydrated = await hydrateBatches(rows);

    const search =
      typeof req.query['search'] === 'string' ? req.query['search'].trim().toLowerCase() : '';
    if (search) {
      hydrated = hydrated.filter((b) => {
        const hay = [
          String(b.batchNumber),
          b.hotelName,
          b.laundryName,
          b.workerName,
          b.notes ?? '',
          b.receiveNotes ?? '',
          b.cancelReason ?? '',
          b.deliveryDate,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(search);
      });
    }

    res.json({ batches: hydrated });
  } catch (error) {
    handleRouteError(res, 'GET /api/batches', error);
  }
});

app.post('/api/batches', requireApprovedUser, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;

    const rawIdemKey =
      typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
        ? req.body.idempotencyKey.trim().slice(0, 128)
        : typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key'].trim()
          ? req.headers['idempotency-key'].trim().slice(0, 128)
          : null;

    const hotelIdInput = parsePositiveInt(req.body?.hotelId);
    if (!hotelIdInput) {
      res.status(400).json({ error: 'يرجى اختيار الفندق أولًا.' });
      return;
    }

    if (!canAccessHotel(user, hotelIdInput)) {
      res.status(403).json({ error: 'غير مصرح لك بإنشاء فاتورة لهذا الفندق.' });
      return;
    }

    const [hotelRow] = await db
      .select()
      .from(hotels)
      .where(eq(hotels.id, hotelIdInput))
      .limit(1);
    if (!hotelRow) {
      res.status(404).json({ error: 'الفندق المختار غير موجود.' });
      return;
    }
    if (!hotelRow.laundryId) {
      res.status(400).json({
        error: `لم يتم إسناد مغسلة لفندق «${hotelRow.name}» بعد. يرجى إسناد مغسلة له من صفحة الإعدادات.`,
      });
      return;
    }

    const laundryId = hotelRow.laundryId;
    const resolvedHotelId = hotelRow.id;
    const resolvedHotelName = hotelRow.name;

    // Server-stamped dates and worker name from authenticated account (anti-tampering)
    const deliveryDate = todayInSaudiISO();
    const expectedReturnDate = addDaysISO(deliveryDate, 1);
    const workerName = user.name;
    const notes =
      typeof req.body?.notes === 'string' && req.body.notes.trim() ? req.body.notes.trim() : null;

    let roomsCount: number | null = null;
    if (
      req.body?.roomsCount !== null &&
      req.body?.roomsCount !== undefined &&
      req.body?.roomsCount !== ''
    ) {
      const r = Number(req.body.roomsCount);
      if (!Number.isInteger(r) || r < 0) {
        res.status(400).json({ error: 'عدد الغرف يجب أن يكون رقمًا صحيحًا غير سالب.' });
        return;
      }
      roomsCount = r;
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const parsedItems: Array<{ itemId: number; deliveredQty: number }> = [];
    const seenItems = new Set<number>();

    for (const line of rawItems) {
      const itemId = parsePositiveInt(line?.itemId);
      const qty = Number(line?.deliveredQty);
      if (!itemId) {
        res.status(400).json({ error: 'بيانات أحد الأصناف غير صالحة.' });
        return;
      }
      if (!Number.isInteger(qty) || qty < 0) {
        res.status(400).json({ error: 'لا يُسمح بإدخال كميات سالبة أو غير صحيحة.' });
        return;
      }
      if (qty === 0) continue;
      if (seenItems.has(itemId)) {
        res.status(400).json({ error: 'يوجد صنف مكرر في الدفعة.' });
        return;
      }
      seenItems.add(itemId);
      parsedItems.push({ itemId, deliveredQty: qty });
    }

    if (parsedItems.length === 0) {
      res.status(400).json({ error: 'يرجى تحديد كمية لصنف واحد على الأقل قبل اعتماد الدفعة.' });
      return;
    }

    const [laundryRow] = await db
      .select()
      .from(laundries)
      .where(eq(laundries.id, laundryId))
      .limit(1);
    if (!laundryRow) {
      res.status(404).json({ error: 'المغسلة المسندة غير موجودة.' });
      return;
    }

    const itemIds = parsedItems.map((i) => i.itemId);
    const [itemRows, priceRows] = await Promise.all([
      db.select().from(items).where(inArray(items.id, itemIds)),
      db
        .select()
        .from(laundryPrices)
        .where(and(eq(laundryPrices.laundryId, laundryId), inArray(laundryPrices.itemId, itemIds))),
    ]);

    const itemMap = new Map(itemRows.map((i) => [i.id, i]));
    const priceMap = new Map(priceRows.map((p) => [p.itemId, p.price]));

    const unpricedNames: string[] = [];
    const preparedLines: Array<{
      itemId: number;
      itemNameAr: string;
      itemNameEn: string;
      unitPrice: string;
      deliveredQty: number;
      lineTotal: string;
    }> = [];

    for (const entry of parsedItems) {
      const itemDef = itemMap.get(entry.itemId);
      if (!itemDef) {
        res.status(400).json({ error: 'أحد الأصناف المختارة غير موجود في القائمة.' });
        return;
      }
      const priceVal = priceMap.get(entry.itemId);
      if (priceVal === null || priceVal === undefined) {
        unpricedNames.push(`${itemDef.nameAr} (${itemDef.nameEn})`);
        continue;
      }
      const unitNum = Number(priceVal);
      const lineTotalNum = Number((unitNum * entry.deliveredQty).toFixed(2));
      preparedLines.push({
        itemId: entry.itemId,
        itemNameAr: itemDef.nameAr,
        itemNameEn: itemDef.nameEn,
        unitPrice: unitNum.toFixed(2),
        deliveredQty: entry.deliveredQty,
        lineTotal: lineTotalNum.toFixed(2),
      });
    }

    if (unpricedNames.length > 0) {
      res.status(400).json({
        error: `لا يمكن اعتماد الدفعة لأن الأصناف التالية غير مسعّرة لدى ${laundryRow.name}: ${unpricedNames.join('، ')}. يرجى إدخال السعر من الإعدادات أولًا.`,
        unpricedItems: unpricedNames,
      });
      return;
    }

    const totalPieces = preparedLines.reduce((sum, l) => sum + l.deliveredQty, 0);
    const totalAmount = preparedLines
      .reduce((sum, l) => sum + Number(l.lineTotal), 0)
      .toFixed(2);

    const txResult = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(9842101)`);

      // Idempotency check under advisory lock (prevents duplicate inserts on double-tap)
      if (rawIdemKey) {
        const [existingIdem] = await tx
          .select()
          .from(batches)
          .where(eq(batches.idempotencyKey, rawIdemKey))
          .limit(1);
        if (existingIdem) {
          return { batch: existingIdem, deduplicated: true };
        }
      }

      const [maxRow] = await tx.select({ maxNum: max(batches.batchNumber) }).from(batches);
      const nextNum = Math.max(101, Number(maxRow?.maxNum ?? 100) + 1);

      const [insertedBatch] = await tx
        .insert(batches)
        .values({
          batchNumber: nextNum,
          hotelId: resolvedHotelId,
          hotelName: resolvedHotelName,
          laundryId,
          deliveryDate,
          expectedReturnDate,
          roomsCount,
          workerName,
          notes,
          status: 'in_laundry',
          totalPieces,
          totalAmount,
          createdByUserId: user.id,
          isReceivingClosed: false,
          closedWithMissing: false,
          idempotencyKey: rawIdemKey,
        })
        .returning();

      await tx.insert(batchItems).values(
        preparedLines.map((l) => ({
          batchId: insertedBatch.id,
          itemId: l.itemId,
          itemNameAr: l.itemNameAr,
          itemNameEn: l.itemNameEn,
          unitPrice: l.unitPrice,
          deliveredQty: l.deliveredQty,
          receivedQty: 0,
          damagedQty: 0,
          lineTotal: l.lineTotal,
        })),
      );

      await recordAudit(
        user,
        {
          entityType: 'batch',
          entityId: insertedBatch.id,
          action: 'create',
          afterData: {
            batchNumber: insertedBatch.batchNumber,
            hotelName: resolvedHotelName,
            laundryName: laundryRow.name,
            totalPieces,
            totalAmount: Number(totalAmount),
            items: preparedLines.map((l) => ({
              itemNameAr: l.itemNameAr,
              deliveredQty: l.deliveredQty,
              unitPrice: Number(l.unitPrice),
            })),
          },
        },
        tx,
      );

      return { batch: insertedBatch, deduplicated: false };
    });

    const [hydrated] = await hydrateBatches([txResult.batch]);
    const nextBatchNumber = await getNextBatchNumber();
    res.status(txResult.deduplicated ? 200 : 201).json({ batch: hydrated, nextBatchNumber });
  } catch (error) {
    handleRouteError(res, 'POST /api/batches', error);
  }
});

app.patch('/api/batches/:id/receive', requireApprovedUser, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const batchId = parsePositiveInt(req.params['id']);
    if (!batchId) {
      res.status(400).json({ error: 'معرف الدفعة غير صالح.' });
      return;
    }

    const [existingBatch] = await db
      .select()
      .from(batches)
      .where(eq(batches.id, batchId))
      .limit(1);

    if (!existingBatch) {
      res.status(404).json({ error: 'الدفعة غير موجودة.' });
      return;
    }

    if (!canAccessHotel(user, existingBatch.hotelId)) {
      res.status(403).json({ error: 'غير مصرح لك باستلام فواتير هذا الفندق.' });
      return;
    }

    if (existingBatch.status === 'cancelled') {
      res.status(400).json({ error: 'لا يمكن تسجيل استلام لفاتورة ملغاة.' });
      return;
    }

    if (existingBatch.isReceivingClosed) {
      res.status(409).json({
        error: 'تم إقفال الاستلام لهذه الفاتورة. لا يمكن تعديلها إلا بعد إعادة فتحها من قبل المدير مع ذكر السبب.',
      });
      return;
    }

    const existingItems = await db
      .select()
      .from(batchItems)
      .where(eq(batchItems.batchId, batchId))
      .orderBy(asc(batchItems.id));

    const itemById = new Map(existingItems.map((i) => [i.id, i]));
    const incomingItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const closeWithMissing = req.body?.closeWithMissing === true;

    if (incomingItems.length === 0) {
      res.status(400).json({ error: 'يرجى إرسال كميات الاستلام والتالف للأصناف.' });
      return;
    }

    const updatesToApply: Array<{ id: number; receivedQty: number; damagedQty: number }> = [];
    for (const line of incomingItems) {
      const lineId = parsePositiveInt(line?.batchItemId ?? line?.id);
      const receivedQty = Number(line?.receivedQty);
      const damagedQty = Number(line?.damagedQty);

      if (!lineId || !itemById.has(lineId)) {
        res.status(400).json({ error: 'أحد البنود لا ينتمي إلى هذه الدفعة.' });
        return;
      }

      const dbItem = itemById.get(lineId)!;
      if (
        !Number.isInteger(receivedQty) ||
        !Number.isInteger(damagedQty) ||
        receivedQty < 0 ||
        damagedQty < 0
      ) {
        res.status(400).json({ error: 'لا يُسمح بإدخال كميات سالبة للمستلم أو التالف.' });
        return;
      }

      if (receivedQty + damagedQty > dbItem.deliveredQty) {
        res.status(400).json({
          error: `مجموع المستلم (${receivedQty}) والتالف (${damagedQty}) لصنف "${dbItem.itemNameAr}" أكبر من الكمية المسلّمة (${dbItem.deliveredQty}).`,
        });
        return;
      }

      updatesToApply.push({ id: lineId, receivedQty, damagedQty });
    }

    const actualReturnDate = todayInSaudiISO();
    const receiveNotes =
      req.body?.receiveNotes !== undefined
        ? typeof req.body.receiveNotes === 'string' && req.body.receiveNotes.trim()
          ? req.body.receiveNotes.trim()
          : null
        : existingBatch.receiveNotes;

    const beforeSnapshot = {
      status: existingBatch.status,
      isReceivingClosed: existingBatch.isReceivingClosed,
      closedWithMissing: existingBatch.closedWithMissing,
      receiveNotes: existingBatch.receiveNotes,
      items: existingItems.map((i) => ({
        itemNameAr: i.itemNameAr,
        deliveredQty: i.deliveredQty,
        receivedQty: i.receivedQty,
        damagedQty: i.damagedQty,
      })),
    };

    const updatedBatchRow = await db.transaction(async (tx) => {
      for (const u of updatesToApply) {
        await tx
          .update(batchItems)
          .set({ receivedQty: u.receivedQty, damagedQty: u.damagedQty })
          .where(and(eq(batchItems.id, u.id), eq(batchItems.batchId, batchId)));
      }

      const freshItems = await tx
        .select()
        .from(batchItems)
        .where(eq(batchItems.batchId, batchId))
        .orderBy(asc(batchItems.id));

      const totalDelivered = freshItems.reduce((s, i) => s + i.deliveredQty, 0);
      const totalReceived = freshItems.reduce((s, i) => s + i.receivedQty, 0);
      const totalDamaged = freshItems.reduce((s, i) => s + i.damagedQty, 0);
      const totalAccounted = totalReceived + totalDamaged;
      const totalRemaining = Math.max(0, totalDelivered - totalAccounted);

      let nextStatus: BatchStatus = 'in_laundry';
      let nextClosed = false;
      let nextClosedWithMissing = false;

      if (totalRemaining === 0) {
        nextClosed = true;
        nextClosedWithMissing = false;
        nextStatus = totalDamaged > 0 ? 'completed_with_issues' : 'fully_received';
      } else if (closeWithMissing) {
        nextClosed = true;
        nextClosedWithMissing = true;
        nextStatus = 'completed_with_issues';
      } else if (totalAccounted === 0) {
        nextStatus = 'in_laundry';
      } else {
        nextStatus = 'partially_received';
      }

      const now = new Date();
      const [updated] = await tx
        .update(batches)
        .set({
          status: nextStatus,
          isReceivingClosed: nextClosed,
          closedWithMissing: nextClosedWithMissing,
          actualReturnDate: nextStatus === 'in_laundry' ? null : actualReturnDate,
          receivedByUserId: nextStatus === 'in_laundry' ? null : user.id,
          receivedByName: nextStatus === 'in_laundry' ? null : user.name,
          receivedAt: nextStatus === 'in_laundry' ? null : now,
          receiveNotes,
          updatedAt: now,
        })
        .where(eq(batches.id, batchId))
        .returning();

      await recordAudit(
        user,
        {
          entityType: 'batch',
          entityId: batchId,
          action: closeWithMissing ? 'close_with_missing' : 'receive',
          reason: receiveNotes,
          beforeData: beforeSnapshot,
          afterData: {
            status: nextStatus,
            isReceivingClosed: nextClosed,
            closedWithMissing: nextClosedWithMissing,
            receiveNotes,
            items: freshItems.map((i) => ({
              itemNameAr: i.itemNameAr,
              deliveredQty: i.deliveredQty,
              receivedQty: i.receivedQty,
              damagedQty: i.damagedQty,
            })),
          },
        },
        tx,
      );

      return updated;
    });

    const [hydrated] = await hydrateBatches([updatedBatchRow]);
    res.json({ batch: hydrated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/batches/:id/receive', error);
  }
});

// Manager-only: Reopen a locked batch for receiving with mandatory reason
app.post(
  '/api/batches/:id/reopen',
  requireApprovedUser,
  requireAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const batchId = parsePositiveInt(req.params['id']);
      if (!batchId) {
        res.status(400).json({ error: 'معرف الدفعة غير صالح.' });
        return;
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length < 3 || reason.length > 500) {
        res.status(400).json({ error: 'يجب إدخال سبب واضح لإعادة فتح الاستلام (3 أحرف على الأقل).' });
        return;
      }

      const [existingBatch] = await db
        .select()
        .from(batches)
        .where(eq(batches.id, batchId))
        .limit(1);
      if (!existingBatch) {
        res.status(404).json({ error: 'الدفعة غير موجودة.' });
        return;
      }
      if (existingBatch.status === 'cancelled') {
        res.status(400).json({ error: 'لا يمكن إعادة فتح فاتورة ملغاة.' });
        return;
      }
      if (!existingBatch.isReceivingClosed) {
        res.status(400).json({ error: 'الفاتورة مفتوحة للاستلام بالفعل.' });
        return;
      }

      const updatedBatchRow = await db.transaction(async (tx) => {
        const freshItems = await tx
          .select()
          .from(batchItems)
          .where(eq(batchItems.batchId, batchId));
        const totalAccounted = freshItems.reduce((s, i) => s + i.receivedQty + i.damagedQty, 0);
        const nextStatus: BatchStatus = totalAccounted === 0 ? 'in_laundry' : 'partially_received';

        const [updated] = await tx
          .update(batches)
          .set({
            status: nextStatus,
            isReceivingClosed: false,
            closedWithMissing: false,
            updatedAt: new Date(),
          })
          .where(eq(batches.id, batchId))
          .returning();

        await recordAudit(
          user,
          {
            entityType: 'batch',
            entityId: batchId,
            action: 'reopen',
            reason,
            beforeData: {
              status: existingBatch.status,
              isReceivingClosed: existingBatch.isReceivingClosed,
              closedWithMissing: existingBatch.closedWithMissing,
            },
            afterData: {
              status: nextStatus,
              isReceivingClosed: false,
              closedWithMissing: false,
            },
          },
          tx,
        );

        return updated;
      });

      const [hydrated] = await hydrateBatches([updatedBatchRow]);
      res.json({ batch: hydrated });
    } catch (error) {
      handleRouteError(res, 'POST /api/batches/:id/reopen', error);
    }
  },
);

// Manager-only: Edit delivered quantities on a batch whose receiving has not started yet
app.patch(
  '/api/batches/:id/quantities',
  requireApprovedUser,
  requireAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const batchId = parsePositiveInt(req.params['id']);
      if (!batchId) {
        res.status(400).json({ error: 'معرف الدفعة غير صالح.' });
        return;
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length < 3 || reason.length > 500) {
        res.status(400).json({ error: 'يجب إدخال سبب تصحيح الكميات (3 أحرف على الأقل).' });
        return;
      }

      const [existingBatch] = await db
        .select()
        .from(batches)
        .where(eq(batches.id, batchId))
        .limit(1);
      if (!existingBatch) {
        res.status(404).json({ error: 'الدفعة غير موجودة.' });
        return;
      }
      if (existingBatch.status !== 'in_laundry' || existingBatch.isReceivingClosed) {
        res.status(409).json({
          error: 'يمكن تصحيح الكميات فقط للفواتير التي لم يبدأ استلامها بعد.',
        });
        return;
      }

      const existingItems = await db
        .select()
        .from(batchItems)
        .where(eq(batchItems.batchId, batchId))
        .orderBy(asc(batchItems.id));

      const hasAnyReceiving = existingItems.some((i) => i.receivedQty > 0 || i.damagedQty > 0);
      if (hasAnyReceiving) {
        res.status(409).json({ error: 'بدأ استلام هذه الفاتورة بالفعل ولا يمكن تصحيح كميات التسليم.' });
        return;
      }

      const incoming = Array.isArray(req.body?.items) ? req.body.items : [];
      if (incoming.length === 0) {
        res.status(400).json({ error: 'يرجى إرسال الكميات المحدثة.' });
        return;
      }

      const existingById = new Map(existingItems.map((i) => [i.id, i]));
      const updates: Array<{ id: number; deliveredQty: number; lineTotal: string }> = [];

      for (const entry of incoming) {
        const lineId = parsePositiveInt(entry?.batchItemId ?? entry?.id);
        const deliveredQty = Number(entry?.deliveredQty);
        if (!lineId || !existingById.has(lineId)) {
          res.status(400).json({ error: 'أحد البنود لا ينتمي إلى هذه الفاتورة.' });
          return;
        }
        if (!Number.isInteger(deliveredQty) || deliveredQty < 0) {
          res.status(400).json({ error: 'الكمية يجب أن تكون رقمًا صحيحًا غير سالب.' });
          return;
        }
        const row = existingById.get(lineId)!;
        const unit = Number(row.unitPrice);
        updates.push({
          id: lineId,
          deliveredQty,
          lineTotal: (unit * deliveredQty).toFixed(2),
        });
      }

      const nextTotalPieces = updates.reduce((s, u) => s + u.deliveredQty, 0);
      if (nextTotalPieces <= 0) {
        res.status(400).json({
          error: 'يجب أن يبقى إجمالي القطع أكبر من صفر. لإلغاء الفاتورة استخدم خيار «إلغاء الفاتورة».',
        });
        return;
      }

      const nextTotalAmount = updates
        .reduce((s, u) => s + Number(u.lineTotal), 0)
        .toFixed(2);

      const beforeSnapshot = {
        totalPieces: existingBatch.totalPieces,
        totalAmount: Number(existingBatch.totalAmount),
        items: existingItems.map((i) => ({
          itemNameAr: i.itemNameAr,
          deliveredQty: i.deliveredQty,
          lineTotal: Number(i.lineTotal),
        })),
      };

      const updatedBatchRow = await db.transaction(async (tx) => {
        for (const u of updates) {
          if (u.deliveredQty === 0) {
            await tx
              .delete(batchItems)
              .where(and(eq(batchItems.id, u.id), eq(batchItems.batchId, batchId)));
          } else {
            await tx
              .update(batchItems)
              .set({ deliveredQty: u.deliveredQty, lineTotal: u.lineTotal })
              .where(and(eq(batchItems.id, u.id), eq(batchItems.batchId, batchId)));
          }
        }

        const freshItems = await tx
          .select()
          .from(batchItems)
          .where(eq(batchItems.batchId, batchId))
          .orderBy(asc(batchItems.id));

        const [updated] = await tx
          .update(batches)
          .set({
            totalPieces: nextTotalPieces,
            totalAmount: nextTotalAmount,
            updatedAt: new Date(),
          })
          .where(eq(batches.id, batchId))
          .returning();

        await recordAudit(
          user,
          {
            entityType: 'batch',
            entityId: batchId,
            action: 'edit_quantities',
            reason,
            beforeData: beforeSnapshot,
            afterData: {
              totalPieces: nextTotalPieces,
              totalAmount: Number(nextTotalAmount),
              items: freshItems.map((i) => ({
                itemNameAr: i.itemNameAr,
                deliveredQty: i.deliveredQty,
                lineTotal: Number(i.lineTotal),
              })),
            },
          },
          tx,
        );

        return updated;
      });

      const [hydrated] = await hydrateBatches([updatedBatchRow]);
      res.json({ batch: hydrated });
    } catch (error) {
      handleRouteError(res, 'PATCH /api/batches/:id/quantities', error);
    }
  },
);

// Manager-only: Cancel batch with mandatory reason (replaces hard delete; batch number never reused)
app.post(
  '/api/batches/:id/cancel',
  requireApprovedUser,
  requireAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const batchId = parsePositiveInt(req.params['id']);
      if (!batchId) {
        res.status(400).json({ error: 'معرف الدفعة غير صالح.' });
        return;
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length < 3 || reason.length > 500) {
        res.status(400).json({ error: 'يجب إدخال سبب إلغاء الفاتورة (3 أحرف على الأقل).' });
        return;
      }

      const [existingBatch] = await db
        .select()
        .from(batches)
        .where(eq(batches.id, batchId))
        .limit(1);

      if (!existingBatch) {
        res.status(404).json({ error: 'الدفعة غير موجودة.' });
        return;
      }

      if (existingBatch.status === 'cancelled') {
        res.status(400).json({ error: 'هذه الفاتورة ملغاة مسبقًا.' });
        return;
      }

      const updatedBatchRow = await db.transaction(async (tx) => {
        const now = new Date();
        const [updated] = await tx
          .update(batches)
          .set({
            status: 'cancelled',
            isReceivingClosed: true,
            cancelledAt: now,
            cancelledByUserId: user.id,
            cancelledByName: user.name,
            cancelReason: reason,
            updatedAt: now,
          })
          .where(eq(batches.id, batchId))
          .returning();

        await recordAudit(
          user,
          {
            entityType: 'batch',
            entityId: batchId,
            action: 'cancel',
            reason,
            beforeData: {
              status: existingBatch.status,
              totalPieces: existingBatch.totalPieces,
              totalAmount: Number(existingBatch.totalAmount),
            },
            afterData: {
              status: 'cancelled',
              cancelReason: reason,
            },
          },
          tx,
        );

        return updated;
      });

      const [hydrated] = await hydrateBatches([updatedBatchRow]);
      res.json({ batch: hydrated });
    } catch (error) {
      handleRouteError(res, 'POST /api/batches/:id/cancel', error);
    }
  },
);

// Hard delete is intentionally disabled to protect history and sequential numbering
app.delete('/api/batches/:id', requireApprovedUser, requireAdminUnlocked, (_req, res) => {
  res.status(405).json({
    error: 'الحذف النهائي غير متاح حفاظًا على السجل. استخدم خيار «إلغاء الفاتورة» مع ذكر السبب.',
  });
});

// Manager-only: Audit trail for a specific batch
app.get(
  '/api/batches/:id/audit',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      const batchId = parsePositiveInt(req.params['id']);
      if (!batchId) {
        res.status(400).json({ error: 'معرف الدفعة غير صالح.' });
        return;
      }

      const rows = await db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.entityType, 'batch'), eq(auditLog.entityId, batchId)))
        .orderBy(desc(auditLog.createdAt), desc(auditLog.id));

      const entries: AuditLogEntry[] = rows.map((r) => ({
        id: r.id,
        entityType: r.entityType,
        entityId: r.entityId,
        action: r.action,
        actorUserId: r.actorUserId ?? null,
        actorName: r.actorName,
        actorEmail: r.actorEmail,
        reason: r.reason ?? null,
        beforeData: r.beforeData ? safeParseJson(r.beforeData) : null,
        afterData: r.afterData ? safeParseJson(r.afterData) : null,
        createdAt: r.createdAt.toISOString(),
      }));

      res.json({ logs: entries });
    } catch (error) {
      handleRouteError(res, 'GET /api/batches/:id/audit', error);
    }
  },
);

function safeParseJson(raw: string): Record<string, unknown> | null {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ============================================================================
// MONTHLY REPORTS ROUTE (Admin only, excludes cancelled, includes damaged/missing values info-only)
// ============================================================================

app.get(
  '/api/reports/monthly',
  requireApprovedUser,
  requireAdminAccount,
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const rawMonth =
        typeof req.query['month'] === 'string' && /^\d{4}-\d{2}$/.test(req.query['month'])
          ? req.query['month']
          : todayInSaudiISO().slice(0, 7);

      const [yearStr, monthStr] = rawMonth.split('-');
      const year = Number(yearStr);
      const month = Number(monthStr);
      const lastDay = new Date(year, month, 0).getDate();
      const fromDate = `${rawMonth}-01`;
      const toDate = `${rawMonth}-${String(lastDay).padStart(2, '0')}`;

      const laundryIdParam = req.query['laundryId'];
      const filterLaundryId =
        laundryIdParam && laundryIdParam !== 'all' ? parsePositiveInt(laundryIdParam) : null;

      const hotelIdParam = req.query['hotelId'];
      const filterHotelId =
        hotelIdParam && hotelIdParam !== 'all' ? parsePositiveInt(hotelIdParam) : null;

      const conditions = [
        gte(batches.deliveryDate, fromDate),
        lte(batches.deliveryDate, toDate),
        ne(batches.status, 'cancelled'),
      ];
      if (filterLaundryId) {
        conditions.push(eq(batches.laundryId, filterLaundryId));
      }
      if (filterHotelId) {
        conditions.push(eq(batches.hotelId, filterHotelId));
      }

      const [settingsRows, allLaundries, matchingBatches] = await Promise.all([
        db.select().from(hotelSettings).orderBy(asc(hotelSettings.id)).limit(1),
        db.select().from(laundries).orderBy(asc(laundries.id)),
        db
          .select()
          .from(batches)
          .where(and(...conditions))
          .orderBy(asc(batches.batchNumber)),
      ]);

      const hydrated = await hydrateBatches(matchingBatches);
      const targetLaundries = filterLaundryId
        ? allLaundries.filter((l) => l.id === filterLaundryId)
        : allLaundries;

      const reports: MonthlyLaundryReport[] = targetLaundries.map((l) => {
        const lBatches = hydrated.filter((b) => b.laundryId === l.id);
        const itemAgg = new Map<
          number,
          {
            itemId: number;
            itemNameAr: string;
            itemNameEn: string;
            deliveredQty: number;
            receivedQty: number;
            damagedQty: number;
            inLaundryQty: number;
            missingQty: number;
            totalAmount: number;
            damagedValue: number;
            missingValue: number;
          }
        >();

        for (const b of lBatches) {
          for (const line of b.items) {
            const prev = itemAgg.get(line.itemId) ?? {
              itemId: line.itemId,
              itemNameAr: line.itemNameAr,
              itemNameEn: line.itemNameEn,
              deliveredQty: 0,
              receivedQty: 0,
              damagedQty: 0,
              inLaundryQty: 0,
              missingQty: 0,
              totalAmount: 0,
              damagedValue: 0,
              missingValue: 0,
            };
            prev.deliveredQty += line.deliveredQty;
            prev.receivedQty += line.receivedQty;
            prev.damagedQty += line.damagedQty;
            prev.inLaundryQty += line.inLaundryQty;
            prev.missingQty += line.missingQty;
            prev.totalAmount = Number((prev.totalAmount + line.lineTotal).toFixed(2));
            prev.damagedValue = Number(
              (prev.damagedValue + line.damagedQty * line.unitPrice).toFixed(2),
            );
            prev.missingValue = Number(
              (prev.missingValue + line.missingQty * line.unitPrice).toFixed(2),
            );
            itemAgg.set(line.itemId, prev);
          }
        }

        return {
          laundryId: l.id,
          laundryName: l.name,
          laundryAddress: l.address,
          laundryPhone: l.phone ?? null,
          batchesCount: lBatches.length,
          inLaundryCount: lBatches.filter((b) => b.status === 'in_laundry').length,
          partiallyReceivedCount: lBatches.filter((b) => b.status === 'partially_received').length,
          fullyReceivedCount: lBatches.filter((b) => b.status === 'fully_received').length,
          completedWithIssuesCount: lBatches.filter((b) => b.status === 'completed_with_issues')
            .length,
          totalDelivered: lBatches.reduce((s, b) => s + b.totalPieces, 0),
          totalReceived: lBatches.reduce((s, b) => s + b.totalReceived, 0),
          totalDamaged: lBatches.reduce((s, b) => s + b.totalDamaged, 0),
          totalInLaundry: lBatches.reduce((s, b) => s + b.totalInLaundry, 0),
          totalMissing: lBatches.reduce((s, b) => s + b.totalMissing, 0),
          totalAmount: Number(lBatches.reduce((s, b) => s + b.totalAmount, 0).toFixed(2)),
          totalDamagedValue: Number(lBatches.reduce((s, b) => s + b.damagedValue, 0).toFixed(2)),
          totalMissingValue: Number(lBatches.reduce((s, b) => s + b.missingValue, 0).toFixed(2)),
          itemBreakdown: Array.from(itemAgg.values()),
          batches: lBatches,
        };
      });

      const totals = {
        batchesCount: reports.reduce((s, r) => s + r.batchesCount, 0),
        totalDelivered: reports.reduce((s, r) => s + r.totalDelivered, 0),
        totalReceived: reports.reduce((s, r) => s + r.totalReceived, 0),
        totalDamaged: reports.reduce((s, r) => s + r.totalDamaged, 0),
        totalInLaundry: reports.reduce((s, r) => s + r.totalInLaundry, 0),
        totalMissing: reports.reduce((s, r) => s + r.totalMissing, 0),
        totalAmount: Number(reports.reduce((s, r) => s + r.totalAmount, 0).toFixed(2)),
        totalDamagedValue: Number(
          reports.reduce((s, r) => s + r.totalDamagedValue, 0).toFixed(2),
        ),
        totalMissingValue: Number(
          reports.reduce((s, r) => s + r.totalMissingValue, 0).toFixed(2),
        ),
      };

      res.json({
        month: rawMonth,
        hotelName: settingsRows[0]?.hotelName ?? 'فندق فخر ينبع',
        generatedAt: new Date().toISOString(),
        totals,
        laundries: reports,
      });
    } catch (error) {
      handleRouteError(res, 'GET /api/reports/monthly', error);
    }
  },
);

// ============================================================================
// HOTEL SETTINGS & USER APPROVAL / ACCESS MANAGEMENT ROUTES
// ============================================================================

app.patch(
  '/api/settings',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const hotelName =
        typeof req.body?.hotelName === 'string' ? req.body.hotelName.trim() : '';
      const city = typeof req.body?.city === 'string' ? req.body.city.trim() : '';
      const phone =
        typeof req.body?.phone === 'string' && req.body.phone.trim()
          ? req.body.phone.trim()
          : null;
      const notes =
        typeof req.body?.notes === 'string' && req.body.notes.trim()
          ? req.body.notes.trim()
          : null;

      if (!hotelName) {
        res.status(400).json({ error: 'اسم الفندق مطلوب.' });
        return;
      }

      const existing = await db
        .select()
        .from(hotelSettings)
        .orderBy(asc(hotelSettings.id))
        .limit(1);

      let updated;
      if (existing.length > 0) {
        [updated] = await db
          .update(hotelSettings)
          .set({ hotelName, city: city || 'ينبع', phone, notes, updatedAt: new Date() })
          .where(eq(hotelSettings.id, existing[0].id))
          .returning();
      } else {
        [updated] = await db
          .insert(hotelSettings)
          .values({ hotelName, city: city || 'ينبع', phone, notes })
          .returning();
      }

      res.json({
        hotelSettings: serializeHotelSettings(updated),
      });
    } catch (error) {
      handleRouteError(res, 'PATCH /api/settings', error);
    }
  },
);

app.get('/api/users', requireApprovedUser, requireOwnerAdminUnlocked, async (_req, res) => {
  try {
    const list = await hydrateUsersList();
    res.json({ users: list });
  } catch (error) {
    handleRouteError(res, 'GET /api/users', error);
  }
});

app.post(
  '/api/users/:id/approve',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف المستخدم غير صالح.' });
        return;
      }

      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        res.status(404).json({ error: 'المستخدم غير موجود.' });
        return;
      }
      if (isLegacyStaffEmail(target.email)) {
        res.status(400).json({ error: 'الأسماء القديمة للسجل فقط ولا تمنح صلاحية دخول.' });
        return;
      }

      const role: UserRole =
        isOwnerAdminEmail(target.email) || req.body?.role === 'admin' ? 'admin' : 'worker';
      const rawHotelIds = Array.isArray(req.body?.allowedHotelIds) ? req.body.allowedHotelIds : [];
      const hotelIds = [
        ...new Set(
          rawHotelIds
            .map((v: unknown) => parsePositiveInt(v))
            .filter((n: number | null): n is number => n !== null),
        ),
      ];

      if (role === 'worker' && hotelIds.length === 0) {
        res.status(400).json({ error: 'يرجى اختيار فندق واحد على الأقل مسموح للعامل.' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            role,
            status: 'approved',
            isActive: true,
            approvedAt: new Date(),
            approvedByUserId: actor.id,
          })
          .where(eq(users.id, id));

        await tx.delete(userHotels).where(eq(userHotels.userId, id));
        if (hotelIds.length > 0) {
          await tx
            .insert(userHotels)
            .values(hotelIds.map((hid) => ({ userId: id, hotelId: Number(hid) })))
            .onConflictDoNothing();
        }

        await recordAudit(
          actor,
          {
            entityType: 'user',
            entityId: id,
            action: 'user_approve',
            beforeData: { role: target.role, status: target.status, isActive: target.isActive },
            afterData: { role, status: 'approved', isActive: true, allowedHotelIds: hotelIds },
          },
          tx,
        );
      });

      const list = await hydrateUsersList();
      const updated = list.find((u) => u.id === id);
      res.json({ user: updated });
    } catch (error) {
      handleRouteError(res, 'POST /api/users/:id/approve', error);
    }
  },
);

app.post(
  '/api/users/:id/reject',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف المستخدم غير صالح.' });
        return;
      }

      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        res.status(404).json({ error: 'المستخدم غير موجود.' });
        return;
      }
      if (isOwnerAdminEmail(target.email)) {
        res.status(400).json({ error: 'لا يمكن رفض حساب الإدارة الأساسي.' });
        return;
      }
      if (target.id === actor.id) {
        res.status(400).json({ error: 'لا يمكنك رفض حسابك الحالي.' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ status: 'rejected', isActive: false })
          .where(eq(users.id, id));

        await recordAudit(
          actor,
          {
            entityType: 'user',
            entityId: id,
            action: 'user_reject',
            beforeData: { role: target.role, status: target.status, isActive: target.isActive },
            afterData: { status: 'rejected', isActive: false },
          },
          tx,
        );
      });

      revokeAllAdminSessionsForUser(id);
      const list = await hydrateUsersList();
      res.json({ user: list.find((u) => u.id === id) });
    } catch (error) {
      handleRouteError(res, 'POST /api/users/:id/reject', error);
    }
  },
);

app.patch(
  '/api/users/:id',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف المستخدم غير صالح.' });
        return;
      }

      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        res.status(404).json({ error: 'المستخدم غير موجود.' });
        return;
      }

      const targetIsOwner = isOwnerAdminEmail(target.email);
      const targetIsLegacy = isLegacyStaffEmail(target.email);

      const nextName =
        typeof req.body?.name === 'string' && req.body.name.trim()
          ? req.body.name.trim()
          : target.name;

      let nextRole: UserRole =
        req.body?.role === 'admin' || req.body?.role === 'worker'
          ? req.body.role
          : (target.role as UserRole);
      let nextStatus: UserStatus =
        req.body?.status === 'approved' ||
        req.body?.status === 'disabled' ||
        req.body?.status === 'rejected' ||
        req.body?.status === 'pending'
          ? req.body.status
          : (target.status as UserStatus);

      if (typeof req.body?.isActive === 'boolean' && req.body?.status === undefined) {
        nextStatus = req.body.isActive ? 'approved' : 'disabled';
      }

      if (targetIsOwner) {
        if (nextRole !== 'admin' || nextStatus !== 'approved') {
          res
            .status(400)
            .json({ error: 'لا يمكن إيقاف أو تخفيض صلاحية حساب الإدارة الأساسي.' });
          return;
        }
        nextRole = 'admin';
        nextStatus = 'approved';
      }

      if (targetIsLegacy) {
        res.status(400).json({ error: 'الأسماء القديمة محفوظة للسجل فقط ولا تمنح صلاحية دخول.' });
        return;
      }

      if (target.id === actor.id && (nextRole !== 'admin' || nextStatus !== 'approved')) {
        res.status(400).json({ error: 'لا يمكنك تعطيل أو تخفيض صلاحية حسابك الحالي.' });
        return;
      }

      const nextIsActive = nextStatus === 'approved';
      const hasHotelIdsUpdate = Array.isArray(req.body?.allowedHotelIds);
      const nextHotelIds = hasHotelIdsUpdate
        ? [
            ...new Set(
              req.body.allowedHotelIds
                .map((v: unknown) => parsePositiveInt(v))
                .filter((n: number | null): n is number => n !== null),
            ),
          ]
        : null;

      if (nextRole === 'worker' && nextStatus === 'approved' && nextHotelIds !== null && nextHotelIds.length === 0) {
        res.status(400).json({ error: 'يرجى تحديد فندق واحد على الأقل مسموح للعامل.' });
        return;
      }

      const prevLinks = await db
        .select({ hotelId: userHotels.hotelId })
        .from(userHotels)
        .where(eq(userHotels.userId, id));

      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            name: nextName,
            role: nextRole,
            status: nextStatus,
            isActive: nextIsActive,
            approvedAt: nextStatus === 'approved' ? target.approvedAt ?? new Date() : target.approvedAt,
          })
          .where(eq(users.id, id));

        if (nextHotelIds !== null) {
          await tx.delete(userHotels).where(eq(userHotels.userId, id));
          if (nextHotelIds.length > 0) {
            await tx
              .insert(userHotels)
              .values(nextHotelIds.map((hid) => ({ userId: id, hotelId: Number(hid) })))
              .onConflictDoNothing();
          }
        }

        const action =
          target.status !== 'disabled' && nextStatus === 'disabled'
            ? 'user_disable'
            : target.status === 'disabled' && nextStatus === 'approved'
              ? 'user_enable'
              : 'user_update';

        await recordAudit(
          actor,
          {
            entityType: 'user',
            entityId: id,
            action,
            beforeData: {
              name: target.name,
              role: target.role,
              status: target.status,
              allowedHotelIds: prevLinks.map((l) => l.hotelId),
            },
            afterData: {
              name: nextName,
              role: nextRole,
              status: nextStatus,
              allowedHotelIds: nextHotelIds ?? prevLinks.map((l) => l.hotelId),
            },
          },
          tx,
        );
      });

      if (nextRole !== 'admin' || nextStatus !== 'approved') {
        revokeAllAdminSessionsForUser(id);
      }

      const list = await hydrateUsersList();
      res.json({ user: list.find((u) => u.id === id) });
    } catch (error) {
      handleRouteError(res, 'PATCH /api/users/:id', error);
    }
  },
);

app.delete(
  '/api/users/:id',
  requireApprovedUser,
  requireOwnerAdminUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const actor = req.dbUser!;
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'معرف المستخدم غير صالح.' });
        return;
      }

      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        res.status(404).json({ error: 'المستخدم غير موجود.' });
        return;
      }
      if (isOwnerAdminEmail(target.email) || actor.id === id) {
        res.status(400).json({ error: 'لا يمكن حذف حساب الإدارة الأساسي أو حسابك الحالي.' });
        return;
      }

      revokeAllAdminSessionsForUser(id);
      await db.delete(users).where(eq(users.id, id));
      res.json({ deletedId: id });
    } catch (error) {
      handleRouteError(res, 'DELETE /api/users/:id', error);
    }
  },
);

app.use('/api/restaurant', restaurantRouter);

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
// ============================================================================

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
            'const transport = normalizeModuleRunnerTransport({ connect() {}, disconnect() {}, send() {} });',
          )
          .replace(
            /setupForwardConsoleHandler\(transport,\s*forwardConsole\)\s*;?/g,
            '/* forwardConsole disabled */',
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env['PORT'] ?? 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hotel Fakhr Yanbu Laundry server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
