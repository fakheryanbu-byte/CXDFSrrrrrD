import type {
  AppUser,
  AuditLogEntry,
  BatchRecord,
  BootstrapPayload,
  Hotel,
  HotelSettings,
  Laundry,
  LaundryPrice,
  LinenItem,
  MonthlyReportResponse,
  RestaurantBootstrapPayload,
  RestaurantCategory,
  RestaurantFinancialSummary,
  RestaurantGuestOrder,
  RestaurantMenuItem,
  RestaurantProduct,
  RestaurantPurchaseInvoice,
  RestaurantSaleRecord,
  RestaurantServedOrder,
  ScannedPurchaseInvoiceResult,
  UserRole,
  UserStatus,
} from '../types';
import { getFirebaseIdToken } from './firebase';

let adminSessionToken: string | null = null;
let onAuthStatusInvalidated: ((code: string) => void) | null = null;

export function setAdminSessionToken(token: string | null): void {
  adminSessionToken = token;
}

export function getAdminSessionToken(): string | null {
  return adminSessionToken;
}

export function setAuthInvalidationListener(cb: ((code: string) => void) | null): void {
  onAuthStatusInvalidated = cb;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const buildHeaders = (idToken: string | null): Headers => {
    const headers = new Headers(init.headers);
    if (idToken) {
      headers.set('Authorization', `Bearer ${idToken}`);
    }
    if (adminSessionToken) {
      headers.set('X-Admin-Session', adminSessionToken);
    }
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return headers;
  };

  const idToken = await getFirebaseIdToken(false);
  const res = await fetch(input, { ...init, headers: buildHeaders(idToken) });

  // Automatically refresh an expired Firebase ID token once before failing
  if (res.status === 401 && idToken) {
    const refreshedToken = await getFirebaseIdToken(true);
    if (refreshedToken && refreshedToken !== idToken) {
      return fetch(input, { ...init, headers: buildHeaders(refreshedToken) });
    }
  }

  return res;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = typeof data?.code === 'string' ? data.code : undefined;
    const message =
      typeof data?.error === 'string' ? data.error : 'حدث خطأ أثناء الاتصال بالخادم.';

    if (
      code &&
      (code === 'ACCOUNT_DISABLED' ||
        code === 'ACCOUNT_REJECTED' ||
        code === 'ACCOUNT_PENDING' ||
        code === 'ADMIN_LOCKED' ||
        code === 'OWNER_ADMIN_REQUIRED')
    ) {
      if (code === 'ADMIN_LOCKED') {
        adminSessionToken = null;
      }
      onAuthStatusInvalidated?.(code);
    }

    throw new ApiError(message, res.status, code);
  }
  return data as T;
}

