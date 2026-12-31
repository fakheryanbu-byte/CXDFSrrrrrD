import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const hotelSettings = pgTable('hotel_settings', {
  id: serial('id').primaryKey(),
  hotelName: text('hotel_name').notNull().default('فندق فخر ينبع'),
  city: text('city').notNull().default('ينبع'),
  phone: text('phone'),
  notes: text('notes'),
  managerPasscodeHash: text('manager_passcode_hash'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull().default('worker'), // 'admin' | 'worker'
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'disabled'
  isActive: boolean('is_active').notNull().default(true),
  photoUrl: text('photo_url'),
  requestedAt: timestamp('requested_at').defaultNow().notNull(),
  approvedAt: timestamp('approved_at'),
  approvedByUserId: integer('approved_by_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const laundries = pgTable('laundries', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  address: text('address').notNull().default(''),
  phone: text('phone'),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hotels = pgTable('hotels', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  phone: text('phone'),
  roomNumbers: text('room_numbers').notNull().default('[]'),
  laundryId: integer('laundry_id').references(() => laundries.id, { onDelete: 'set null' }),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userHotels = pgTable(
  'user_hotels',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hotelId: integer('hotel_id')
      .notNull()
      .references(() => hotels.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_hotels_user_hotel_idx').on(table.userId, table.hotelId)],
);

export const items = pgTable('items', {
  id: serial('id').primaryKey(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const laundryPrices = pgTable(
  'laundry_prices',
  {
    id: serial('id').primaryKey(),
    laundryId: integer('laundry_id')
      .notNull()
      .references(() => laundries.id, { onDelete: 'cascade' }),
    itemId: integer('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    price: numeric('price', { precision: 10, scale: 2 }), // NULL means unpriced (غير مسعّر)
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('laundry_prices_laundry_item_idx').on(table.laundryId, table.itemId),
  ],
);

export const batches = pgTable('batches', {
  id: serial('id').primaryKey(),
  batchNumber: integer('batch_number').notNull().unique(),
  hotelId: integer('hotel_id').references(() => hotels.id, { onDelete: 'set null' }),
  hotelName: text('hotel_name').notNull().default('فندق فخر ينبع'),
  laundryId: integer('laundry_id')
    .notNull()
    .references(() => laundries.id, { onDelete: 'restrict' }),
  deliveryDate: text('delivery_date').notNull(), // YYYY-MM-DD
  expectedReturnDate: text('expected_return_date').notNull(), // YYYY-MM-DD
  actualReturnDate: text('actual_return_date'),
  roomsCount: integer('rooms_count'),
  workerName: text('worker_name').notNull(),
  notes: text('notes'),
  receiveNotes: text('receive_notes'),
  // 'in_laundry' | 'partially_received' | 'fully_received' | 'completed_with_issues' | 'cancelled'
  status: text('status').notNull().default('in_laundry'),
  totalPieces: integer('total_pieces').notNull().default(0),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  receivedByUserId: integer('received_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  receivedByName: text('received_by_name'),
  receivedAt: timestamp('received_at'),
  isReceivingClosed: boolean('is_receiving_closed').notNull().default(false),
  closedWithMissing: boolean('closed_with_missing').notNull().default(false),
  cancelledAt: timestamp('cancelled_at'),
  cancelledByUserId: integer('cancelled_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  cancelledByName: text('cancelled_by_name'),
  cancelReason: text('cancel_reason'),
  idempotencyKey: text('idempotency_key'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('batches_idempotency_key_idx').on(table.idempotencyKey),
]);

export const batchItems = pgTable('batch_items', {
  id: serial('id').primaryKey(),
  batchId: integer('batch_id')
    .notNull()
    .references(() => batches.id, { onDelete: 'cascade' }),
  itemId: integer('item_id')
    .notNull()
    .references(() => items.id, { onDelete: 'restrict' }),
  itemNameAr: text('item_name_ar').notNull(),
  itemNameEn: text('item_name_en').notNull(),
  unitPrice: numeric('unit_price', { precision: 10, scale: 2 }).notNull(),
  deliveredQty: integer('delivered_qty').notNull(),
  receivedQty: integer('received_qty').notNull().default(0),
  damagedQty: integer('damaged_qty').notNull().default(0),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
});

export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  entityType: text('entity_type').notNull(), // 'batch' | 'user' | 'settings'
  entityId: integer('entity_id').notNull(),
  action: text('action').notNull(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorName: text('actor_name').notNull(),
  actorEmail: text('actor_email').notNull(),
  reason: text('reason'),
  beforeData: text('before_data'),
  afterData: text('after_data'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const laundriesRelations = relations(laundries, ({ many }) => ({
  prices: many(laundryPrices),
  batches: many(batches),
  hotels: many(hotels),
}));

export const hotelsRelations = relations(hotels, ({ one, many }) => ({
  laundry: one(laundries, {
    fields: [hotels.laundryId],
    references: [laundries.id],
  }),
  batches: many(batches),
  userHotels: many(userHotels),
}));

export const usersRelations = relations(users, ({ many }) => ({
  userHotels: many(userHotels),
}));

export const userHotelsRelations = relations(userHotels, ({ one }) => ({
  user: one(users, {
    fields: [userHotels.userId],
    references: [users.id],
  }),
  hotel: one(hotels, {
    fields: [userHotels.hotelId],
    references: [hotels.id],
  }),
}));

export const itemsRelations = relations(items, ({ many }) => ({
  prices: many(laundryPrices),
  batchItems: many(batchItems),
}));

export const laundryPricesRelations = relations(laundryPrices, ({ one }) => ({
  laundry: one(laundries, {
    fields: [laundryPrices.laundryId],
    references: [laundries.id],
  }),
  item: one(items, {
    fields: [laundryPrices.itemId],
    references: [items.id],
  }),
}));

export const batchesRelations = relations(batches, ({ one, many }) => ({
  hotel: one(hotels, {
    fields: [batches.hotelId],
    references: [hotels.id],
  }),
  laundry: one(laundries, {
    fields: [batches.laundryId],
    references: [laundries.id],
  }),
  createdBy: one(users, {
    fields: [batches.createdByUserId],
    references: [users.id],
  }),
  items: many(batchItems),
}));

export const batchItemsRelations = relations(batchItems, ({ one }) => ({
  batch: one(batches, {
    fields: [batchItems.batchId],
    references: [batches.id],
  }),
  item: one(items, {
    fields: [batchItems.itemId],
    references: [items.id],
  }),
}));

// ============================================================================
// RESTAURANT MODULE TABLES (Additive — does not modify any linen tables)
// ============================================================================

export const restaurantImages = pgTable('restaurant_images', {
  id: serial('id').primaryKey(),
  mimeType: text('mime_type').notNull(), // 'image/jpeg' | 'image/png' | 'image/webp'
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const restaurantProducts = pgTable('restaurant_products', {
  id: serial('id').primaryKey(),
  nameAr: text('name_ar').notNull().unique(),
  nameEn: text('name_en').notNull().default(''),
  unit: text('unit').notNull().default('حبة'),
  stockQty: numeric('stock_qty', { precision: 12, scale: 3 }).notNull().default('0.000'),
  minStockAlert: numeric('min_stock_alert', { precision: 12, scale: 3 }).notNull().default('5.000'),
  lastUnitCost: numeric('last_unit_cost', { precision: 10, scale: 2 }).notNull().default('0.00'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const restaurantMenuItems = pgTable('restaurant_menu_items', {
  id: serial('id').primaryKey(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull().default(''),
  descriptionAr: text('description_ar').notNull().default(''),
  descriptionEn: text('description_en').notNull().default(''),
  category: text('category').notNull().default('main'), // 'breakfast' | 'appetizers' | 'main' | 'drinks' | 'desserts'
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
  imageUrl: text('image_url'),
  isAvailable: boolean('is_available').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const restaurantDishIngredients = pgTable(
  'restaurant_dish_ingredients',
  {
    id: serial('id').primaryKey(),
    menuItemId: integer('menu_item_id')
      .notNull()
      .references(() => restaurantMenuItems.id, { onDelete: 'cascade' }),
    productId: integer('product_id')
      .notNull()
      .references(() => restaurantProducts.id, { onDelete: 'restrict' }),
    quantityRequired: numeric('quantity_required', { precision: 12, scale: 3 }).notNull(),
  },
  (table) => [
    uniqueIndex('restaurant_dish_ing_menu_prod_idx').on(table.menuItemId, table.productId),
  ],
);

export const restaurantPurchaseInvoices = pgTable(
  'restaurant_purchase_invoices',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull(),
    supplierName: text('supplier_name').notNull(),
    purchaseDate: text('purchase_date').notNull(), // YYYY-MM-DD
    taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    printedTotal: numeric('printed_total', { precision: 12, scale: 2 }),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    invoiceImageUrl: text('invoice_image_url'),
    notes: text('notes'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdByName: text('created_by_name').notNull(),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('rest_purchase_idempotency_idx').on(table.idempotencyKey)],
);

export const restaurantPurchaseItems = pgTable('restaurant_purchase_items', {
  id: serial('id').primaryKey(),
  invoiceId: integer('invoice_id')
    .notNull()
    .references(() => restaurantPurchaseInvoices.id, { onDelete: 'cascade' }),
  productId: integer('product_id')
    .notNull()
    .references(() => restaurantProducts.id, { onDelete: 'restrict' }),
  productNameAr: text('product_name_ar').notNull(),
  unit: text('unit').notNull(),
  quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 10, scale: 2 }).notNull(),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
});

export const restaurantServedOrders = pgTable(
  'restaurant_served_orders',
  {
    id: serial('id').primaryKey(),
    orderNumber: integer('order_number').notNull(),
    menuItemId: integer('menu_item_id').references(() => restaurantMenuItems.id, {
      onDelete: 'set null',
    }),
    dishNameAr: text('dish_name_ar').notNull(),
    dishNameEn: text('dish_name_en').notNull().default(''),
    dishImageUrl: text('dish_image_url'),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }).notNull(),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    servedDate: text('served_date').notNull(), // YYYY-MM-DD
    servedDayAr: text('served_day_ar').notNull(),
    servedDayEn: text('served_day_en').notNull(),
    roomNumber: text('room_number'),
    guestName: text('guest_name'),
    notes: text('notes'),
    deductedSummary: text('deducted_summary'), // JSON array of deducted products
    servedByUserId: integer('served_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    servedByName: text('served_by_name').notNull(),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('rest_served_idempotency_idx').on(table.idempotencyKey)],
);

export const restaurantGuestOrders = pgTable(
  'restaurant_guest_orders',
  {
    id: serial('id').primaryKey(),
    requestNumber: integer('request_number').notNull(),
    menuItemId: integer('menu_item_id').references(() => restaurantMenuItems.id, {
      onDelete: 'set null',
    }),
    dishNameAr: text('dish_name_ar').notNull(),
    dishNameEn: text('dish_name_en').notNull().default(''),
    dishImageUrl: text('dish_image_url'),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }).notNull(),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    roomNumber: text('room_number'),
    guestName: text('guest_name'),
    notes: text('notes'),
    status: text('status').notNull().default('pending'), // 'pending' | 'served' | 'cancelled'
    servedOrderId: integer('served_order_id').references(() => restaurantServedOrders.id, {
      onDelete: 'set null',
    }),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('rest_guest_orders_status_idx').on(table.status),
    index('rest_guest_orders_idempotency_idx').on(table.idempotencyKey),
  ],
);

export const restaurantSalesLedger = pgTable(
  'restaurant_sales_ledger',
  {
    id: serial('id').primaryKey(),
    orderNumber: integer('order_number').notNull().unique(),
    servedOrderId: integer('served_order_id'),
    menuItemId: integer('menu_item_id').references(() => restaurantMenuItems.id, {
      onDelete: 'set null',
    }),
    dishNameAr: text('dish_name_ar').notNull(),
    dishNameEn: text('dish_name_en').notNull().default(''),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }).notNull(),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
    saleDate: text('sale_date').notNull(), // YYYY-MM-DD
    saleDayAr: text('sale_day_ar').notNull(),
    saleDayEn: text('sale_day_en').notNull(),
    servedByName: text('served_by_name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('rest_sales_ledger_date_idx').on(table.saleDate)],
);

export const restaurantMenuItemsRelations = relations(restaurantMenuItems, ({ many }) => ({
  ingredients: many(restaurantDishIngredients),
}));

export const restaurantDishIngredientsRelations = relations(
  restaurantDishIngredients,
  ({ one }) => ({
    menuItem: one(restaurantMenuItems, {
      fields: [restaurantDishIngredients.menuItemId],
      references: [restaurantMenuItems.id],
    }),
    product: one(restaurantProducts, {
      fields: [restaurantDishIngredients.productId],
      references: [restaurantProducts.id],
    }),
  }),
);

export const restaurantPurchaseInvoicesRelations = relations(
  restaurantPurchaseInvoices,
  ({ many }) => ({
    items: many(restaurantPurchaseItems),
  }),
);

export const restaurantPurchaseItemsRelations = relations(restaurantPurchaseItems, ({ one }) => ({
  invoice: one(restaurantPurchaseInvoices, {
    fields: [restaurantPurchaseItems.invoiceId],
    references: [restaurantPurchaseInvoices.id],
  }),
  product: one(restaurantProducts, {
    fields: [restaurantPurchaseItems.productId],
    references: [restaurantProducts.id],
  }),
}));

