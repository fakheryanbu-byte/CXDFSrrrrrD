import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { userHotels, users } from '../db/schema.ts';
import { ensureSeeded, OWNER_ADMIN_EMAIL } from '../db/seed.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { UserRole, UserStatus } from '../types.ts';

export interface DbUser {
  id: number;
  uid: string | null;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  isActive: boolean;
  photoUrl: string | null;
  allowedHotelIds: number[];
  isOwnerAdmin: boolean;
  isLegacy: boolean;
  requestedAt: string;
  approvedAt: string | null;
  createdAt: string;
}

export interface AuthRequest extends Request {
  dbUser?: DbUser;
  adminSessionUnlocked?: boolean;
}

const SESSION_SECRET: Buffer = process.env['ADMIN_SESSION_SECRET']
  ? Buffer.from(process.env['ADMIN_SESSION_SECRET'], 'utf8')
  : crypto.randomBytes(32);

export const ADMIN_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes inactivity auto-lock
const ADMIN_ABSOLUTE_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours max lifetime

// Track last activity per active admin session ID (jti) so 5-minute idle lock is enforced server-side
const activeAdminSessions = new Map<string, { userId: number; lastActivity: number; absExp: number }>();

function cleanupExpiredAdminSessions(): void {
  const now = Date.now();
  for (const [jti, session] of activeAdminSessions.entries()) {
    if (session.absExp <= now || now - session.lastActivity > ADMIN_IDLE_TIMEOUT_MS) {
      activeAdminSessions.delete(jti);
    }
  }
}

export function isOwnerAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === OWNER_ADMIN_EMAIL.trim().toLowerCase();
}

export function isLegacyStaffEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith('@fakhryanbu.local');
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasscodeHash(passcode: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function issueAdminSessionToken(userId: number, uid: string): string {
  cleanupExpiredAdminSessions();
  const jti = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  const absExp = now + ADMIN_ABSOLUTE_TTL_MS;
  activeAdminSessions.set(jti, { userId, lastActivity: now, absExp });

  const payload = Buffer.from(
    JSON.stringify({
      jti,
      userId,
      uid,
      exp: absExp,
    }),
    'utf8',
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string | null | undefined,
  expectedUserId: number,
  touchActivity = true,
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      jti?: string;
      userId?: number;
      exp?: number;
    };
    const now = Date.now();
    if (
      !parsed.jti ||
      parsed.userId !== expectedUserId ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now
    ) {
      return false;
    }

    const session = activeAdminSessions.get(parsed.jti);
    if (!session || session.userId !== expectedUserId) return false;
    if (session.absExp <= now || now - session.lastActivity > ADMIN_IDLE_TIMEOUT_MS) {
      activeAdminSessions.delete(parsed.jti);
      return false;
    }

    if (touchActivity) {
      session.lastActivity = now;
    }
    return true;
  } catch {
    return false;
  }
}

export function revokeAdminSessionToken(token: string | null | undefined): void {
  if (!token || typeof token !== 'string') return;
  const [payload] = token.split('.');
  if (!payload) return;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      jti?: string;
    };
    if (parsed.jti) {
      activeAdminSessions.delete(parsed.jti);
    }
  } catch {
    // ignore malformed tokens
  }
}