export const api = {
  async me(): Promise<{ user: AppUser }> {
    const res = await apiFetch('/api/auth/me');
    return parseJson<{ user: AppUser }>(res);
  },

  async unlockAdmin(
    passcode: string,
  ): Promise<{ adminSessionToken: string; idleTimeoutMs: number; user: AppUser }> {
    const res = await apiFetch('/api/admin/unlock', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
    return parseJson<{ adminSessionToken: string; idleTimeoutMs: number; user: AppUser }>(res);
  },

  async lockAdmin(): Promise<void> {
    try {
      await apiFetch('/api/admin/lock', { method: 'POST' });
    } catch {
      // best effort server session cleanup
    } finally {
      adminSessionToken = null;
    }
  },

  async updateAdminPasscode(currentPasscode: string, newPasscode: string): Promise<void> {
    const res = await apiFetch('/api/admin/passcode', {
      method: 'POST',
      body: JSON.stringify({ currentPasscode, newPasscode }),
    });
    await parseJson(res);
  },

  async bootstrap(): Promise<BootstrapPayload> {
    const res = await apiFetch('/api/bootstrap');
    return parseJson<BootstrapPayload>(res);
  },

  async createHotel(payload: {
    name: string;
    phone?: string | null;
    roomNumbers?: string[];
    laundryId: number | null;
  }): Promise<Hotel> {
    const res = await apiFetch('/api/hotels', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ hotel: Hotel }>(res);
    return data.hotel;
  },

  async updateHotel(
    id: number,
    payload: Partial<{
      name: string;
      phone: string | null;
      roomNumbers: string[];
      laundryId: number | null;
      isActive: boolean;
    }>,
  ): Promise<Hotel> {
    const res = await apiFetch(`/api/hotels/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ hotel: Hotel }>(res);
    return data.hotel;
  },

  async deleteHotel(id: number): Promise<void> {
    const res = await apiFetch(`/api/hotels/${id}`, { method: 'DELETE' });
    await parseJson(res);
  },

  async getBatches(filters?: {
    hotelId?: string;
    laundryId?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
  }): Promise<BatchRecord[]> {
    const params = new URLSearchParams();
    if (filters?.hotelId && filters.hotelId !== 'all') {
      params.set('hotelId', filters.hotelId);
    }
    if (filters?.laundryId && filters.laundryId !== 'all') {
      params.set('laundryId', filters.laundryId);
    }
    if (filters?.status && filters.status !== 'all') {
      params.set('status', filters.status);
    }
    if (filters?.fromDate) params.set('fromDate', filters.fromDate);
    if (filters?.toDate) params.set('toDate', filters.toDate);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    const qs = params.toString();
    const res = await apiFetch(`/api/batches${qs ? `?${qs}` : ''}`);
    const data = await parseJson<{ batches: BatchRecord[] }>(res);
    return data.batches;
  },

  async createBatch(payload: {
    hotelId: number;
    roomsCount: number | null;
    notes: string;
    idempotencyKey: string;
    items: Array<{ itemId: number; deliveredQty: number }>;
  }): Promise<{ batch: BatchRecord; nextBatchNumber: number }> {
    const res = await apiFetch('/api/batches', {
      method: 'POST',
      headers: { 'Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload),
    });
    return parseJson<{ batch: BatchRecord; nextBatchNumber: number }>(res);
  },

  async receiveBatch(
    batchId: number,
    payload: {
      receiveNotes: string;
      closeWithMissing?: boolean;
      items: Array<{ batchItemId: number; receivedQty: number; damagedQty: number }>;
    },
  ): Promise<BatchRecord> {
    const res = await apiFetch(`/api/batches/${batchId}/receive`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ batch: BatchRecord }>(res);
    return data.batch;
  },

  async reopenBatch(batchId: number, reason: string): Promise<BatchRecord> {
    const res = await apiFetch(`/api/batches/${batchId}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    const data = await parseJson<{ batch: BatchRecord }>(res);
    return data.batch;
  },

  async editBatchQuantities(
    batchId: number,
    payload: {
      reason: string;
      items: Array<{ batchItemId: number; deliveredQty: number }>;
    },
  ): Promise<BatchRecord> {
    const res = await apiFetch(`/api/batches/${batchId}/quantities`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ batch: BatchRecord }>(res);
    return data.batch;
  },

  async cancelBatch(batchId: number, reason: string): Promise<BatchRecord> {
    const res = await apiFetch(`/api/batches/${batchId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    const data = await parseJson<{ batch: BatchRecord }>(res);
    return data.batch;
  },

  async getBatchAudit(batchId: number): Promise<AuditLogEntry[]> {
    const res = await apiFetch(`/api/batches/${batchId}/audit`);
    const data = await parseJson<{ logs: AuditLogEntry[] }>(res);
    return data.logs;
  },

  async createLaundry(payload: {
    name: string;
    address: string;
    phone: string;
    notes?: string;
  }): Promise<Laundry> {
    const res = await apiFetch('/api/laundries', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ laundry: Laundry }>(res);
    return data.laundry;
  },

  async updateLaundry(
    id: number,
    payload: Partial<{
      name: string;
      address: string;
      phone: string | null;
      notes: string | null;
      isActive: boolean;
    }>,
  ): Promise<Laundry> {
    const res = await apiFetch(`/api/laundries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ laundry: Laundry }>(res);
    return data.laundry;
  },

  async deleteLaundry(id: number): Promise<void> {
    const res = await apiFetch(`/api/laundries/${id}`, { method: 'DELETE' });
    await parseJson(res);
  },

  async createItem(payload: { nameAr: string; nameEn: string }): Promise<LinenItem> {
    const res = await apiFetch('/api/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ item: LinenItem }>(res);
    return data.item;
  },

  async updateItem(
    id: number,
    payload: Partial<{ nameAr: string; nameEn: string; isActive: boolean }>,
  ): Promise<LinenItem> {
    const res = await apiFetch(`/api/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ item: LinenItem }>(res);
    return data.item;
  },

  async deleteItem(id: number): Promise<void> {
    const res = await apiFetch(`/api/items/${id}`, { method: 'DELETE' });
    await parseJson(res);
  },

  async savePrices(
    updates: Array<{ laundryId: number; itemId: number; price: number | null }>,
  ): Promise<LaundryPrice[]> {
    const res = await apiFetch('/api/prices', {
      method: 'PUT',
      body: JSON.stringify({ updates }),
    });
    const data = await parseJson<{ prices: LaundryPrice[] }>(res);
    return data.prices;
  },

  async getMonthlyReport(
    month: string,
    laundryId?: string,
    hotelId?: string,
  ): Promise<MonthlyReportResponse> {
    const params = new URLSearchParams({ month });
    if (laundryId && laundryId !== 'all') params.set('laundryId', laundryId);
    if (hotelId && hotelId !== 'all') params.set('hotelId', hotelId);
    const res = await apiFetch(`/api/reports/monthly?${params.toString()}`);
    return parseJson<MonthlyReportResponse>(res);
  },

  async updateHotelSettings(payload: {
    hotelName: string;
    city: string;
    phone: string;
    notes: string;
  }): Promise<HotelSettings> {
    const res = await apiFetch('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ hotelSettings: HotelSettings }>(res);
    return data.hotelSettings;
  },

  async getUsers(): Promise<AppUser[]> {
    const res = await apiFetch('/api/users');
    const data = await parseJson<{ users: AppUser[] }>(res);
    return data.users;
  },

  async approveUser(
    id: number,
    payload: { role: UserRole; allowedHotelIds: number[] },
  ): Promise<AppUser> {
    const res = await apiFetch(`/api/users/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ user: AppUser }>(res);
    return data.user;
  },

  async rejectUser(id: number): Promise<AppUser> {
    const res = await apiFetch(`/api/users/${id}/reject`, {
      method: 'POST',
    });
    const data = await parseJson<{ user: AppUser }>(res);
    return data.user;
  },

  async updateUser(
    id: number,
    payload: Partial<{
      name: string;
      role: UserRole;
      status: UserStatus;
      isActive: boolean;
      allowedHotelIds: number[];
    }>,
  ): Promise<AppUser> {
    const res = await apiFetch(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ user: AppUser }>(res);
    return data.user;
  },

  async deleteUser(id: number): Promise<void> {
    const res = await apiFetch(`/api/users/${id}`, { method: 'DELETE' });
    await parseJson(res);
  },

  // ============================================================================
  // RESTAURANT MODULE API
  // ============================================================================

  async getRestaurantBootstrap(): Promise<RestaurantBootstrapPayload> {
    const res = await apiFetch('/api/restaurant/bootstrap');
    return parseJson<RestaurantBootstrapPayload>(res);
  },

  async uploadRestaurantImage(dataUrl: string): Promise<{ id: number; imageUrl: string }> {
    const res = await apiFetch('/api/restaurant/images', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    });
    return parseJson<{ id: number; imageUrl: string }>(res);
  },

  async createRestaurantProduct(payload: {
    nameAr: string;
    nameEn?: string;
    unit: string;
    stockQty?: number;
    minStockAlert?: number;
    lastUnitCost?: number;
  }): Promise<RestaurantProduct> {
    const res = await apiFetch('/api/restaurant/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ product: RestaurantProduct }>(res);
    return data.product;
  },

  async updateRestaurantProduct(
    id: number,
    payload: Partial<{
      nameAr: string;
      nameEn: string;
      unit: string;
      stockQty: number;
      minStockAlert: number;
      lastUnitCost: number;
      reason: string;
    }>,
  ): Promise<RestaurantProduct> {
    const res = await apiFetch(`/api/restaurant/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await parseJson<{ product: RestaurantProduct }>(res);
    return data.product;
  },

  async deleteRestaurantProduct(id: number): Promise<{
    deletedId: number;
    products: RestaurantProduct[];
    menuItems: RestaurantMenuItem[];
  }> {
    const res = await apiFetch(`/api/restaurant/products/${id}`, {
      method: 'DELETE',
    });
    return parseJson<{
      deletedId: number;
      products: RestaurantProduct[];
      menuItems: RestaurantMenuItem[];
    }>(res);
  },

  async createRestaurantMenuItem(payload: {
    nameAr: string;
    nameEn?: string;
    descriptionAr?: string;
    descriptionEn?: string;
    category: RestaurantCategory;
    price: number;
    imageUrl?: string | null;
    isAvailable?: boolean;
    ingredients: Array<{ productId: number; quantityRequired: number }>;
  }): Promise<{ menuItem: RestaurantMenuItem; menuItems: RestaurantMenuItem[] }> {
    const res = await apiFetch('/api/restaurant/menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson<{ menuItem: RestaurantMenuItem; menuItems: RestaurantMenuItem[] }>(res);
  },

  async updateRestaurantMenuItem(
    id: number,
    payload: Partial<{
      nameAr: string;
      nameEn: string;
      descriptionAr: string;
      descriptionEn: string;
      category: RestaurantCategory;
      price: number;
      imageUrl: string | null;
      isAvailable: boolean;
      ingredients: Array<{ productId: number; quantityRequired: number }>;
    }>,
  ): Promise<{ menuItem: RestaurantMenuItem; menuItems: RestaurantMenuItem[] }> {
    const res = await apiFetch(`/api/restaurant/menu/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return parseJson<{ menuItem: RestaurantMenuItem; menuItems: RestaurantMenuItem[] }>(res);
  },

  async deleteRestaurantMenuItem(id: number): Promise<void> {
    const res = await apiFetch(`/api/restaurant/menu/${id}`, { method: 'DELETE' });
    await parseJson(res);
  },

  async scanRestaurantPurchaseInvoice(
    dataUrl: string,
  ): Promise<ScannedPurchaseInvoiceResult> {
    const res = await apiFetch('/api/restaurant/purchases/scan', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    });
    return parseJson<ScannedPurchaseInvoiceResult>(res);
  },

  async createRestaurantPurchase(payload: {
    invoiceNumber?: string;
    supplierName: string;
    purchaseDate: string;
    taxAmount?: number;
    discountAmount?: number;
    printedTotal?: number | null;
    invoiceImageDataUrl?: string | null;
    invoiceImageUrl?: string | null;
    notes?: string | null;
    scanToken?: string | null;
    idempotencyKey: string;
    items: Array<{
      productId?: number | null;
      newProductNameAr?: string;
      nameAr?: string;
      unit?: string;
      quantity: number;
      unitCost: number;
    }>;
  }): Promise<{
    invoice: RestaurantPurchaseInvoice;
    products: RestaurantProduct[];
    menuItems: RestaurantMenuItem[];
    purchases: RestaurantPurchaseInvoice[];
    salesLedger: RestaurantSaleRecord[];
    financialSummary: RestaurantFinancialSummary;
  }> {
    const res = await apiFetch('/api/restaurant/purchases', {
      method: 'POST',
      headers: { 'Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async updateRestaurantPurchase(
    id: number,
    payload: {
      invoiceNumber: string;
      supplierName: string;
      purchaseDate: string;
      taxAmount?: number;
      discountAmount?: number;
      printedTotal?: number | null;
      notes?: string | null;
      items: Array<{
        productId?: number | null;
        newProductNameAr?: string;
        nameAr?: string;
        unit?: string;
        quantity: number;
        unitCost: number;
      }>;
    },
  ): Promise<{
    invoice: RestaurantPurchaseInvoice;
    products: RestaurantProduct[];
    menuItems: RestaurantMenuItem[];
    purchases: RestaurantPurchaseInvoice[];
    salesLedger: RestaurantSaleRecord[];
    financialSummary: RestaurantFinancialSummary;
  }> {
    const res = await apiFetch(`/api/restaurant/purchases/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async deleteRestaurantPurchase(id: number): Promise<{
    products: RestaurantProduct[];
    menuItems: RestaurantMenuItem[];
    purchases: RestaurantPurchaseInvoice[];
    salesLedger: RestaurantSaleRecord[];
    financialSummary: RestaurantFinancialSummary;
  }> {
    const res = await apiFetch(`/api/restaurant/purchases/${id}`, {
      method: 'DELETE',
    });
    return parseJson(res);
  },

  async serveRestaurantDish(payload: {
    menuItemId: number;
    quantity: number;
    roomNumber?: string;
    guestName?: string;
    notes?: string;
    preparedImageUrl?: string | null;
    idempotencyKey: string;
  }): Promise<{
    order: RestaurantServedOrder;
    products: RestaurantProduct[];
    menuItems: RestaurantMenuItem[];
    servedOrders: RestaurantServedOrder[];
    guestOrders: RestaurantGuestOrder[];
    salesLedger: RestaurantSaleRecord[];
    financialSummary: RestaurantFinancialSummary;
  }> {
    const res = await apiFetch('/api/restaurant/served', {
      method: 'POST',
      headers: { 'Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async createRestaurantGuestOrder(payload: {
    items: Array<{ menuItemId: number; quantity: number }>;
    roomNumber?: string;
    guestName?: string;
    notes?: string;
    idempotencyKey: string;
  }): Promise<{
    orders: RestaurantGuestOrder[];
    guestOrders: RestaurantGuestOrder[];
  }> {
    const res = await apiFetch('/api/restaurant/guest-orders', {
      method: 'POST',
      headers: { 'Idempotency-Key': payload.idempotencyKey },
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async serveRestaurantGuestOrder(
    guestOrderId: number,
    preparedImageUrl?: string | null,
  ): Promise<{
    order: RestaurantServedOrder;
    products: RestaurantProduct[];
    menuItems: RestaurantMenuItem[];
    servedOrders: RestaurantServedOrder[];
    guestOrders: RestaurantGuestOrder[];
    salesLedger: RestaurantSaleRecord[];
    financialSummary: RestaurantFinancialSummary;
  }> {
    const res = await apiFetch(`/api/restaurant/guest-orders/${guestOrderId}/serve`, {
      method: 'POST',
      body: JSON.stringify({ preparedImageUrl: preparedImageUrl ?? null }),
    });
    return parseJson(res);
  },

  async cancelRestaurantGuestOrder(
    guestOrderId: number,
  ): Promise<{
    guestOrders: RestaurantGuestOrder[];
  }> {
    const res = await apiFetch(`/api/restaurant/guest-orders/${guestOrderId}/cancel`, {
      method: 'POST',
    });
    return parseJson(res);
  },
};

