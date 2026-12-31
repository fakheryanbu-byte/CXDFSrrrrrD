export type UserRole = 'admin' | 'worker';

export type UserStatus = 'pending' | 'approved' | 'rejected' | 'disabled';

export type BatchStatus =
  | 'in_laundry'
  | 'partially_received'
  | 'fully_received'
  | 'completed_with_issues'
  | 'cancelled';

export interface HotelSettings {
  id: number;
  hotelName: string;
  city: string;
  phone: string | null;
  notes: string | null;
  updatedAt: string;
}

export interface AppUser {
  id: number;
  uid: string | null;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  isActive: boolean;
  photoUrl?: string | null;
  allowedHotelIds: number[];
  isOwnerAdmin?: boolean;
  isLegacy?: boolean;
  requestedAt?: string;
  approvedAt?: string | null;
  createdAt?: string;
}

export interface Laundry {
  id: number;
  name: string;
  address: string;
  phone: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface Hotel {
  id: number;
  name: string;
  phone: string | null;
  roomNumbers: string[];
  laundryId: number | null;
  laundryName: string | null;
  laundryAddress: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface LinenItem {
  id: number;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface LaundryPrice {
  id: number;
  laundryId: number;
  itemId: number;
  price: number | null; // null means غير مسعّر (unpriced)
  updatedAt: string;
}

export interface BatchItemRecord {
  id: number;
  batchId: number;
  itemId: number;
  itemNameAr: string;
  itemNameEn: string;
  unitPrice: number;
  deliveredQty: number;
  receivedQty: number;
  damagedQty: number;
  inLaundryQty: number;
  missingQty: number;
  lineTotal: number;
}

export interface BatchRecord {
  id: number;
  batchNumber: number;
  hotelId: number | null;
  hotelName: string;
  laundryId: number;
  laundryName: string;
  laundryAddress: string;
  laundryPhone: string | null;
  deliveryDate: string;
  expectedReturnDate: string;
  actualReturnDate: string | null;
  roomsCount: number | null;
  workerName: string;
  notes: string | null;
  receiveNotes: string | null;
  status: BatchStatus;
  totalPieces: number;
  totalReceived: number;
  totalDamaged: number;
  totalInLaundry: number;
  totalMissing: number;
  totalAmount: number;
  damagedValue: number;
  missingValue: number;
  createdByUserId: number | null;
  receivedByUserId: number | null;
  receivedByName: string | null;
  receivedAt: string | null;
  isReceivingClosed: boolean;
  closedWithMissing: boolean;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  overdueDays: number;
  createdAt: string;
  updatedAt: string;
  items: BatchItemRecord[];
}

export interface AuditLogEntry {
  id: number;
  entityType: string;
  entityId: number;
  action: string;
  actorUserId: number | null;
  actorName: string;
  actorEmail: string;
  reason: string | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  createdAt: string;
}

export interface BootstrapPayload {
  user: AppUser;
  hotelSettings: HotelSettings;
  hotels: Hotel[];
  laundries: Laundry[];
  items: LinenItem[];
  prices: LaundryPrice[];
  staffNames: string[];
  nextBatchNumber: number;
  pendingUsersCount: number;
  isAdminSessionUnlocked: boolean;
}

export interface MonthlyLaundryReport {
  laundryId: number;
  laundryName: string;
  laundryAddress: string;
  laundryPhone: string | null;
  batchesCount: number;
  inLaundryCount: number;
  partiallyReceivedCount: number;
  fullyReceivedCount: number;
  completedWithIssuesCount: number;
  totalDelivered: number;
  totalReceived: number;
  totalDamaged: number;
  totalInLaundry: number;
  totalMissing: number;
  totalAmount: number;
  totalDamagedValue: number;
  totalMissingValue: number;
  itemBreakdown: Array<{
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
  }>;
  batches: BatchRecord[];
}

export interface MonthlyReportResponse {
  month: string;
  hotelName: string;
  generatedAt: string;
  totals: {
    batchesCount: number;
    totalDelivered: number;
    totalReceived: number;
    totalDamaged: number;
    totalInLaundry: number;
    totalMissing: number;
    totalAmount: number;
    totalDamagedValue: number;
    totalMissingValue: number;
  };
  laundries: MonthlyLaundryReport[];
}

// ============================================================================
// RESTAURANT MODULE TYPES
// ============================================================================

export type RestaurantCategory =
  | 'breakfast'
  | 'breakfast_meals'
  | 'drinks'
  | 'appetizers'
  | 'main'
  | 'desserts';

export interface RestaurantProduct {
  id: number;
  nameAr: string;
  nameEn: string;
  unit: string;
  stockQty: number;
  minStockAlert: number;
  lastUnitCost: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantDishIngredient {
  id: number;
  productId: number;
  productNameAr: string;
  productNameEn: string;
  unit: string;
  quantityRequired: number;
  currentStockQty: number;
}

export interface RestaurantMenuItem {
  id: number;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  category: RestaurantCategory;
  price: number;
  imageUrl: string | null;
  isAvailable: boolean;
  sortOrder: number;
  ingredients: RestaurantDishIngredient[];
  maxServingsAvailable: number | null; // null = no ingredients linked yet
  canServe: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantPurchaseItemRecord {
  id: number;
  invoiceId: number;
  productId: number;
  productNameAr: string;
  unit: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface RestaurantPurchaseInvoice {
  id: number;
  invoiceNumber: string;
  supplierName: string;
  purchaseDate: string;
  taxAmount: number;
  discountAmount: number;
  printedTotal: number | null;
  totalAmount: number;
  invoiceImageUrl: string | null;
  notes: string | null;
  createdByUserId: number | null;
  createdByName: string;
  createdAt: string;
  items: RestaurantPurchaseItemRecord[];
}

export interface ScannedPurchaseInvoiceItem {
  matchedProductId: number | null;
  nameAr: string;
  unit: string;
  quantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface ScannedPurchaseInvoiceResult {
  supplierName: string;
  invoiceNumber: string;
  purchaseDate: string;
  purchaseDayAr: string;
  purchaseDayEn: string;
  notes: string | null;
  items: ScannedPurchaseInvoiceItem[];
  itemsSubtotal: number;
  taxAmount: number;
  discountAmount: number;
  printedTotal: number | null;
  expectedTotal: number;
  hasTotalMismatch: boolean;
  totalDifference: number;
  isDuplicate: boolean;
  duplicateInvoiceId: number | null;
  scanToken: string;
}

export interface RestaurantDeductedIngredient {
  productId: number;
  productNameAr: string;
  unit: string;
  deductedQty: number;
}

export interface RestaurantServedOrder {
  id: number;
  orderNumber: number;
  menuItemId: number | null;
  dishNameAr: string;
  dishNameEn: string;
  dishImageUrl: string | null;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  servedDate: string;
  servedDayAr: string;
  servedDayEn: string;
  roomNumber: string | null;
  guestName: string | null;
  notes: string | null;
  deductedItems: RestaurantDeductedIngredient[];
  servedByUserId: number | null;
  servedByName: string;
  createdAt: string;
}

export type RestaurantGuestOrderStatus = 'pending' | 'served' | 'cancelled';

export interface RestaurantGuestOrder {
  id: number;
  requestNumber: number;
  menuItemId: number | null;
  dishNameAr: string;
  dishNameEn: string;
  dishImageUrl: string | null;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  roomNumber: string | null;
  guestName: string | null;
  notes: string | null;
  status: RestaurantGuestOrderStatus;
  servedOrderId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantSaleRecord {
  id: number;
  orderNumber: number;
  servedOrderId: number | null;
  menuItemId: number | null;
  dishNameAr: string;
  dishNameEn: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  saleDate: string;
  saleDayAr: string;
  saleDayEn: string;
  servedByName: string;
  createdAt: string;
}

export interface RestaurantFinancialSummary {
  totalSales: number;
  totalPurchases: number;
  netProfit: number;
  salesCount: number;
  purchasesCount: number;
  retentionDays: number;
}

export interface RestaurantBootstrapPayload {
  products: RestaurantProduct[];
  menuItems: RestaurantMenuItem[];
  purchases: RestaurantPurchaseInvoice[];
  servedOrders: RestaurantServedOrder[];
  guestOrders: RestaurantGuestOrder[];
  salesLedger: RestaurantSaleRecord[];
  financialSummary: RestaurantFinancialSummary;
}