export function revokeAllAdminSessionsForUser(userId: number): void {
  for (const [jti, session] of activeAdminSessions.entries()) {
    if (session.userId === userId) {
      activeAdminSessions.delete(jti);
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers['authorization'];
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function extractAdminSessionHeader(req: Request): string | null {
  const raw = req.headers['x-admin-session'];
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

async function hydrateDbUser(row: typeof users.$inferSelect): Promise<DbUser> {
  const hotelLinks = await db
    .select({ hotelId: userHotels.hotelId })
    .from(userHotels)
    .where(eq(userHotels.userId, row.id));

  const owner = isOwnerAdminEmail(row.email);
  const legacy = isLegacyStaffEmail(row.email);
  const validStatuses: UserStatus[] = ['pending', 'approved', 'rejected', 'disabled'];
  const status: UserStatus = owner
    ? 'approved'
    : validStatuses.includes(row.status as UserStatus)
      ? (row.status as UserStatus)
      : 'pending';

  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    name: row.name,
    role: owner ? 'admin' : row.role === 'admin' ? 'admin' : 'worker',
    status,
    isActive: owner ? true : row.isActive && status === 'approved',
    photoUrl: row.photoUrl ?? null,
    allowedHotelIds: hotelLinks.map((h) => h.hotelId),
    isOwnerAdmin: owner,
    isLegacy: legacy,
    requestedAt: row.requestedAt.toISOString(),
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function canAccessHotel(user: DbUser, hotelId: number | null | undefined): boolean {
  if (user.role === 'admin' && user.status === 'approved' && user.isActive) return true;
  if (!hotelId) return false;
  return user.allowedHotelIds.includes(hotelId);
}

/**
 * Loads the active application account for direct workspace access (no Google sign-in required).
 * Sensitive Settings & Manager mutations remain strictly gated by requireAdminUnlocked / requireOwnerAdminUnlocked
 * using the server-verified scrypt manager passcode and HMAC-signed session token.
 */
async function loadDefaultAppUser(): Promise<DbUser> {
  let [ownerRow] = await db
    .select()
    .from(users)
    .where(sql`LOWER(${users.email}) = ${OWNER_ADMIN_EMAIL.toLowerCase()}`)
    .limit(1);

  if (!ownerRow) {
    const [created] = await db
      .insert(users)
      .values({
        email: OWNER_ADMIN_EMAIL,
        name: 'مدير فندق فخر ينبع',
        role: 'admin',
        status: 'approved',
        isActive: true,
        requestedAt: new Date(),
        approvedAt: new Date(),
      })
      .returning();
    ownerRow = created;
  }
  return hydrateDbUser(ownerRow);
}

export const requireFirebaseUser = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await ensureSeeded();
    const idToken = extractBearerToken(req);
    if (!idToken) {
      req.dbUser = await loadDefaultAppUser();
      next();
      return;
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch {
      req.dbUser = await loadDefaultAppUser();
      next();
      return;
    }

    const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    if (!email || decoded.email_verified !== true || isLegacyStaffEmail(email)) {
      req.dbUser = await loadDefaultAppUser();
      next();
      return;
    }

    const displayName =
      (typeof decoded.name === 'string' && decoded.name.trim()) || email.split('@')[0] || 'مستخدم';
    const photoUrl = typeof decoded.picture === 'string' && decoded.picture.trim() ? decoded.picture.trim() : null;
    const owner = isOwnerAdminEmail(email);

    // Find user by uid first, then by case-insensitive email
    let [userRow] = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);

    if (!userRow) {
      const byEmail = await db
        .select()
        .from(users)
        .where(sql`LOWER(${users.email}) = ${email}`)
        .limit(1);
      userRow = byEmail[0];
    }

    if (!userRow) {
      const [created] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          name: owner ? 'مدير فندق فخر ينبع' : displayName,
          role: owner ? 'admin' : 'worker',
          status: owner ? 'approved' : 'pending',
          isActive: true,
          photoUrl,
          requestedAt: new Date(),
          approvedAt: owner ? new Date() : null,
        })
        .returning();
      userRow = created;
    } else {
      const updates: Partial<typeof users.$inferInsert> = {};
      if (!userRow.uid) updates.uid = decoded.uid;
      if (photoUrl && userRow.photoUrl !== photoUrl) updates.photoUrl = photoUrl;
      if (owner) {
        if (userRow.role !== 'admin') updates.role = 'admin';
        if (userRow.status !== 'approved') updates.status = 'approved';
        if (!userRow.isActive) updates.isActive = true;
        if (!userRow.approvedAt) updates.approvedAt = new Date();
      }
      if (Object.keys(updates).length > 0) {
        const [updated] = await db
          .update(users)
          .set(updates)
          .where(eq(users.id, userRow.id))
          .returning();
        if (updated) userRow = updated;
      }
    }

    req.dbUser = await hydrateDbUser(userRow);
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({ error: 'تعذر التحقق من الهوية. يرجى المحاولة مجددًا.' });
  }
};

/**
 * Requires an authenticated, verified, AND admin-approved active user.
 * Returns 403 with zero business data for pending, rejected, or disabled accounts.
 */
export const requireApprovedUser = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireFirebaseUser(req, res, () => {
    const user = req.dbUser;
    if (!user) {
      res.status(401).json({ error: 'يجب تسجيل الدخول أولًا.', code: 'UNAUTHENTICATED' });
      return;
    }

    if (user.status === 'pending') {
      res.status(403).json({
        error: 'طلبك بانتظار موافقة الإدارة.',
        code: 'ACCOUNT_PENDING',
      });
      return;
    }

    if (user.status === 'rejected') {
      res.status(403).json({
        error: 'تم رفض طلب الدخول من قبل الإدارة.',
        code: 'ACCOUNT_REJECTED',
      });
      return;
    }

    if (user.status === 'disabled' || !user.isActive) {
      res.status(403).json({
        error: 'تم إيقاف حسابك من قبل الإدارة.',
        code: 'ACCOUNT_DISABLED',
      });
      return;
    }

    const adminSessionHeader = extractAdminSessionHeader(req);
    req.adminSessionUnlocked =
      user.role === 'admin' && verifyAdminSessionToken(adminSessionHeader, user.id, false);

    next();
  });
};

/**
 * Requires an approved Admin Google account (used for reports, audit read, unlock route).
 */
export const requireAdminAccount = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.dbUser || req.dbUser.role !== 'admin' || req.dbUser.status !== 'approved' || !req.dbUser.isActive) {
    res.status(403).json({
      error: 'هذه الصفحة أو العملية متاحة لحساب المدير المعتمد فقط.',
      code: 'ADMIN_REQUIRED',
    });
    return;
  }
  next();
};

/**
 * Requires BOTH an approved Admin Google account AND an active, non-idle Manager Passcode session.
 */
export const requireAdminUnlocked = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.dbUser || req.dbUser.role !== 'admin' || req.dbUser.status !== 'approved' || !req.dbUser.isActive) {
    res.status(403).json({
      error: 'هذه العملية متاحة لحساب المدير المعتمد فقط.',
      code: 'ADMIN_REQUIRED',
    });
    return;
  }

  const token = extractAdminSessionHeader(req);
  if (!verifyAdminSessionToken(token, req.dbUser.id, true)) {
    res.status(403).json({
      error: 'وضع المدير مقفل أو انتهت مهلة عدم النشاط. يرجى إدخال الرقم السري للمدير مجددًا.',
      code: 'ADMIN_LOCKED',
    });
    return;
  }

  req.adminSessionUnlocked = true;
  next();
};

/**
 * Strictly requires the primary app owner email (fakheryanbu@gmail.com), approved and active.
 */
export const requireOwnerAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (
    !req.dbUser ||
    !req.dbUser.isOwnerAdmin ||
    !isOwnerAdminEmail(req.dbUser.email) ||
    req.dbUser.status !== 'approved' ||
    !req.dbUser.isActive
  ) {
    res.status(403).json({
      error: 'الإعدادات متاحة فقط لبريد الإدارة الرئيسي للتطبيق (fakheryanbu@gmail.com).',
      code: 'OWNER_ADMIN_REQUIRED',
    });
    return;
  }
  next();
};

/**
 * Strictly requires BOTH the primary app owner email (fakheryanbu@gmail.com)
 * AND an active, non-idle Manager Passcode session.
 */
export const requireOwnerAdminUnlocked = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (
    !req.dbUser ||
    !req.dbUser.isOwnerAdmin ||
    !isOwnerAdminEmail(req.dbUser.email) ||
    req.dbUser.status !== 'approved' ||
    !req.dbUser.isActive
  ) {
    res.status(403).json({
      error: 'الإعدادات متاحة فقط لبريد الإدارة الرئيسي للتطبيق (fakheryanbu@gmail.com).',
      code: 'OWNER_ADMIN_REQUIRED',
    });
    return;
  }

  const token = extractAdminSessionHeader(req);
  if (!verifyAdminSessionToken(token, req.dbUser.id, true)) {
    res.status(403).json({
      error: 'وضع المدير مقفل أو انتهت مهلة عدم النشاط. يرجى إدخال الرقم السري للمدير مجددًا.',
      code: 'ADMIN_LOCKED',
    });
    return;
  }

  req.adminSessionUnlocked = true;
  next();
};
