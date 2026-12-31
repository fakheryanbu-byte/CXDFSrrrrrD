import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  Share2,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { toEnglishDigits } from '../lib/format';
import {
  formatMoney,
  formatShortMoney,
  localizeRestaurantCategory,
  t,
  type AppLang,
} from '../lib/i18n';
import {
  buildServedDishWhatsAppText,
  compressImageFileToDataUrl,
  getDayNamesForIsoDate,
  isFreshKitchenPhotoUrl,
  renderServedDishCardBlob,
} from '../lib/restaurantCard';
import {
  DISH_VECTOR_OPTIONS,
  getDefaultVectorForDish,
  localizeVectorLabel,
} from '../lib/dishVectors';
import { CameraCaptureModal } from '../components/CameraCaptureModal';
import type {
  RestaurantCategory,
  RestaurantFinancialSummary,
  RestaurantGuestOrder,
  RestaurantMenuItem,
  RestaurantProduct,
  RestaurantPurchaseInvoice,
  RestaurantSaleRecord,
  RestaurantServedOrder,
} from '../types';

export type RestaurantSubTab = 'menu' | 'serve' | 'purchases' | 'inventory';

const CATEGORIES: RestaurantCategory[] = [
  'breakfast',
  'breakfast_meals',
  'drinks',
  'appetizers',
  'main',
  'desserts',
];
const CORE_CATEGORIES: RestaurantCategory[] = ['breakfast', 'breakfast_meals', 'drinks'];
const PRODUCT_UNITS = ['كغ', 'جرام', 'لتر', 'مل', 'حبة', 'علبة', 'كرتون', 'قطعة', 'ربطة'];

interface Props {
  lang: AppLang;
  hotelName: string;
  isAdminAccount: boolean;
  activeTab?: RestaurantSubTab;
  onChangeTab?: (tab: RestaurantSubTab) => void;
  onPendingOrdersChange?: (count: number) => void;
}

function generateIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatStockNumber(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return toEnglishDigits(
    rounded.toLocaleString('en-US-u-nu-latn', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 3,
    }),
  );
}

function isMobileTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  return (
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  );
}

function normalizeSupplierKeyClient(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeInvoiceNoKeyClient(no: string): string {
  return no.trim().replace(/\s+/g, '').toLowerCase();
}

function round2Client(n: number): number {
  return Math.round(n * 100) / 100;
}

interface EditablePurchaseLine {
  key: string;
  productId: number | null;
  nameAr: string;
  unit: string;
  quantity: string;
  unitCost: string;
}

interface PendingPurchaseReview {
  imageDataUrl: string;
  scanToken: string;
  supplierName: string;
  invoiceNumber: string;
  purchaseDate: string;
  taxAmount: string;
  discountAmount: string;
  printedTotal: number | null;
  notes: string;
  items: EditablePurchaseLine[];
  isDuplicateFromServer: boolean;
}

function DishImageFrame({
  src,
  fallbackVectorUrl,
  alt,
  className = 'w-full h-44',
  compact = false,
}: {
  src: string | null | undefined;
  fallbackVectorUrl?: string;
  alt: string;
  className?: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = src || fallbackVectorUrl || null;

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`${className} bg-[#EBF3FC] flex flex-col items-center justify-center gap-1 text-[#1B4D9E]/60 select-none`}
      >
        <UtensilsCrossed className={compact ? 'w-5 h-5' : 'w-8 h-8'} />
        {!compact && (
          <span className="text-xs font-bold text-[#4A6691] px-2 text-center line-clamp-1">
            {alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover bg-[#F4F8FD]`}
    />
  );
}

export function RestaurantPage({
  lang,
  hotelName,
  isAdminAccount,
  activeTab,
  onChangeTab,
  onPendingOrdersChange,
}: Props) {
  const str = t(lang);

  const [internalSubTab, setInternalSubTab] = useState<RestaurantSubTab>('menu');
  const isTabControlled = activeTab !== undefined;
  const subTab: RestaurantSubTab = activeTab ?? internalSubTab;
  const setSubTab = useCallback(
    (next: RestaurantSubTab) => {
      if (onChangeTab) {
        onChangeTab(next);
      } else {
        setInternalSubTab(next);
      }
    },
    [onChangeTab],
  );

  const [guestMode, setGuestMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [products, setProducts] = useState<RestaurantProduct[]>([]);
  const [menuItems, setMenuItems] = useState<RestaurantMenuItem[]>([]);
  const [purchases, setPurchases] = useState<RestaurantPurchaseInvoice[]>([]);
  const [servedOrders, setServedOrders] = useState<RestaurantServedOrder[]>([]);
  const [guestOrders, setGuestOrders] = useState<RestaurantGuestOrder[]>([]);
  const [salesLedger, setSalesLedger] = useState<RestaurantSaleRecord[]>([]);
  const [financialSummary, setFinancialSummary] = useState<RestaurantFinancialSummary>({
    totalSales: 0,
    totalPurchases: 0,
    netProfit: 0,
    salesCount: 0,
    purchasesCount: 0,
    retentionDays: 7,
  });
  const [purchaseLedgerTab, setPurchaseLedgerTab] = useState<'purchases' | 'sales'>('purchases');

  // Guest Menu Order Cart & Checkout Modal
  const [orderCart, setOrderCart] = useState<Record<number, number>>({});
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [orderRoom, setOrderRoom] = useState('');
  const [orderGuest, setOrderGuest] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [submittingGuestOrder, setSubmittingGuestOrder] = useState(false);
  const [guestOrderIdemKey, setGuestOrderIdemKey] = useState(() =>
    generateIdempotencyKey('guest-order'),
  );
  const [highlightedGuestOrderIds, setHighlightedGuestOrderIds] = useState<number[]>([]);
  const [processingGuestOrderId, setProcessingGuestOrderId] = useState<number | null>(null);

  // Menu filters & Dish Editor Modal
  const [categoryFilter, setCategoryFilter] = useState<'all' | RestaurantCategory>('all');
  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<RestaurantMenuItem | null>(null);
  const [dishNameAr, setDishNameAr] = useState('');
  const [dishNameEn, setDishNameEn] = useState('');
  const [dishDescAr, setDishDescAr] = useState('');
  const [dishDescEn, setDishDescEn] = useState('');
  const [dishCategory, setDishCategory] = useState<RestaurantCategory>('breakfast');
  const [dishPrice, setDishPrice] = useState('');
  const [dishImageUrl, setDishImageUrl] = useState<string | null>(null);
  const [dishIsAvailable, setDishIsAvailable] = useState(true);
  const [dishIngredients, setDishIngredients] = useState<
    Array<{ productId: number; quantityRequired: string }>
  >([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingDish, setSavingDish] = useState(false);
  const [deletingDish, setDeletingDish] = useState<RestaurantMenuItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Direct one-tap Insert / Change Photo or Vector directly on any menu card
  const [photoPickerDish, setPhotoPickerDish] = useState<RestaurantMenuItem | null>(null);
  const [quickPhotoDishId, setQuickPhotoDishId] = useState<number | null>(null);
  const [uploadingCardDishId, setUploadingCardDishId] = useState<number | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Served dishes & live-camera-only execution state (ZERO static menu photos on Serve tab)
  const [sharingOrderId, setSharingOrderId] = useState<number | null>(null);
  const [highlightedOrderId, setHighlightedOrderId] = useState<number | null>(null);
  const [cameraOrderTarget, setCameraOrderTarget] = useState<{
    guestOrder: RestaurantGuestOrder;
    dishLabel: string;
  } | null>(null);
  const [dispatchWaOrder, setDispatchWaOrder] = useState<RestaurantServedOrder | null>(null);

  // Purchase Invoice Capture -> Review Screen -> Confirm & Save (Manager-only Edit/Delete)
  const [purchaseCameraOpen, setPurchaseCameraOpen] = useState(false);
  const [scanningPurchaseInvoice, setScanningPurchaseInvoice] = useState(false);
  const [pendingPurchaseReview, setPendingPurchaseReview] = useState<PendingPurchaseReview | null>(
    null,
  );
  const [reviewEditMode, setReviewEditMode] = useState(false);
  const [confirmingPurchase, setConfirmingPurchase] = useState(false);
  const [lastScannedInvoice, setLastScannedInvoice] = useState<RestaurantPurchaseInvoice | null>(
    null,
  );
  const [previewInvoicePhotoUrl, setPreviewInvoicePhotoUrl] = useState<string | null>(null);
  const purchaseFileInputRef = useRef<HTMLInputElement | null>(null);
  const purchaseRearCameraInputRef = useRef<HTMLInputElement | null>(null);
  const [purchaseIdemKey, setPurchaseIdemKey] = useState(() => generateIdempotencyKey('purchase'));
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<number | null>(null);

  // Manager-only Edit & Delete Purchase Invoice Modals
  const [editingPurchaseInvoice, setEditingPurchaseInvoice] =
    useState<RestaurantPurchaseInvoice | null>(null);
  const [editInvSupplier, setEditInvSupplier] = useState('');
  const [editInvNumber, setEditInvNumber] = useState('');
  const [editInvDate, setEditInvDate] = useState('');
  const [editInvTax, setEditInvTax] = useState('0');
  const [editInvDiscount, setEditInvDiscount] = useState('0');
  const [editInvNotes, setEditInvNotes] = useState('');
  const [editInvLines, setEditInvLines] = useState<EditablePurchaseLine[]>([]);
  const [savingEditInvoice, setSavingEditInvoice] = useState(false);
  const [deletingPurchaseInvoice, setDeletingPurchaseInvoice] =
    useState<RestaurantPurchaseInvoice | null>(null);
  const [deletingPurchaseBusy, setDeletingPurchaseBusy] = useState(false);

  // Product / Inventory Modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<RestaurantProduct | null>(null);
  const [prodNameAr, setProdNameAr] = useState('');
  const [prodNameEn, setProdNameEn] = useState('');
  const [prodUnit, setProdUnit] = useState('كغ');
  const [prodStock, setProdStock] = useState('0');
  const [prodMinAlert, setProdMinAlert] = useState('5');
  const [prodLastCost, setProdLastCost] = useState('0');
  const [savingProduct, setSavingProduct] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState<RestaurantProduct | null>(null);
  const [deletingProductBusy, setDeletingProductBusy] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await api.getRestaurantBootstrap();
      setProducts(data.products);
      setMenuItems(data.menuItems);
      setPurchases(data.purchases);
      setServedOrders(data.servedOrders);
      setGuestOrders(data.guestOrders ?? []);
      setSalesLedger(data.salesLedger ?? []);
      if (data.financialSummary) {
        setFinancialSummary(data.financialSummary);
      }
      setError(null);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : str.loadError);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [str.loadError]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // Keep incoming guest orders synced silently every 20 seconds
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void loadData(true);
      }
    }, 20_000);
    return () => window.clearInterval(id);
  }, [loadData]);

  const pendingGuestOrders = useMemo(
    () => guestOrders.filter((o) => o.status === 'pending'),
    [guestOrders],
  );

  useEffect(() => {
    onPendingOrdersChange?.(pendingGuestOrders.length);
  }, [pendingGuestOrders.length, onPendingOrdersChange]);

  // ── Guest Menu Ordering Cart Handlers ──
  const cartEntries = useMemo(() => {
    const map = new Map(menuItems.map((m) => [m.id, m]));
    const rows: Array<{ dish: RestaurantMenuItem; quantity: number; subtotal: number }> = [];
    for (const [idStr, qty] of Object.entries(orderCart)) {
      if (qty <= 0) continue;
      const dish = map.get(Number(idStr));
      if (!dish || !dish.isAvailable) continue;
      rows.push({ dish, quantity: qty, subtotal: Math.round(dish.price * qty * 100) / 100 });
    }
    return rows;
  }, [orderCart, menuItems]);

  const cartTotalCount = useMemo(
    () => cartEntries.reduce((sum, r) => sum + r.quantity, 0),
    [cartEntries],
  );
  const cartTotalAmount = useMemo(
    () => Math.round(cartEntries.reduce((sum, r) => sum + r.subtotal, 0) * 100) / 100,
    [cartEntries],
  );

  const setCartQty = useCallback((dishId: number, nextQty: number) => {
    setOrderCart((prev) => {
      const next = { ...prev };
      if (nextQty <= 0) {
        delete next[dishId];
      } else {
        next[dishId] = Math.min(50, nextQty);
      }
      return next;
    });
  }, []);

  const handleSubmitGuestOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartEntries.length === 0 || submittingGuestOrder) return;
    setError(null);
    setSubmittingGuestOrder(true);
    try {
      const res = await api.createRestaurantGuestOrder({
        items: cartEntries.map((r) => ({ menuItemId: r.dish.id, quantity: r.quantity })),
        roomNumber: orderRoom.trim() || undefined,
        guestName: orderGuest.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        idempotencyKey: guestOrderIdemKey,
      });
      setGuestOrders(res.guestOrders);
      setHighlightedGuestOrderIds(res.orders.map((o) => o.id));
      setOrderCart({});
      setOrderRoom('');
      setOrderGuest('');
      setOrderNotes('');
      setOrderModalOpen(false);
      setGuestOrderIdemKey(generateIdempotencyKey('guest-order'));
      // Immediately move to Serve & Dispatch tab so the incoming guest order is ready to serve & send
      setGuestMode(false);
      setSubTab('serve');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(str.restOrderSentMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSubmittingGuestOrder(false);
    }
  };

  // Live Camera Capture -> Immediately uploads fresh photo, fulfills order, deducts stock, and opens WhatsApp card modal
  const handleLivePhotoCapturedAndServe = async (jpegDataUrl: string) => {
    const target = cameraOrderTarget;
    setCameraOrderTarget(null);
    if (!target || processingGuestOrderId !== null) return;
    const { guestOrder } = target;
    setError(null);
    setProcessingGuestOrderId(guestOrder.id);
    try {
      const uploaded = await api.uploadRestaurantImage(jpegDataUrl);
      const res = await api.serveRestaurantGuestOrder(guestOrder.id, uploaded.imageUrl);
      setProducts(res.products);
      setMenuItems(res.menuItems);
      setServedOrders(res.servedOrders);
      setGuestOrders(res.guestOrders);
      if (res.salesLedger) setSalesLedger(res.salesLedger);
      if (res.financialSummary) setFinancialSummary(res.financialSummary);
      setHighlightedOrderId(res.order.id);
      setHighlightedGuestOrderIds((prev) => prev.filter((id) => id !== guestOrder.id));
      setDispatchWaOrder(res.order);
      showToast(str.restServedSuccessMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setProcessingGuestOrderId(null);
    }
  };

  const handleCancelGuestOrder = async (guestOrder: RestaurantGuestOrder) => {
    if (!isAdminAccount || processingGuestOrderId !== null) return;
    setError(null);
    setProcessingGuestOrderId(guestOrder.id);
    try {
      const res = await api.cancelRestaurantGuestOrder(guestOrder.id);
      setGuestOrders(res.guestOrders);
      setHighlightedGuestOrderIds((prev) => prev.filter((id) => id !== guestOrder.id));
      showToast(str.restOrderCancelledMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setProcessingGuestOrderId(null);
    }
  };

  // ── Dish Modal Handlers ──
  const openAddDishModal = () => {
    setEditingDish(null);
    setDishNameAr('');
    setDishNameEn('');
    setDishDescAr('');
    setDishDescEn('');
    setDishCategory('breakfast');
    setDishPrice('');
    setDishImageUrl(getDefaultVectorForDish('', '', 'breakfast'));
    setDishIsAvailable(true);
    setDishIngredients(
      products.length > 0 ? [{ productId: products[0].id, quantityRequired: '1' }] : [],
    );
    setDishModalOpen(true);
  };

  const openEditDishModal = (dish: RestaurantMenuItem) => {
    setEditingDish(dish);
    setDishNameAr(dish.nameAr);
    setDishNameEn(dish.nameEn);
    setDishDescAr(dish.descriptionAr);
    setDishDescEn(dish.descriptionEn);
    setDishCategory(dish.category);
    setDishPrice(String(dish.price));
    setDishImageUrl(dish.imageUrl);
    setDishIsAvailable(dish.isAvailable);
    setDishIngredients(
      dish.ingredients.map((ing) => ({
        productId: ing.productId,
        quantityRequired: String(ing.quantityRequired),
      })),
    );
    setDishModalOpen(true);
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file);
      const uploaded = await api.uploadRestaurantImage(compressedDataUrl);
      setDishImageUrl(uploaded.imageUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع صورة الطبق.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const openDishPhotoPicker = (dish: RestaurantMenuItem) => {
    setPhotoPickerDish(dish);
  };

  const triggerQuickCardPhoto = (dishId: number) => {
    setQuickPhotoDishId(dishId);
    if (quickPhotoInputRef.current) {
      quickPhotoInputRef.current.value = '';
      quickPhotoInputRef.current.click();
    }
  };

  const handleSelectQuickVector = async (dishId: number, vectorUrl: string) => {
    setUploadingCardDishId(dishId);
    setError(null);
    try {
      const res = await api.updateRestaurantMenuItem(dishId, {
        imageUrl: vectorUrl,
      });
      setMenuItems(res.menuItems);
      setPhotoPickerDish(null);
      showToast(str.restPhotoUpdatedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث صورة الصنف.');
    } finally {
      setUploadingCardDishId(null);
    }
  };

  const handleQuickCardPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetDishId = quickPhotoDishId;
    if (!file || !targetDishId) return;
    setUploadingCardDishId(targetDishId);
    setError(null);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file);
      const uploaded = await api.uploadRestaurantImage(compressedDataUrl);
      const res = await api.updateRestaurantMenuItem(targetDishId, {
        imageUrl: uploaded.imageUrl,
      });
      setMenuItems(res.menuItems);
      setPhotoPickerDish(null);
      showToast(str.restPhotoUpdatedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع صورة الصنف.');
    } finally {
      setUploadingCardDishId(null);
      setQuickPhotoDishId(null);
      if (quickPhotoInputRef.current) quickPhotoInputRef.current.value = '';
    }
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const priceNum = Number(dishPrice);
    if (!dishNameAr.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
      setError('يرجى إدخال اسم الطبق وسعر صالح أكبر من صفر.');
      return;
    }

    const cleanIngredients = dishIngredients
      .filter((row) => row.productId > 0 && Number(row.quantityRequired) > 0)
      .map((row) => ({
        productId: row.productId,
        quantityRequired: Number(row.quantityRequired),
      }));

    setSavingDish(true);
    try {
      const finalImageUrl =
        dishImageUrl || getDefaultVectorForDish(dishNameAr, dishNameEn, dishCategory);
      const payload = {
        nameAr: dishNameAr.trim(),
        nameEn: dishNameEn.trim(),
        descriptionAr: dishDescAr.trim(),
        descriptionEn: dishDescEn.trim(),
        category: dishCategory,
        price: priceNum,
        imageUrl: finalImageUrl,
        isAvailable: dishIsAvailable,
        ingredients: cleanIngredients,
      };
      const res = editingDish
        ? await api.updateRestaurantMenuItem(editingDish.id, payload)
        : await api.createRestaurantMenuItem(payload);
      setMenuItems(res.menuItems);
      setDishModalOpen(false);
      showToast(editingDish ? str.saveChanges : str.restSaveDishBtn);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingDish(false);
    }
  };

  const handleConfirmDeleteDish = async () => {
    if (!deletingDish) return;
    setSavingDish(true);
    try {
      await api.deleteRestaurantMenuItem(deletingDish.id);
      setMenuItems((prev) => prev.filter((m) => m.id !== deletingDish.id));
      setDeletingDish(null);
      showToast(str.restDeleteDishTitle);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingDish(false);
    }
  };

  // ── Served Dish Card & WhatsApp Dispatch Handlers ──
  const handleShareDishCard = async (order: RestaurantServedOrder) => {
    setSharingOrderId(order.id);
    try {
      const blob = await renderServedDishCardBlob(order, hotelName);
      const fileName = `dish-${order.orderNumber}-${order.servedDate}.png`;
      const text = buildServedDishWhatsAppText(order, hotelName);

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof File !== 'undefined'
      ) {
        const file = new File([blob], fileName, { type: 'image/png' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${hotelName} — ${order.dishNameAr}`,
            text,
            files: [file],
          });
          return;
        }
      }

      // Fallback: trigger PNG card download directly
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(str.restDownloadCardBtn);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setError('تعذر تجهيز بطاقة الصورة للمشاركة.');
      }
    } finally {
      setSharingOrderId(null);
    }
  };

  const handleDownloadDishCard = async (order: RestaurantServedOrder) => {
    setSharingOrderId(order.id);
    try {
      const blob = await renderServedDishCardBlob(order, hotelName);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dish-${order.orderNumber}-${order.servedDate}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('تعذر تحميل صورة البطاقة.');
    } finally {
      setSharingOrderId(null);
    }
  };

  // ── Purchase Invoice Capture (Rear Camera Directly on Mobile) -> Review -> Confirm & Save ──
  const handleOpenPurchaseRearCamera = useCallback(() => {
    setError(null);
    if (isMobileTouchDevice()) {
      purchaseRearCameraInputRef.current?.click();
    } else {
      setPurchaseCameraOpen(true);
    }
  }, []);

  const handleScanPurchaseInvoiceDataUrl = useCallback(async (dataUrl: string) => {
    setScanningPurchaseInvoice(true);
    setError(null);
    try {
      const res = await api.scanRestaurantPurchaseInvoice(dataUrl);
      setPendingPurchaseReview({
        imageDataUrl: dataUrl,
        scanToken: res.scanToken,
        supplierName: res.supplierName,
        invoiceNumber: res.invoiceNumber,
        purchaseDate: res.purchaseDate,
        taxAmount: String(res.taxAmount),
        discountAmount: String(res.discountAmount),
        printedTotal: res.printedTotal,
        notes: res.notes ?? '',
        items: res.items.map((it, idx) => ({
          key: `scan-${Date.now()}-${idx}`,
          productId: it.matchedProductId,
          nameAr: it.nameAr,
          unit: it.unit,
          quantity: String(it.quantity),
          unitCost: String(it.unitCost),
        })),
        isDuplicateFromServer: res.isDuplicate,
      });
      setReviewEditMode(false);
      setLastScannedInvoice(null);
      setPurchaseIdemKey(generateIdempotencyKey('purchase'));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'تعذر قراءة بيانات الفاتورة من الصورة.',
      );
    } finally {
      setScanningPurchaseInvoice(false);
    }
  }, []);

  const handlePurchaseInvoiceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setScanningPurchaseInvoice(true);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file, {
        maxDim: 1200,
        targetBytes: 240_000,
      });
      await handleScanPurchaseInvoiceDataUrl(compressedDataUrl);
    } catch (err) {
      setScanningPurchaseInvoice(false);
      setError(err instanceof Error ? err.message : 'تعذر قراءة ملف صورة الفاتورة.');
    } finally {
      if (purchaseFileInputRef.current) purchaseFileInputRef.current.value = '';
      if (purchaseRearCameraInputRef.current) purchaseRearCameraInputRef.current.value = '';
    }
  };

  const reviewSummary = useMemo(() => {
    if (!pendingPurchaseReview) return null;
    const itemsSubtotal = round2Client(
      pendingPurchaseReview.items.reduce((sum, it) => {
        const q = Math.max(0, Number(toEnglishDigits(it.quantity)) || 0);
        const c = Math.max(0, Number(toEnglishDigits(it.unitCost)) || 0);
        return sum + round2Client(q * c);
      }, 0),
    );
    const taxNum = round2Client(
      Math.max(0, Number(toEnglishDigits(pendingPurchaseReview.taxAmount)) || 0),
    );
    const discountNum = round2Client(
      Math.max(0, Number(toEnglishDigits(pendingPurchaseReview.discountAmount)) || 0),
    );
    const calculatedTotal = round2Client(Math.max(0, itemsSubtotal + taxNum - discountNum));
    const printedTotal = pendingPurchaseReview.printedTotal;
    const hasTotalMismatch =
      printedTotal !== null && Math.abs(printedTotal - calculatedTotal) > 0.05;
    const totalDifference = printedTotal !== null ? round2Client(printedTotal - calculatedTotal) : 0;

    const normSup = normalizeSupplierKeyClient(pendingPurchaseReview.supplierName);
    const normNo = normalizeInvoiceNoKeyClient(pendingPurchaseReview.invoiceNumber);
    const isDuplicateLocal =
      Boolean(normSup && normNo) &&
      purchases.some(
        (p) =>
          normalizeSupplierKeyClient(p.supplierName) === normSup &&
          normalizeInvoiceNoKeyClient(p.invoiceNumber) === normNo,
      );
    const isDuplicate = isDuplicateLocal || (pendingPurchaseReview.isDuplicateFromServer && !reviewEditMode);

    return {
      itemsSubtotal,
      taxNum,
      discountNum,
      calculatedTotal,
      printedTotal,
      hasTotalMismatch,
      totalDifference,
      isDuplicate,
    };
  }, [pendingPurchaseReview, purchases, reviewEditMode]);

  const handleConfirmSavePurchaseReview = async () => {
    if (!pendingPurchaseReview || !reviewSummary) return;
    if (reviewSummary.isDuplicate) {
      setError(str.restDuplicateInvoiceHint);
      return;
    }
    const validItems = pendingPurchaseReview.items
      .map((it) => ({
        productId: it.productId,
        newProductNameAr: it.productId ? undefined : it.nameAr.trim(),
        nameAr: it.nameAr.trim(),
        unit: it.unit,
        quantity: Number(toEnglishDigits(it.quantity)),
        unitCost: Number(toEnglishDigits(it.unitCost)),
      }))
      .filter((it) => (it.productId || it.nameAr) && it.quantity > 0 && it.unitCost >= 0);

    if (validItems.length === 0) {
      setError('يرجى التحقق من الأصناف والكميات والأسعار قبل الحفظ.');
      return;
    }

    setConfirmingPurchase(true);
    setError(null);
    try {
      const res = await api.createRestaurantPurchase({
        supplierName: pendingPurchaseReview.supplierName.trim(),
        invoiceNumber: pendingPurchaseReview.invoiceNumber.trim(),
        purchaseDate: pendingPurchaseReview.purchaseDate,
        taxAmount: reviewSummary.taxNum,
        discountAmount: reviewSummary.discountNum,
        printedTotal: pendingPurchaseReview.printedTotal,
        notes: pendingPurchaseReview.notes.trim() || null,
        invoiceImageDataUrl: pendingPurchaseReview.imageDataUrl,
        scanToken: pendingPurchaseReview.scanToken,
        idempotencyKey: purchaseIdemKey,
        items: validItems,
      });
      setProducts(res.products);
      setMenuItems(res.menuItems);
      setPurchases(res.purchases);
      if (res.salesLedger) setSalesLedger(res.salesLedger);
      if (res.financialSummary) setFinancialSummary(res.financialSummary);
      setPendingPurchaseReview(null);
      setReviewEditMode(false);
      setLastScannedInvoice(res.invoice);
      setExpandedInvoiceId(res.invoice.id);
      setPurchaseLedgerTab('purchases');
      setPurchaseIdemKey(generateIdempotencyKey('purchase'));
      showToast(str.restScannedSuccessMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ فاتورة الشراء.');
    } finally {
      setConfirmingPurchase(false);
    }
  };

  const handleRetakePendingPurchase = () => {
    setPendingPurchaseReview(null);
    setReviewEditMode(false);
    setError(null);
    handleOpenPurchaseRearCamera();
  };

  // Manager-only: open Edit modal for a saved purchase invoice
  const openEditPurchaseInvoiceModal = (inv: RestaurantPurchaseInvoice) => {
    if (!isAdminAccount) return;
    setEditingPurchaseInvoice(inv);
    setEditInvSupplier(inv.supplierName);
    setEditInvNumber(inv.invoiceNumber);
    setEditInvDate(inv.purchaseDate);
    setEditInvTax(String(inv.taxAmount ?? 0));
    setEditInvDiscount(String(inv.discountAmount ?? 0));
    setEditInvNotes(inv.notes ?? '');
    setEditInvLines(
      inv.items.map((it, idx) => ({
        key: `edit-${inv.id}-${it.id}-${idx}`,
        productId: it.productId,
        nameAr: it.productNameAr,
        unit: it.unit,
        quantity: String(it.quantity),
        unitCost: String(it.unitCost),
      })),
    );
    setError(null);
  };

  const editInvoiceSummary = useMemo(() => {
    if (!editingPurchaseInvoice) return null;
    const itemsSubtotal = round2Client(
      editInvLines.reduce((sum, it) => {
        const q = Math.max(0, Number(toEnglishDigits(it.quantity)) || 0);
        const c = Math.max(0, Number(toEnglishDigits(it.unitCost)) || 0);
        return sum + round2Client(q * c);
      }, 0),
    );
    const taxNum = round2Client(Math.max(0, Number(toEnglishDigits(editInvTax)) || 0));
    const discountNum = round2Client(Math.max(0, Number(toEnglishDigits(editInvDiscount)) || 0));
    const calculatedTotal = round2Client(Math.max(0, itemsSubtotal + taxNum - discountNum));
    const printedTotal = editingPurchaseInvoice.printedTotal;
    const hasTotalMismatch =
      printedTotal !== null && Math.abs(printedTotal - calculatedTotal) > 0.05;
    const totalDifference = printedTotal !== null ? round2Client(printedTotal - calculatedTotal) : 0;

    const normSup = normalizeSupplierKeyClient(editInvSupplier);
    const normNo = normalizeInvoiceNoKeyClient(editInvNumber);
    const isDuplicate =
      Boolean(normSup && normNo) &&
      purchases.some(
        (p) =>
          p.id !== editingPurchaseInvoice.id &&
          normalizeSupplierKeyClient(p.supplierName) === normSup &&
          normalizeInvoiceNoKeyClient(p.invoiceNumber) === normNo,
      );

    return {
      itemsSubtotal,
      taxNum,
      discountNum,
      calculatedTotal,
      printedTotal,
      hasTotalMismatch,
      totalDifference,
      isDuplicate,
    };
  }, [
    editingPurchaseInvoice,
    editInvLines,
    editInvTax,
    editInvDiscount,
    editInvSupplier,
    editInvNumber,
    purchases,
  ]);

  const handleSaveEditedPurchaseInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminAccount || !editingPurchaseInvoice || !editInvoiceSummary) return;
    if (editInvoiceSummary.isDuplicate) {
      setError(str.restDuplicateInvoiceHint);
      return;
    }
    const validItems = editInvLines
      .map((it) => ({
        productId: it.productId,
        newProductNameAr: it.productId ? undefined : it.nameAr.trim(),
        nameAr: it.nameAr.trim(),
        unit: it.unit,
        quantity: Number(toEnglishDigits(it.quantity)),
        unitCost: Number(toEnglishDigits(it.unitCost)),
      }))
      .filter((it) => (it.productId || it.nameAr) && it.quantity > 0 && it.unitCost >= 0);

    if (!editInvSupplier.trim() || !editInvNumber.trim() || validItems.length === 0) {
      setError('يرجى التحقق من المورد ورقم الفاتورة والأصناف قبل الحفظ.');
      return;
    }

    setSavingEditInvoice(true);
    setError(null);
    try {
      const res = await api.updateRestaurantPurchase(editingPurchaseInvoice.id, {
        supplierName: editInvSupplier.trim(),
        invoiceNumber: editInvNumber.trim(),
        purchaseDate: editInvDate,
        taxAmount: editInvoiceSummary.taxNum,
        discountAmount: editInvoiceSummary.discountNum,
        printedTotal: editingPurchaseInvoice.printedTotal,
        notes: editInvNotes.trim() || null,
        items: validItems,
      });
      setProducts(res.products);
      setMenuItems(res.menuItems);
      setPurchases(res.purchases);
      if (res.salesLedger) setSalesLedger(res.salesLedger);
      if (res.financialSummary) setFinancialSummary(res.financialSummary);
      if (lastScannedInvoice?.id === editingPurchaseInvoice.id) {
        setLastScannedInvoice(res.invoice);
      }
      setEditingPurchaseInvoice(null);
      showToast(str.restPurchaseUpdatedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعديل فاتورة الشراء.');
    } finally {
      setSavingEditInvoice(false);
    }
  };

  const handleConfirmDeletePurchaseInvoice = async () => {
    if (!isAdminAccount || !deletingPurchaseInvoice) return;
    setDeletingPurchaseBusy(true);
    setError(null);
    try {
      const deletedId = deletingPurchaseInvoice.id;
      const res = await api.deleteRestaurantPurchase(deletedId);
      setProducts(res.products);
      setMenuItems(res.menuItems);
      setPurchases(res.purchases);
      if (res.salesLedger) setSalesLedger(res.salesLedger);
      if (res.financialSummary) setFinancialSummary(res.financialSummary);
      if (lastScannedInvoice?.id === deletedId) setLastScannedInvoice(null);
      if (expandedInvoiceId === deletedId) setExpandedInvoiceId(null);
      setDeletingPurchaseInvoice(null);
      showToast(str.restPurchaseDeletedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف فاتورة الشراء.');
    } finally {
      setDeletingPurchaseBusy(false);
    }
  };

  // ── Product / Inventory Modal Handlers ──
  const openAddProductModal = () => {
    setEditingProduct(null);
    setProdNameAr('');
    setProdNameEn('');
    setProdUnit('كغ');
    setProdStock('0');
    setProdMinAlert('5');
    setProdLastCost('0');
    setProductModalOpen(true);
  };

  const openEditProductModal = (prod: RestaurantProduct) => {
    setEditingProduct(prod);
    setProdNameAr(prod.nameAr);
    setProdNameEn(prod.nameEn);
    setProdUnit(prod.unit);
    setProdStock(String(prod.stockQty));
    setProdMinAlert(String(prod.minStockAlert));
    setProdLastCost(String(prod.lastUnitCost));
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!prodNameAr.trim()) {
      setError('يرجى إدخال اسم المنتج.');
      return;
    }
    setSavingProduct(true);
    try {
      if (editingProduct) {
        await api.updateRestaurantProduct(editingProduct.id, {
          nameAr: prodNameAr.trim(),
          nameEn: prodNameEn.trim(),
          unit: prodUnit,
          stockQty: Number(prodStock || 0),
          minStockAlert: Number(prodMinAlert || 0),
          lastUnitCost: Number(prodLastCost || 0),
        });
      } else {
        await api.createRestaurantProduct({
          nameAr: prodNameAr.trim(),
          nameEn: prodNameEn.trim(),
          unit: prodUnit,
          stockQty: Number(prodStock || 0),
          minStockAlert: Number(prodMinAlert || 0),
          lastUnitCost: Number(prodLastCost || 0),
        });
      }
      await loadData(true);
      setProductModalOpen(false);
      showToast(editingProduct ? str.saveChanges : str.restAddProductBtn);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setSavingProduct(false);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deletingProduct || !isAdminAccount) return;
    setDeletingProductBusy(true);
    setError(null);
    try {
      const res = await api.deleteRestaurantProduct(deletingProduct.id);
      setProducts(res.products);
      setMenuItems(res.menuItems);
      setDeletingProduct(null);
      showToast(str.restProductDeletedMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : str.errSaveFailed);
    } finally {
      setDeletingProductBusy(false);
    }
  };

  const visibleCategories = useMemo(() => {
    const present = new Set<RestaurantCategory>(CORE_CATEGORIES);
    for (const item of menuItems) {
      present.add(item.category);
    }
    return CATEGORIES.filter((c) => present.has(c));
  }, [menuItems]);

  const filteredMenu = useMemo(() => {
    return menuItems.filter((item) => {
      if (guestMode && !item.isAvailable) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [menuItems, guestMode, categoryFilter]);

  const groupedMenu = useMemo(() => {
    const groups: Array<{ category: RestaurantCategory; items: RestaurantMenuItem[] }> = [];
    for (const cat of visibleCategories) {
      const items = filteredMenu.filter((item) => item.category === cat);
      if (items.length > 0) {
        groups.push({ category: cat, items });
      }
    }
    return groups;
  }, [visibleCategories, filteredMenu]);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stockQty <= p.minStockAlert).length,
    [products],
  );

  const pnlStats = useMemo(() => {
    const totalSales = financialSummary.totalSales;
    const totalPurchases = financialSummary.totalPurchases;
    const netProfit = Math.round((totalSales - totalPurchases) * 100) / 100;
    const marginPct = totalSales > 0 ? Math.round((netProfit / totalSales) * 1000) / 10 : null;
    return {
      totalSales,
      totalPurchases,
      netProfit,
      salesCount: financialSummary.salesCount,
      purchasesCount: financialSummary.purchasesCount,
      marginPct,
      filteredSales: salesLedger,
      filteredPurchases: purchases,
    };
  }, [salesLedger, purchases, financialSummary]);

  if (loading) {
    return (
      <div className="py-16 text-center text-sm font-bold text-[#1B4D9E]">{str.loadingApp}</div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Hidden input for one-tap direct photo insert/change on any menu dish card */}
      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleQuickCardPhotoSelected}
        className="hidden"
      />

      {/* Header shown only when standalone/uncontrolled (parent navbar already displays restaurant title) */}
      {!isTabControlled && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#14346B]">{str.restTitle}</h1>
            {!guestMode && (
              <p className="text-xs sm:text-sm text-[#4A6691] mt-0.5">{str.restSubtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!guestMode && (
              <button
                type="button"
                onClick={() => void loadData(true)}
                aria-label={str.refresh}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-white border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] flex items-center justify-center cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sub-Tabs Navigation (Shown only if uncontrolled; hidden when parent App nav controls Restaurant tabs) */}
      {!guestMode && !isTabControlled && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 bg-white p-1.5 rounded-2xl border border-[#C4D7F2]">
          {(
            [
              { key: 'menu', label: str.restTabMenu, icon: BookOpen, count: menuItems.length },
              { key: 'serve', label: str.restTabServe, icon: Send, count: servedOrders.length },
              {
                key: 'purchases',
                label: str.restTabPurchases,
                icon: ShoppingBag,
                count: purchases.length,
              },
              {
                key: 'inventory',
                label: str.restTabInventory,
                icon: Package,
                count: products.length,
                alert: lowStockCount > 0,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSubTab(tab.key);
                  setError(null);
                }}
                className={`min-h-[46px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#1B4D9E] text-white shadow-sm'
                    : 'text-[#4A6691] hover:bg-[#F4F8FD] hover:text-[#1B4D9E]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
                <span
                  lang="en"
                  dir="ltr"
                  className={`text-xs font-num ${
                    active
                      ? 'text-blue-100'
                      : 'alert' in tab && tab.alert
                        ? 'text-[#C9332B]'
                        : 'text-[#6E8AB3]'
                  }`}
                >
                  ({toEnglishDigits(String(tab.count))})
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Alerts & Toast */}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-semibold text-[#C9332B] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 text-[#C9332B] hover:bg-red-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {toast && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-bold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 1: GUEST MENU (منيو الضيوف مع صورة بجانب كل صنف)               */}
      {/* ==================================================================== */}
      {subTab === 'menu' && (
        <div className="space-y-5">
          {guestMode && (
            <div className="rounded-2xl bg-[#1B4D9E] text-white px-6 py-6 sm:px-8 sm:py-7 text-center space-y-1.5">
              <div className="text-xl sm:text-2xl font-bold">{str.restGuestBannerTitle}</div>
              <p className="text-xs sm:text-sm text-blue-100">{str.restGuestBannerSubtitle}</p>
            </div>
          )}

          {/* Category Filter + Add Dish Button */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
                  categoryFilter === 'all'
                    ? 'bg-[#1B4D9E] text-white'
                    : 'bg-white border border-[#C4D7F2] text-[#4A6691] hover:text-[#1B4D9E]'
                }`}
              >
                {str.restAllCategories}
              </button>
              {visibleCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-[#1B4D9E] text-white'
                      : 'bg-white border border-[#C4D7F2] text-[#4A6691] hover:text-[#1B4D9E]'
                  }`}
                >
                  {localizeRestaurantCategory(cat, lang)}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGuestMode((v) => !v)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  guestMode
                    ? 'bg-[#14346B] text-white hover:bg-[#0F2854]'
                    : 'bg-white border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC]'
                }`}
              >
                {guestMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                <span>{guestMode ? str.restGuestModeOff : str.restGuestModeOn}</span>
              </button>

              {!guestMode && isAdminAccount && (
                <button
                  type="button"
                  onClick={openAddDishModal}
                  className="min-h-[40px] px-4 rounded-xl bg-[#1B4D9E] text-white text-xs sm:text-sm font-bold hover:bg-[#153D7E] transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{str.restAddDishBtn}</span>
                </button>
              )}
            </div>
          </div>

          {/* Menu List — Compact scannable list with small side thumbnail per dish */}
          {filteredMenu.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#C4D7F2] p-10 text-center text-sm text-[#4A6691]">
              {str.restAllCategories} — 0
            </div>
          ) : (
            <div className="space-y-5">
              {groupedMenu.map((group) => (
                <section key={group.category} className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-sm sm:text-base font-bold text-[#14346B]">
                      {localizeRestaurantCategory(group.category, lang)}
                    </h2>
                    <span
                      lang="en"
                      dir="ltr"
                      className="text-xs font-semibold text-[#6E8AB3] font-num tabular-nums"
                    >
                      {toEnglishDigits(String(group.items.length))}
                    </span>
                  </div>

                  <div className="rounded-2xl bg-white border border-[#C4D7F2] divide-y divide-[#E6EFFA] overflow-hidden">
                    {group.items.map((dish) => {
                      const title = lang === 'en' && dish.nameEn ? dish.nameEn : dish.nameAr;
                      const desc =
                        lang === 'en' && dish.descriptionEn
                          ? dish.descriptionEn
                          : dish.descriptionAr;
                      const isUploadingThis = uploadingCardDishId === dish.id;
                      const canEditPhoto = !guestMode && isAdminAccount;

                      return (
                        <article
                          key={dish.id}
                          className={`px-3.5 py-3 sm:px-4 sm:py-3.5 flex items-center gap-3 sm:gap-4 transition-colors hover:bg-[#F8FBFF] ${
                            dish.isAvailable ? '' : 'opacity-65'
                          }`}
                        >
                          {/* Compact Side Vector / Photo Thumbnail */}
                          {canEditPhoto ? (
                            <button
                              type="button"
                              disabled={isUploadingThis}
                              onClick={() => openDishPhotoPicker(dish)}
                              title={str.restEditDishPhotoTitle}
                              aria-label={str.restEditDishPhotoTitle}
                              className="group relative w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-xl overflow-hidden shrink-0 border border-[#D4E3F7] bg-[#F4F8FD] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#1B4D9E]"
                            >
                              <DishImageFrame
                                src={dish.imageUrl}
                                fallbackVectorUrl={getDefaultVectorForDish(
                                  dish.nameAr,
                                  dish.nameEn,
                                  dish.category,
                                )}
                                alt={title}
                                className="w-full h-full"
                                compact
                              />
                              <span
                                className={`absolute inset-x-0 bottom-0 py-0.5 text-[10px] font-bold text-white flex items-center justify-center gap-1 transition-opacity ${
                                  isUploadingThis
                                    ? 'bg-[#14346B]/85 opacity-100'
                                    : 'bg-[#14346B]/70 opacity-0 sm:group-hover:opacity-100'
                                }`}
                              >
                                <Camera className="w-3 h-3 shrink-0" />
                              </span>
                            </button>
                          ) : (
                            <div className="w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-xl overflow-hidden shrink-0 border border-[#D4E3F7] bg-[#F4F8FD]">
                              <DishImageFrame
                                src={dish.imageUrl}
                                fallbackVectorUrl={getDefaultVectorForDish(
                                  dish.nameAr,
                                  dish.nameEn,
                                  dish.category,
                                )}
                                alt={title}
                                className="w-full h-full"
                                compact
                              />
                            </div>
                          )}

                          {/* Dish Details & Actions */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="min-w-0">
                                <h3 className="text-sm sm:text-base font-bold text-[#14346B] leading-snug">
                                  {title}
                                </h3>
                                {!dish.isAvailable && (
                                  <div className="text-[11px] font-semibold text-[#C9332B] mt-0.5">
                                    {str.restUnavailableLabel}
                                  </div>
                                )}
                              </div>
                              <div
                                lang="en"
                                dir="ltr"
                                className="text-sm sm:text-base font-bold text-[#1B4D9E] font-num tabular-nums whitespace-nowrap shrink-0"
                              >
                                {formatShortMoney(dish.price, lang)}
                              </div>
                            </div>

                            {desc && (
                              <p className="text-xs sm:text-sm text-[#4A6691] leading-snug line-clamp-2 mt-0.5">
                                {desc}
                              </p>
                            )}

                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                              {!guestMode ? (
                                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs min-w-0">
                                  <span
                                    className={`font-bold shrink-0 ${
                                      !dish.canServe ? 'text-[#C9332B]' : 'text-emerald-700'
                                    }`}
                                  >
                                    {dish.maxServingsAvailable === null
                                      ? str.restAvailableLabel
                                      : dish.maxServingsAvailable > 0
                                        ? `${str.restCanPreparePrefix} ${toEnglishDigits(String(dish.maxServingsAvailable))} ${str.restServingsUnit}`
                                        : str.restOutOfStockLabel}
                                  </span>
                                  {dish.ingredients.length > 0 && (
                                    <>
                                      <span aria-hidden="true" className="text-[#9AB1D1]">
                                        ·
                                      </span>
                                      <span className="text-[#6E8AB3] truncate max-w-[160px] sm:max-w-[340px]">
                                        {dish.ingredients
                                          .map(
                                            (i) =>
                                              `${i.productNameAr} (${formatStockNumber(i.quantityRequired)} ${i.unit})`,
                                          )
                                          .join(' · ')}
                                      </span>
                                    </>
                                  )}
                                </div>
                              ) : (
                                <span />
                              )}

                              <div className="flex items-center gap-1.5 shrink-0 ms-auto">
                                {(orderCart[dish.id] ?? 0) > 0 ? (
                                  <div className="min-h-[40px] px-1 rounded-xl bg-[#EBF3FC] border border-[#1B4D9E] flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCartQty(dish.id, (orderCart[dish.id] ?? 1) - 1)
                                      }
                                      aria-label="-"
                                      className="min-h-[32px] min-w-[32px] rounded-lg bg-white text-[#1B4D9E] hover:bg-[#1B4D9E] hover:text-white flex items-center justify-center transition cursor-pointer"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span
                                      lang="en"
                                      dir="ltr"
                                      className="min-w-[18px] text-center text-sm font-bold text-[#14346B] font-num tabular-nums"
                                    >
                                      {toEnglishDigits(String(orderCart[dish.id]))}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCartQty(dish.id, (orderCart[dish.id] ?? 0) + 1)
                                      }
                                      aria-label="+"
                                      className="min-h-[32px] min-w-[32px] rounded-lg bg-[#1B4D9E] text-white hover:bg-[#153D7E] flex items-center justify-center transition cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!dish.isAvailable || !dish.canServe}
                                    onClick={() => setCartQty(dish.id, 1)}
                                    className="min-h-[40px] px-3.5 rounded-xl bg-[#1B4D9E] text-white text-xs sm:text-sm font-bold hover:bg-[#153D7E] disabled:opacity-45 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                                  >
                                    <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                                    <span>{str.restOrderDishBtn}</span>
                                  </button>
                                )}

                                {canEditPhoto && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isUploadingThis}
                                      onClick={() => openDishPhotoPicker(dish)}
                                      title={str.restEditDishPhotoTitle}
                                      aria-label={str.restEditDishPhotoTitle}
                                      className="min-h-[40px] min-w-[40px] rounded-xl border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] disabled:opacity-50 flex items-center justify-center cursor-pointer"
                                    >
                                      <Camera className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openEditDishModal(dish)}
                                      aria-label={str.editLabel}
                                      className="min-h-[40px] min-w-[40px] rounded-xl border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] flex items-center justify-center cursor-pointer"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeletingDish(dish)}
                                      aria-label={str.deleteLabel}
                                      className="min-h-[40px] min-w-[40px] rounded-xl border border-red-200 text-[#C9332B] hover:bg-red-50 flex items-center justify-center cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* Floating Guest Order Cart Bar */}
          {cartTotalCount > 0 && (
            <div
              className={`sticky z-30 ${
                guestMode ? 'bottom-4' : 'bottom-[68px] md:bottom-5'
              } pt-2`}
            >
              <div className="rounded-2xl bg-[#14346B] text-white shadow-xl border border-white/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <ShoppingCart className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-blue-100">
                      <span lang="en" dir="ltr" className="font-bold font-num text-white">
                        {toEnglishDigits(String(cartTotalCount))}
                      </span>{' '}
                      {str.restOrderBarItems}
                    </div>
                    <div lang="en" dir="ltr" className="text-base font-bold font-num">
                      {formatMoney(cartTotalAmount, lang)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOrderCart({})}
                    className="min-h-[42px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-blue-100 transition cursor-pointer"
                  >
                    {str.restClearOrderBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderModalOpen(true)}
                    className="min-h-[42px] px-4 rounded-xl bg-white text-[#14346B] hover:bg-blue-50 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                  >
                    <Send className="w-4 h-4" />
                    <span>{str.restConfirmOrderBtn}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: ORDER EXECUTION & MANAGEMENT FOLLOW-UP (قائمة التنفيذ والتصوير) */}
      {/* Strictly read-only incoming orders + live-camera-only photos only     */}
      {/* ==================================================================== */}
      {subTab === 'serve' && !guestMode && (
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Incoming Guest Orders Execution List (Shown only when pending orders exist; read-only + landscape camera capture) */}
          {pendingGuestOrders.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="text-base sm:text-lg font-bold text-[#14346B]">
                  {str.restExecPageTitle}
                </h2>
                <span
                  lang="en"
                  dir="ltr"
                  className="text-xs font-bold font-num tabular-nums text-[#1B4D9E]"
                >
                  {toEnglishDigits(String(pendingGuestOrders.length))}
                </span>
              </div>

              <div className="space-y-4">
                {pendingGuestOrders.map((gOrder) => {
                  const dishTitle =
                    lang === 'en' && gOrder.dishNameEn ? gOrder.dishNameEn : gOrder.dishNameAr;
                  const menuMatch = menuItems.find((m) => m.id === gOrder.menuItemId);
                  const insufficient = Boolean(
                    menuMatch &&
                      menuMatch.maxServingsAvailable !== null &&
                      menuMatch.maxServingsAvailable < gOrder.quantity,
                  );
                  const isHighlighted = highlightedGuestOrderIds.includes(gOrder.id);
                  const isBusy = processingGuestOrderId === gOrder.id;
                  const openCamera = () => {
                    if (isBusy || insufficient) return;
                    setCameraOrderTarget({
                      guestOrder: gOrder,
                      dishLabel: `${dishTitle} ×${toEnglishDigits(String(gOrder.quantity))}`,
                    });
                  };

                  return (
                    <article
                      key={gOrder.id}
                      className={`rounded-2xl bg-white border p-4 space-y-3 transition ${
                        isHighlighted
                          ? 'border-[#1B4D9E] ring-2 ring-[#1B4D9E]/20'
                          : 'border-[#C4D7F2]'
                      }`}
                    >
                      {/* Above Photo: Dish Name + Price */}
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-base sm:text-lg font-bold text-[#14346B] min-w-0">
                          {dishTitle}
                          {gOrder.quantity > 1 && (
                            <span
                              lang="en"
                              dir="ltr"
                              className="text-[#1B4D9E] font-num tabular-nums ms-1.5"
                            >
                              ×{toEnglishDigits(String(gOrder.quantity))}
                            </span>
                          )}
                        </h3>
                        <span
                          lang="en"
                          dir="ltr"
                          className="text-base sm:text-lg font-bold text-[#1B4D9E] font-num tabular-nums whitespace-nowrap shrink-0"
                        >
                          {formatMoney(gOrder.totalAmount, lang)}
                        </span>
                      </div>

                      {/* Landscape Live Camera Capture Zone (NO static menu photo) */}
                      <button
                        type="button"
                        disabled={isBusy || insufficient}
                        onClick={openCamera}
                        className="w-full aspect-[16/9] max-h-56 rounded-xl border-2 border-dashed border-[#9DBCE8] bg-[#F4F8FD] hover:bg-[#EBF3FC] hover:border-[#1B4D9E] disabled:opacity-50 disabled:cursor-not-allowed transition flex flex-col items-center justify-center gap-2 text-[#1B4D9E] cursor-pointer px-4 text-center"
                      >
                        <div className="w-12 h-12 rounded-2xl bg-white border border-[#C4D7F2] flex items-center justify-center shadow-xs">
                          <Camera className="w-6 h-6 text-[#1B4D9E]" />
                        </div>
                        <span className="text-xs sm:text-sm font-bold text-[#14346B]">
                          {isBusy ? str.restServingBtn : str.restTapCameraHint}
                        </span>
                      </button>

                      {/* Below Photo: Order Details + Primary Action */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#4A6691] rounded-xl bg-[#F4F8FD] border border-[#E2ECF9] px-3.5 py-2.5">
                        <span className="font-bold text-[#14346B]">
                          {str.restOrderNumberPrefix} #
                          <span lang="en" dir="ltr" className="font-num tabular-nums">
                            {toEnglishDigits(String(gOrder.requestNumber))}
                          </span>
                        </span>
                        {gOrder.roomNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#14346B]">
                              {str.restRoomPlaceholder.split(' ')[0]}:{' '}
                              <span lang="en" dir="ltr" className="font-num tabular-nums font-bold">
                                {toEnglishDigits(gOrder.roomNumber)}
                              </span>
                            </span>
                          </>
                        )}
                        {gOrder.guestName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#14346B]">{gOrder.guestName}</span>
                          </>
                        )}
                        {gOrder.notes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{gOrder.notes}</span>
                          </>
                        )}
                      </div>

                      {insufficient && (
                        <div className="text-xs font-bold text-[#C9332B]">
                          {str.restOutOfStockLabel}
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={isBusy || insufficient}
                          onClick={openCamera}
                          className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1B4D9E] text-white text-xs sm:text-sm font-bold hover:bg-[#153D7E] disabled:opacity-45 disabled:cursor-not-allowed transition inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                        >
                          <Camera className="w-4 h-4 shrink-0" />
                          <span>
                            {isBusy ? str.restServingBtn : str.restExecCaptureAndSendBtn}
                          </span>
                        </button>

                        {isAdminAccount && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleCancelGuestOrder(gOrder)}
                            className="min-h-[44px] px-3.5 rounded-xl border border-red-200 bg-white text-[#C9332B] hover:bg-red-50 text-xs font-bold transition whitespace-nowrap cursor-pointer disabled:opacity-45"
                          >
                            {str.restCancelGuestOrderBtn}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Served Dishes Vertical List — Above photo: Name + Price | Middle: Landscape live photo | Below: Day, Date & Send Order Card */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="text-base sm:text-lg font-bold text-[#14346B]">
                {str.restRecentServedTitle}
              </h2>
              <span
                lang="en"
                dir="ltr"
                className="text-xs font-bold text-[#4A6691] font-num tabular-nums"
              >
                {toEnglishDigits(String(servedOrders.length))}
              </span>
            </div>

            {servedOrders.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#C4D7F2] p-8 text-center text-sm text-[#4A6691]">
                {str.restNoServedYet}
              </div>
            ) : (
              <div className="space-y-4">
                {servedOrders.map((order) => {
                  const dishTitle =
                    lang === 'en' && order.dishNameEn ? order.dishNameEn : order.dishNameAr;
                  const dayDisplay = lang === 'ar' ? order.servedDayAr : order.servedDayEn;
                  const waHref = `https://wa.me/?text=${encodeURIComponent(
                    buildServedDishWhatsAppText(order, hotelName),
                  )}`;
                  const isHighlighted = highlightedOrderId === order.id;
                  const menuMatch = menuItems.find((m) => m.id === order.menuItemId);
                  const freshPhotoUrl = isFreshKitchenPhotoUrl(
                    order.dishImageUrl,
                    menuMatch?.imageUrl,
                  )
                    ? order.dishImageUrl
                    : null;

                  return (
                    <article
                      key={order.id}
                      className={`rounded-2xl bg-white border p-4 space-y-3 transition ${
                        isHighlighted
                          ? 'border-[#1B4D9E] ring-2 ring-[#1B4D9E]/20'
                          : 'border-[#C4D7F2]'
                      }`}
                    >
                      {/* Top Row (Above Photo): Dish Name + Price */}
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-base sm:text-lg font-bold text-[#14346B] min-w-0">
                          {dishTitle}
                          {order.quantity > 1 && (
                            <span
                              lang="en"
                              dir="ltr"
                              className="text-[#1B4D9E] font-num tabular-nums ms-1.5"
                            >
                              × {toEnglishDigits(String(order.quantity))}
                            </span>
                          )}
                        </h3>
                        <div
                          lang="en"
                          dir="ltr"
                          className="text-base sm:text-lg font-bold text-[#1B4D9E] font-num tabular-nums whitespace-nowrap shrink-0"
                        >
                          {formatMoney(order.totalAmount, lang)}
                        </div>
                      </div>

                      {/* Middle: Wide Landscape Live-Camera Photo ONLY (ZERO static menu photos) */}
                      <div className="w-full aspect-[16/9] max-h-64 rounded-xl overflow-hidden border border-[#DCE8F8] bg-[#F4F8FD]">
                        {freshPhotoUrl ? (
                          <img
                            src={freshPhotoUrl}
                            alt={dishTitle}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-[#6E8AB3] px-4 text-center">
                            <Camera className="w-7 h-7 opacity-65" />
                            <span className="text-xs font-semibold leading-snug">
                              {str.restNoFreshPhotoLabel}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Below Photo: Full Order Details (Day, Date, Room/Guest/Staff when present) */}
                      <div className="rounded-xl bg-[#F4F8FD] border border-[#E2ECF9] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs sm:text-sm">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            <span className="text-[#6E8AB3]">{str.restDayLabel}: </span>
                            <strong className="text-[#14346B]">{dayDisplay}</strong>
                          </span>
                          <span aria-hidden="true" className="text-[#9AB1D1]">
                            ·
                          </span>
                          <span>
                            <span className="text-[#6E8AB3]">{str.restDateLabel}: </span>
                            <strong
                              lang="en"
                              dir="ltr"
                              className="text-[#14346B] font-num tabular-nums"
                            >
                              {toEnglishDigits(order.servedDate)}
                            </strong>
                          </span>
                        </div>

                        {(order.roomNumber || order.guestName || order.servedByName) && (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#4A6691]">
                            {order.roomNumber && (
                              <span lang="en" dir="ltr" className="font-num font-semibold text-[#14346B]">
                                #{toEnglishDigits(order.roomNumber)}
                              </span>
                            )}
                            {order.guestName && (
                              <span className="font-semibold text-[#14346B]">{order.guestName}</span>
                            )}
                            {order.servedByName && <span>{order.servedByName}</span>}
                          </div>
                        )}
                      </div>

                      {/* Send Order Card Action Row (No Copy Button, No Duplicate Clutter) */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={sharingOrderId === order.id}
                          onClick={() => void handleShareDishCard(order)}
                          className="flex-1 sm:flex-none min-h-[42px] px-4 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 transition inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                        >
                          <Share2 className="w-4 h-4 shrink-0" />
                          <span>{str.restShareBreakfastCardBtn}</span>
                        </button>

                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[42px] px-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs sm:text-sm font-bold transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>{str.restShareWhatsAppBtn}</span>
                        </a>

                        <button
                          type="button"
                          disabled={sharingOrderId === order.id}
                          onClick={() => void handleDownloadDishCard(order)}
                          className="min-h-[42px] px-3.5 rounded-xl border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          <span>{str.restDownloadCardBtn}</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: PURCHASE INVOICES (قسم فاتورة الشراء للمطعم)                  */}
      {/* ==================================================================== */}
      {subTab === 'purchases' && !guestMode && (
        <div className="space-y-6">
          {/* Sales vs. Purchases Profit & Loss Comparison Dashboard */}
          <section className="rounded-2xl bg-white border border-[#C4D7F2] p-5 space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#14346B]">
                {str.restPnlTitle}
              </h2>
              <p className="text-xs text-[#4A6691] mt-0.5 leading-relaxed">
                {str.restPnlSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Total Dish Sales */}
              <div className="rounded-xl bg-[#F4F8FD] border border-[#DCE8F8] p-4 space-y-1">
                <div className="text-xs font-semibold text-[#4A6691]">
                  {str.restPnlTotalSales}
                </div>
                <div
                  lang="en"
                  dir="ltr"
                  className="text-xl sm:text-2xl font-bold text-[#1B4D9E] font-num tabular-nums"
                >
                  {formatMoney(pnlStats.totalSales, lang)}
                </div>
                <div className="text-xs text-[#6E8AB3]">
                  <span lang="en" dir="ltr" className="font-bold font-num tabular-nums">
                    {toEnglishDigits(String(pnlStats.salesCount))}
                  </span>{' '}
                  {str.restPnlSalesOpsUnit}
                </div>
              </div>

              {/* Total Purchases */}
              <div className="rounded-xl bg-[#F4F8FD] border border-[#DCE8F8] p-4 space-y-1">
                <div className="text-xs font-semibold text-[#4A6691]">
                  {str.restPnlTotalPurchases}
                </div>
                <div
                  lang="en"
                  dir="ltr"
                  className="text-xl sm:text-2xl font-bold text-[#14346B] font-num tabular-nums"
                >
                  {formatMoney(pnlStats.totalPurchases, lang)}
                </div>
                <div className="text-xs text-[#6E8AB3]">
                  <span lang="en" dir="ltr" className="font-bold font-num tabular-nums">
                    {toEnglishDigits(String(pnlStats.purchasesCount))}
                  </span>{' '}
                  {str.restPnlInvoicesUnit}
                </div>
              </div>

              {/* Net Profit / Loss */}
              <div
                className={`rounded-xl border p-4 space-y-1 ${
                  pnlStats.netProfit > 0
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : pnlStats.netProfit < 0
                      ? 'bg-red-50/70 border-red-200'
                      : 'bg-[#F4F8FD] border-[#DCE8F8]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="text-[#4A6691]">{str.restPnlNetResult}</span>
                  <span
                    className={`font-bold ${
                      pnlStats.netProfit > 0
                        ? 'text-emerald-700'
                        : pnlStats.netProfit < 0
                          ? 'text-[#C9332B]'
                          : 'text-[#4A6691]'
                    }`}
                  >
                    {pnlStats.netProfit > 0
                      ? str.restPnlStatusProfit
                      : pnlStats.netProfit < 0
                        ? str.restPnlStatusLoss
                        : str.restPnlStatusEven}
                  </span>
                </div>
                <div
                  lang="en"
                  dir="ltr"
                  className={`text-xl sm:text-2xl font-bold font-num tabular-nums ${
                    pnlStats.netProfit > 0
                      ? 'text-emerald-700'
                      : pnlStats.netProfit < 0
                        ? 'text-[#C9332B]'
                        : 'text-[#14346B]'
                  }`}
                >
                  {pnlStats.netProfit > 0 ? '+' : pnlStats.netProfit < 0 ? '-' : ''}
                  {formatMoney(Math.abs(pnlStats.netProfit), lang)}
                </div>
                <div className="text-xs text-[#4A6691]">
                  {pnlStats.marginPct !== null ? (
                    <span lang="en" dir="ltr" className="font-num tabular-nums font-semibold">
                      {pnlStats.marginPct > 0 ? '+' : ''}
                      {toEnglishDigits(String(pnlStats.marginPct))}%
                    </span>
                  ) : (
                    <span>{str.restPnlStatusEven}</span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Purchase Invoice Capture -> Review Screen -> Confirm & Save */}
          <section className="rounded-2xl bg-white border border-[#C4D7F2] p-5 space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#14346B]">
                {str.restPurchaseTitle}
              </h2>
              <p className="text-xs text-[#4A6691] mt-0.5">{str.restPurchaseSubtitle}</p>
            </div>

            <div className="rounded-xl bg-[#F4F8FD] border border-dashed border-[#1B4D9E] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <div className="w-12 h-12 rounded-xl bg-[#1B4D9E]/10 text-[#1B4D9E] flex items-center justify-center shrink-0">
                  {scanningPurchaseInvoice ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <Camera className="w-6 h-6" />
                  )}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[#14346B]">
                    <Sparkles className="w-4 h-4 text-[#1B4D9E] shrink-0" />
                    <span>{str.restScanInvoiceBtn}</span>
                  </div>
                  <p className="text-xs text-[#4A6691] leading-relaxed">
                    {scanningPurchaseInvoice ? str.restScanningInvoice : str.restScanInvoiceHint}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Direct native rear camera on mobile */}
                <input
                  ref={purchaseRearCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePurchaseInvoiceFileSelected}
                  className="hidden"
                />

                {/* Gallery / file upload option */}
                <input
                  ref={purchaseFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePurchaseInvoiceFileSelected}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={scanningPurchaseInvoice || confirmingPurchase}
                  onClick={handleOpenPurchaseRearCamera}
                  className="flex-1 sm:flex-none min-h-[46px] px-5 rounded-xl bg-[#1B4D9E] text-white hover:bg-[#153D7E] disabled:opacity-55 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition cursor-pointer"
                >
                  {scanningPurchaseInvoice ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Camera className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {scanningPurchaseInvoice ? str.processing : str.restScanInvoiceBtn}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={scanningPurchaseInvoice || confirmingPurchase}
                  onClick={() => purchaseFileInputRef.current?.click()}
                  className="min-h-[46px] px-4 rounded-xl bg-white border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] disabled:opacity-55 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>{str.restUploadInvoiceBtn}</span>
                </button>
              </div>
            </div>

            {/* ── REVIEW SCREEN BEFORE SAVING (Stock & P&L unchanged until confirmed) ── */}
            {pendingPurchaseReview && reviewSummary && (() => {
              const revDays = getDayNamesForIsoDate(pendingPurchaseReview.purchaseDate);
              const revDayText = lang === 'ar' ? revDays.dayAr : revDays.dayEn;
              const canEditReview = isAdminAccount && reviewEditMode;
              return (
                <div className="rounded-2xl bg-[#F8FBFF] border-2 border-[#1B4D9E] p-4 sm:p-5 space-y-4">
                  {/* Review Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-[#14346B]">
                        {str.restReviewTitle}
                      </h3>
                      <p className="text-xs text-[#4A6691] mt-0.5 leading-relaxed">
                        {str.restReviewSubtitle}
                      </p>
                    </div>
                    {isAdminAccount ? (
                      <button
                        type="button"
                        onClick={() => setReviewEditMode((v) => !v)}
                        className="min-h-[38px] px-3 rounded-xl border border-[#C4D7F2] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>
                          {reviewEditMode ? str.restFinishEditToggle : str.restManagerEditToggle}
                        </span>
                      </button>
                    ) : (
                      <div className="text-[11px] font-semibold text-[#4A6691] bg-white border border-[#DCE8F8] rounded-xl px-3 py-1.5">
                        {str.restReviewReadOnlyNote}
                      </div>
                    )}
                  </div>

                  {/* Duplicate Invoice Warning Banner */}
                  {reviewSummary.isDuplicate && (
                    <div className="rounded-xl bg-red-50 border-2 border-red-300 p-3.5 flex items-start gap-2.5 text-[#991B1B]">
                      <AlertTriangle className="w-5 h-5 text-[#C9332B] shrink-0 mt-0.5" />
                      <div className="space-y-0.5 text-xs sm:text-sm">
                        <div className="font-bold">{str.restDuplicateInvoiceTitle}</div>
                        <div>{str.restDuplicateInvoiceHint}</div>
                      </div>
                    </div>
                  )}

                  {/* Total Mismatch Warning Banner (Accounts for Tax & Discount) */}
                  {reviewSummary.hasTotalMismatch && (
                    <div className="rounded-xl bg-amber-50 border-2 border-amber-400 p-3.5 flex items-start gap-2.5 text-amber-950">
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs sm:text-sm flex-1">
                        <div className="font-bold text-amber-900">{str.restTotalMismatchTitle}</div>
                        <div>
                          {str.restTotalMismatchDetail}{' '}
                          <strong
                            lang="en"
                            dir="ltr"
                            className="font-num tabular-nums text-[#C9332B]"
                          >
                            {reviewSummary.totalDifference > 0 ? '+' : '-'}
                            {formatMoney(Math.abs(reviewSummary.totalDifference), lang)}
                          </strong>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
                          <span>
                            {str.restCalculatedTotalLabel}:{' '}
                            <strong lang="en" dir="ltr" className="font-num tabular-nums">
                              {formatMoney(reviewSummary.calculatedTotal, lang)}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>
                            {str.restPrintedTotalLabel}:{' '}
                            <strong lang="en" dir="ltr" className="font-num tabular-nums">
                              {formatMoney(reviewSummary.printedTotal ?? 0, lang)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Invoice Photo + Header Metadata */}
                  <div className="flex flex-col sm:flex-row items-start gap-4 rounded-xl bg-white border border-[#DCE8F8] p-3.5">
                    <button
                      type="button"
                      onClick={() => setPreviewInvoicePhotoUrl(pendingPurchaseReview.imageDataUrl)}
                      className="w-full sm:w-28 h-40 sm:h-32 rounded-xl overflow-hidden border border-[#C4D7F2] bg-[#0F1E3A] shrink-0 cursor-pointer hover:opacity-90 transition relative group"
                      title={str.restViewInvoicePhoto}
                    >
                      <img
                        src={pendingPurchaseReview.imageDataUrl}
                        alt={str.restInvoicePhotoLabel}
                        className="w-full h-full object-contain sm:object-cover"
                      />
                      <span className="absolute bottom-1.5 inset-x-1.5 rounded-lg bg-[#0B1933]/75 text-white text-[10px] font-bold py-1 px-2 inline-flex items-center justify-center gap-1">
                        <Eye className="w-3 h-3" />
                        <span>{str.restViewInvoicePhoto}</span>
                      </span>
                    </button>

                    <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <div className="text-[11px] font-semibold text-[#6E8AB3]">
                          {str.restSupplierLabel}
                        </div>
                        {canEditReview ? (
                          <input
                            type="text"
                            value={pendingPurchaseReview.supplierName}
                            onChange={(e) =>
                              setPendingPurchaseReview((prev) =>
                                prev ? { ...prev, supplierName: e.target.value } : prev,
                              )
                            }
                            className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-[#C4D7F2] text-sm font-bold text-[#14346B]"
                          />
                        ) : (
                          <div className="mt-0.5 text-sm sm:text-base font-bold text-[#14346B]">
                            {pendingPurchaseReview.supplierName}
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold text-[#6E8AB3]">
                          {str.restPurchaseDateLabel}
                        </div>
                        {canEditReview ? (
                          <input
                            type="date"
                            dir="ltr"
                            value={pendingPurchaseReview.purchaseDate}
                            onChange={(e) =>
                              setPendingPurchaseReview((prev) =>
                                prev ? { ...prev, purchaseDate: e.target.value } : prev,
                              )
                            }
                            className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-[#C4D7F2] text-sm font-bold font-num text-[#14346B]"
                          />
                        ) : (
                          <div className="mt-0.5 text-sm font-bold text-[#14346B] flex items-center gap-1.5 flex-wrap">
                            <Calendar className="w-3.5 h-3.5 text-[#1B4D9E]" />
                            {revDayText && <span>{revDayText}</span>}
                            <span>·</span>
                            <span lang="en" dir="ltr" className="font-num tabular-nums">
                              {toEnglishDigits(pendingPurchaseReview.purchaseDate)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold text-[#6E8AB3]">
                          {str.restInvoiceNumberShort}
                        </div>
                        {canEditReview ? (
                          <input
                            type="text"
                            dir="ltr"
                            value={pendingPurchaseReview.invoiceNumber}
                            onChange={(e) =>
                              setPendingPurchaseReview((prev) =>
                                prev ? { ...prev, invoiceNumber: e.target.value } : prev,
                              )
                            }
                            placeholder={str.restInvoiceNoPlaceholder}
                            className="mt-1 w-full min-h-[38px] px-2.5 rounded-lg border border-[#C4D7F2] text-sm font-bold font-num text-[#14346B]"
                          />
                        ) : (
                          <div
                            lang="en"
                            dir="ltr"
                            className="mt-0.5 text-sm font-bold font-num text-[#14346B]"
                          >
                            {pendingPurchaseReview.invoiceNumber || str.restNotSpecified}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Items List / Editable Rows (Manager Edit Mode Only) */}
                  <div className="rounded-xl bg-white border border-[#DCE8F8] overflow-hidden">
                    <div className="bg-[#F4F8FD] px-3.5 py-2 border-b border-[#DCE8F8] flex items-center justify-between text-xs font-bold text-[#4A6691]">
                      <span>
                        {str.colDescription} (
                        <span lang="en" dir="ltr" className="font-num tabular-nums">
                          {toEnglishDigits(String(pendingPurchaseReview.items.length))}
                        </span>
                        )
                      </span>
                      <span>
                        {str.colQty} × {str.restUnitCostLabel} = {str.colAmount}
                      </span>
                    </div>

                    <div className="divide-y divide-[#E6EFFA] px-3.5">
                      {pendingPurchaseReview.items.map((it) => {
                        const qtyN = Math.max(0, Number(toEnglishDigits(it.quantity)) || 0);
                        const costN = Math.max(0, Number(toEnglishDigits(it.unitCost)) || 0);
                        const lineTot = round2Client(qtyN * costN);
                        if (canEditReview) {
                          return (
                            <div
                              key={it.key}
                              className="py-2.5 grid grid-cols-12 gap-2 items-center text-xs"
                            >
                              <input
                                type="text"
                                value={it.nameAr}
                                onChange={(e) =>
                                  setPendingPurchaseReview((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((row) =>
                                            row.key === it.key
                                              ? { ...row, productId: null, nameAr: e.target.value }
                                              : row,
                                          ),
                                        }
                                      : prev,
                                  )
                                }
                                className="col-span-12 sm:col-span-4 min-h-[36px] px-2 rounded-lg border border-[#C4D7F2] font-semibold text-[#14346B]"
                              />
                              <select
                                value={it.unit}
                                onChange={(e) =>
                                  setPendingPurchaseReview((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((row) =>
                                            row.key === it.key
                                              ? { ...row, unit: e.target.value }
                                              : row,
                                          ),
                                        }
                                      : prev,
                                  )
                                }
                                className="col-span-4 sm:col-span-2 min-h-[36px] px-1.5 rounded-lg border border-[#C4D7F2] text-[#14346B]"
                              >
                                {PRODUCT_UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                step="any"
                                min="0.001"
                                dir="ltr"
                                value={it.quantity}
                                onChange={(e) =>
                                  setPendingPurchaseReview((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((row) =>
                                            row.key === it.key
                                              ? { ...row, quantity: e.target.value }
                                              : row,
                                          ),
                                        }
                                      : prev,
                                  )
                                }
                                className="col-span-3 sm:col-span-2 min-h-[36px] px-2 rounded-lg border border-[#C4D7F2] font-num text-[#14346B]"
                              />
                              <input
                                type="number"
                                step="any"
                                min="0"
                                dir="ltr"
                                value={it.unitCost}
                                onChange={(e) =>
                                  setPendingPurchaseReview((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((row) =>
                                            row.key === it.key
                                              ? { ...row, unitCost: e.target.value }
                                              : row,
                                          ),
                                        }
                                      : prev,
                                  )
                                }
                                className="col-span-3 sm:col-span-2 min-h-[36px] px-2 rounded-lg border border-[#C4D7F2] font-num text-[#14346B]"
                              />
                              <div className="col-span-2 flex items-center justify-end gap-1.5">
                                <span
                                  lang="en"
                                  dir="ltr"
                                  className="font-bold font-num tabular-nums text-[#14346B] hidden sm:inline"
                                >
                                  {formatShortMoney(lineTot, lang)}
                                </span>
                                {pendingPurchaseReview.items.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingPurchaseReview((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              items: prev.items.filter((row) => row.key !== it.key),
                                            }
                                          : prev,
                                      )
                                    }
                                    className="w-8 h-8 rounded-lg text-[#C9332B] hover:bg-red-50 flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={it.key}
                            className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                          >
                            <span className="font-semibold text-[#14346B]">{it.nameAr}</span>
                            <span
                              lang="en"
                              dir="ltr"
                              className="font-num tabular-nums text-[#4A6691] whitespace-nowrap"
                            >
                              {formatStockNumber(qtyN)} {it.unit} ×{' '}
                              {formatShortMoney(costN, lang)} ={' '}
                              <strong className="text-[#14346B]">
                                {formatMoney(lineTot, lang)}
                              </strong>
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {canEditReview && (
                      <div className="px-3.5 py-2 border-t border-[#E6EFFA] bg-[#F9FBFF]">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingPurchaseReview((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: [
                                      ...prev.items,
                                      {
                                        key: `add-${Date.now()}`,
                                        productId: null,
                                        nameAr: '',
                                        unit: 'حبة',
                                        quantity: '1',
                                        unitCost: '0',
                                      },
                                    ],
                                  }
                                : prev,
                            )
                          }
                          className="text-xs font-bold text-[#1B4D9E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{str.restAddPurchaseLine}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Financial Totals Summary (Subtotal, Tax, Discount, Calculated vs Printed Total) */}
                  <div className="rounded-xl bg-white border border-[#DCE8F8] p-3.5 space-y-2 text-xs sm:text-sm">
                    <div className="flex items-center justify-between text-[#4A6691]">
                      <span>{str.restItemsSubtotalLabel}</span>
                      <span lang="en" dir="ltr" className="font-bold font-num tabular-nums">
                        {formatMoney(reviewSummary.itemsSubtotal, lang)}
                      </span>
                    </div>

                    {(reviewSummary.taxNum > 0 || canEditReview) && (
                      <div className="flex items-center justify-between gap-3 text-[#4A6691]">
                        <span>{str.restTaxAmountLabel}</span>
                        {canEditReview ? (
                          <input
                            type="number"
                            step="any"
                            min="0"
                            dir="ltr"
                            value={pendingPurchaseReview.taxAmount}
                            onChange={(e) =>
                              setPendingPurchaseReview((prev) =>
                                prev ? { ...prev, taxAmount: e.target.value } : prev,
                              )
                            }
                            className="w-28 min-h-[34px] px-2.5 rounded-lg border border-[#C4D7F2] text-end font-bold font-num text-[#14346B]"
                          />
                        ) : (
                          <span lang="en" dir="ltr" className="font-bold font-num tabular-nums">
                            +{formatMoney(reviewSummary.taxNum, lang)}
                          </span>
                        )}
                      </div>
                    )}

                    {(reviewSummary.discountNum > 0 || canEditReview) && (
                      <div className="flex items-center justify-between gap-3 text-[#4A6691]">
                        <span>{str.restDiscountAmountLabel}</span>
                        {canEditReview ? (
                          <input
                            type="number"
                            step="any"
                            min="0"
                            dir="ltr"
                            value={pendingPurchaseReview.discountAmount}
                            onChange={(e) =>
                              setPendingPurchaseReview((prev) =>
                                prev ? { ...prev, discountAmount: e.target.value } : prev,
                              )
                            }
                            className="w-28 min-h-[34px] px-2.5 rounded-lg border border-[#C4D7F2] text-end font-bold font-num text-[#14346B]"
                          />
                        ) : (
                          <span
                            lang="en"
                            dir="ltr"
                            className="font-bold font-num tabular-nums text-emerald-700"
                          >
                            -{formatMoney(reviewSummary.discountNum, lang)}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="pt-2 border-t border-[#E6EFFA] flex items-center justify-between text-sm sm:text-base font-bold text-[#14346B]">
                      <span>{str.restCalculatedTotalLabel}</span>
                      <span
                        lang="en"
                        dir="ltr"
                        className="text-lg text-[#1B4D9E] font-num tabular-nums"
                      >
                        {formatMoney(reviewSummary.calculatedTotal, lang)}
                      </span>
                    </div>

                    {reviewSummary.printedTotal !== null && (
                      <div
                        className={`flex items-center justify-between text-xs sm:text-sm font-semibold ${
                          reviewSummary.hasTotalMismatch ? 'text-[#C9332B]' : 'text-emerald-700'
                        }`}
                      >
                        <span>{str.restPrintedTotalLabel}</span>
                        <span lang="en" dir="ltr" className="font-bold font-num tabular-nums">
                          {formatMoney(reviewSummary.printedTotal, lang)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Confirm & Save / Retake Photo Action Buttons */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={confirmingPurchase || reviewSummary.isDuplicate}
                      onClick={() => void handleConfirmSavePurchaseReview()}
                      className="flex-1 min-h-[48px] px-5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {confirmingPurchase ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {confirmingPurchase ? str.restSavingConfirmBtn : str.restConfirmSaveBtn}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={confirmingPurchase}
                      onClick={handleRetakePendingPurchase}
                      className="sm:w-auto min-h-[48px] px-5 rounded-xl bg-white border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] disabled:opacity-50 text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4 shrink-0" />
                      <span>{str.restRetakeInvoiceBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Confirmed & Saved Summary Banner (shown only after Confirm & Save) */}
            {!pendingPurchaseReview && lastScannedInvoice && (() => {
              const invDays = getDayNamesForIsoDate(lastScannedInvoice.purchaseDate);
              const invDayText = lang === 'ar' ? invDays.dayAr : invDays.dayEn;
              return (
                <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {lastScannedInvoice.invoiceImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewInvoicePhotoUrl(lastScannedInvoice.invoiceImageUrl)
                          }
                          className="w-16 h-20 rounded-xl overflow-hidden border border-emerald-300 bg-white shrink-0 cursor-pointer hover:opacity-90 transition"
                          title={str.restViewInvoicePhoto}
                        >
                          <img
                            src={lastScannedInvoice.invoiceImageUrl}
                            alt={str.restInvoicePhotoLabel}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{str.restScannedSuccessMsg}</span>
                        </div>
                        <div className="text-sm sm:text-base font-bold text-[#14346B]">
                          {lastScannedInvoice.supplierName}{' '}
                          <span
                            lang="en"
                            dir="ltr"
                            className="text-xs text-[#4A6691] font-num"
                          >
                            ({lastScannedInvoice.invoiceNumber})
                          </span>
                        </div>
                        <div className="text-xs text-[#4A6691] flex flex-wrap items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-[#1B4D9E]" />
                          {invDayText && <span className="font-bold text-[#14346B]">{invDayText}</span>}
                          <span>·</span>
                          <span lang="en" dir="ltr" className="font-num tabular-nums font-semibold">
                            {toEnglishDigits(lastScannedInvoice.purchaseDate)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      lang="en"
                      dir="ltr"
                      className="text-lg font-bold text-[#1B4D9E] font-num tabular-nums shrink-0"
                    >
                      {formatMoney(lastScannedInvoice.totalAmount, lang)}
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-emerald-200/80 divide-y divide-[#E6EFFA] px-3">
                    {lastScannedInvoice.items.map((it) => (
                      <div
                        key={it.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs sm:text-sm"
                      >
                        <span className="font-semibold text-[#14346B]">{it.productNameAr}</span>
                        <span
                          lang="en"
                          dir="ltr"
                          className="font-num tabular-nums text-[#4A6691] whitespace-nowrap"
                        >
                          +{formatStockNumber(it.quantity)} {it.unit} ×{' '}
                          {formatShortMoney(it.unitCost, lang)} ={' '}
                          <strong className="text-[#14346B]">
                            {formatMoney(it.lineTotal, lang)}
                          </strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </section>

          {/* Purchase Invoices & Retained Dish Sales Ledger Switcher */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-[#C4D7F2]">
                <button
                  type="button"
                  onClick={() => setPurchaseLedgerTab('purchases')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
                    purchaseLedgerTab === 'purchases'
                      ? 'bg-[#1B4D9E] text-white'
                      : 'text-[#4A6691] hover:text-[#14346B]'
                  }`}
                >
                  {str.restPurchasesHistoryTitle} (
                  <span lang="en" dir="ltr" className="font-num tabular-nums">
                    {toEnglishDigits(String(pnlStats.filteredPurchases.length))}
                  </span>
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setPurchaseLedgerTab('sales')}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
                    purchaseLedgerTab === 'sales'
                      ? 'bg-[#1B4D9E] text-white'
                      : 'text-[#4A6691] hover:text-[#14346B]'
                  }`}
                >
                  {str.restPnlSalesLedgerTab} (
                  <span lang="en" dir="ltr" className="font-num tabular-nums">
                    {toEnglishDigits(String(pnlStats.filteredSales.length))}
                  </span>
                  )
                </button>
              </div>
            </div>

            {purchaseLedgerTab === 'purchases' ? (
              pnlStats.filteredPurchases.length === 0 ? (
                <div className="rounded-2xl bg-white border border-[#C4D7F2] p-8 text-center text-sm text-[#4A6691]">
                  {str.restNoPurchasesYet}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pnlStats.filteredPurchases.map((inv) => {
                    const open = expandedInvoiceId === inv.id;
                    const invDays = getDayNamesForIsoDate(inv.purchaseDate);
                    const invDayText = lang === 'ar' ? invDays.dayAr : invDays.dayEn;
                    const invMismatch =
                      inv.printedTotal !== null &&
                      Math.abs(inv.printedTotal - inv.totalAmount) > 0.05;
                    return (
                      <div
                        key={inv.id}
                        className="rounded-2xl bg-white border border-[#C4D7F2] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedInvoiceId(open ? null : inv.id)}
                          className="w-full p-4 flex flex-wrap items-center justify-between gap-3 text-start hover:bg-[#F7FAFF] cursor-pointer"
                        >
                          <div>
                            <div className="text-sm font-bold text-[#14346B] flex items-center gap-2 flex-wrap">
                              <span>{inv.supplierName}</span>
                              <span
                                lang="en"
                                dir="ltr"
                                className="text-xs text-[#4A6691] font-num"
                              >
                                ({inv.invoiceNumber})
                              </span>
                              {inv.invoiceImageUrl && (
                                <span
                                  className="text-xs font-semibold text-[#1B4D9E] inline-flex items-center gap-1"
                                  title={str.restInvoicePhotoLabel}
                                >
                                  <ImageIcon className="w-3.5 h-3.5" />
                                </span>
                              )}
                              {invMismatch && (
                                <span
                                  className="text-xs font-bold text-amber-700 inline-flex items-center gap-1"
                                  title={str.restTotalMismatchTitle}
                                >
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#6E8AB3] mt-0.5 flex flex-wrap items-center gap-2">
                              <Calendar className="w-3.5 h-3.5" />
                              {invDayText && (
                                <>
                                  <span className="font-semibold text-[#14346B]">{invDayText}</span>
                                  <span>·</span>
                                </>
                              )}
                              <span lang="en" dir="ltr" className="font-num tabular-nums">
                                {toEnglishDigits(inv.purchaseDate)}
                              </span>
                              <span>·</span>
                              <span>{inv.createdByName}</span>
                              <span>·</span>
                              <span>
                                {toEnglishDigits(String(inv.items.length))} {str.colDescription}
                              </span>
                            </div>
                          </div>
                          <div
                            lang="en"
                            dir="ltr"
                            className="text-base font-bold text-[#1B4D9E] font-num tabular-nums"
                          >
                            {formatMoney(inv.totalAmount, lang)}
                          </div>
                        </button>

                        {open && (
                          <div className="border-t border-[#E6EFFA] px-4 py-3.5 bg-[#F9FBFF] space-y-3">
                            {inv.invoiceImageUrl && (
                              <div className="flex items-center gap-3 pb-2 border-b border-[#E6EFFA]">
                                <button
                                  type="button"
                                  onClick={() => setPreviewInvoicePhotoUrl(inv.invoiceImageUrl)}
                                  className="w-20 h-24 rounded-xl overflow-hidden border border-[#C4D7F2] bg-white shrink-0 cursor-pointer hover:opacity-90 transition"
                                >
                                  <img
                                    src={inv.invoiceImageUrl}
                                    alt={str.restInvoicePhotoLabel}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                                <div className="space-y-1">
                                  <div className="text-xs font-bold text-[#14346B]">
                                    {str.restInvoicePhotoLabel}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setPreviewInvoicePhotoUrl(inv.invoiceImageUrl)}
                                    className="min-h-[36px] px-3 rounded-lg border border-[#C4D7F2] bg-white text-xs font-bold text-[#1B4D9E] hover:bg-[#EBF3FC] inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>{str.restViewInvoicePhoto}</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {invMismatch && (
                              <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900 flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                <span>
                                  {str.restTotalMismatchTitle} ({str.restPrintedTotalLabel}:{' '}
                                  <strong lang="en" dir="ltr" className="font-num tabular-nums">
                                    {formatMoney(inv.printedTotal ?? 0, lang)}
                                  </strong>
                                  )
                                </span>
                              </div>
                            )}

                            <div className="divide-y divide-[#E6EFFA]">
                              {inv.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="py-2 flex items-center justify-between gap-2 text-xs sm:text-sm"
                                >
                                  <span className="font-semibold text-[#14346B]">
                                    {it.productNameAr}
                                  </span>
                                  <span
                                    lang="en"
                                    dir="ltr"
                                    className="font-num tabular-nums text-[#4A6691] whitespace-nowrap"
                                  >
                                    +{formatStockNumber(it.quantity)} {it.unit} ×{' '}
                                    {formatShortMoney(it.unitCost, lang)} ={' '}
                                    <strong className="text-[#14346B]">
                                      {formatMoney(it.lineTotal, lang)}
                                    </strong>
                                  </span>
                                </div>
                              ))}
                            </div>

                            {(inv.taxAmount > 0 || inv.discountAmount > 0) && (
                              <div className="pt-2 border-t border-[#E6EFFA] flex flex-wrap items-center gap-4 text-xs text-[#4A6691]">
                                {inv.taxAmount > 0 && (
                                  <span>
                                    {str.restTaxAmountLabel}:{' '}
                                    <strong lang="en" dir="ltr" className="font-num tabular-nums text-[#14346B]">
                                      +{formatMoney(inv.taxAmount, lang)}
                                    </strong>
                                  </span>
                                )}
                                {inv.discountAmount > 0 && (
                                  <span>
                                    {str.restDiscountAmountLabel}:{' '}
                                    <strong lang="en" dir="ltr" className="font-num tabular-nums text-emerald-700">
                                      -{formatMoney(inv.discountAmount, lang)}
                                    </strong>
                                  </span>
                                )}
                              </div>
                            )}

                            {inv.notes && (
                              <div className="text-xs text-[#4A6691] pt-1">{inv.notes}</div>
                            )}

                            {/* Manager-Only Edit & Delete Actions (Hidden from Employees) */}
                            {isAdminAccount && (
                              <div className="pt-2.5 border-t border-[#E6EFFA] flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditPurchaseInvoiceModal(inv)}
                                  className="min-h-[38px] px-3.5 rounded-xl border border-[#C4D7F2] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>{str.restManagerEditInvoiceBtn}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingPurchaseInvoice(inv)}
                                  className="min-h-[38px] px-3.5 rounded-xl border border-red-200 bg-white text-[#C9332B] hover:bg-red-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{str.restManagerDeleteInvoiceBtn}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : pnlStats.filteredSales.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#C4D7F2] p-8 text-center text-sm text-[#4A6691]">
                {str.restPnlNoSalesYet}
              </div>
            ) : (
              <div className="rounded-2xl bg-white border border-[#C4D7F2] divide-y divide-[#E6EFFA] overflow-hidden">
                {pnlStats.filteredSales.map((sale) => {
                  const dishTitle =
                    lang === 'en' && sale.dishNameEn ? sale.dishNameEn : sale.dishNameAr;
                  const dayDisplay = lang === 'ar' ? sale.saleDayAr : sale.saleDayEn;
                  return (
                    <div
                      key={sale.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F8FBFF]"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#14346B]">
                          {dishTitle}
                          {sale.quantity > 1 && (
                            <span
                              lang="en"
                              dir="ltr"
                              className="text-[#1B4D9E] font-num tabular-nums ms-1.5"
                            >
                              ×{toEnglishDigits(String(sale.quantity))}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#6E8AB3] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span lang="en" dir="ltr" className="font-num tabular-nums font-semibold">
                            #{toEnglishDigits(String(sale.orderNumber))}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{dayDisplay}</span>
                          <span aria-hidden="true">·</span>
                          <span lang="en" dir="ltr" className="font-num tabular-nums">
                            {toEnglishDigits(sale.saleDate)}
                          </span>
                          {sale.servedByName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{sale.servedByName}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div
                        lang="en"
                        dir="ltr"
                        className="text-base font-bold text-emerald-700 font-num tabular-nums whitespace-nowrap shrink-0"
                      >
                        +{formatMoney(sale.totalAmount, lang)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: AVAILABLE INVENTORY / PRODUCTS (المنتجات المتوفرة)            */}
      {/* ==================================================================== */}
      {subTab === 'inventory' && !guestMode && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#14346B]">
                {str.restInventoryTitle}
              </h2>
              <p className="text-xs text-[#4A6691] mt-0.5">{str.restInventorySubtitle}</p>
            </div>
            <button
              type="button"
              onClick={openAddProductModal}
              className="min-h-[44px] px-4 rounded-xl bg-[#1B4D9E] text-white text-xs sm:text-sm font-bold hover:bg-[#153D7E] transition inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{str.restAddProductBtn}</span>
            </button>
          </div>

          {products.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#C4D7F2] p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#EBF3FC] text-[#1B4D9E] flex items-center justify-center mx-auto">
                <Package className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-bold text-[#14346B]">
                  {str.restInventoryEmptyTitle}
                </h3>
                <p className="text-xs sm:text-sm text-[#4A6691]">{str.restInventoryEmptyDesc}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSubTab('purchases')}
                  className="min-h-[44px] px-4 rounded-xl bg-[#1B4D9E] text-white text-xs sm:text-sm font-bold hover:bg-[#153D7E] transition inline-flex items-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>{str.restInventoryGoScanBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={openAddProductModal}
                  className="min-h-[44px] px-4 rounded-xl border border-[#C4D7F2] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs sm:text-sm font-bold transition inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{str.restAddProductBtn}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-[#C4D7F2] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F4F8FD] border-b border-[#C4D7F2] text-xs font-bold text-[#4A6691]">
                    <tr>
                      <th className="py-3 px-4 text-start">{str.colDescription}</th>
                      <th className="py-3 px-4 text-start">{str.restCurrentStockLabel}</th>
                      <th className="py-3 px-4 text-start">{str.restMinAlertLabel}</th>
                      <th className="py-3 px-4 text-start">{str.restLastCostLabel}</th>
                      <th className="py-3 px-4 text-start">{str.statusCol}</th>
                      {isAdminAccount && (
                        <th className="py-3 px-4 text-end">{str.restActionsCol}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EFFA]">
                    {products.map((prod) => {
                      const isOut = prod.stockQty <= 0;
                      const isLow = !isOut && prod.stockQty <= prod.minStockAlert;
                      return (
                        <tr key={prod.id} className="hover:bg-[#F9FBFF]">
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#14346B]">{prod.nameAr}</div>
                            {prod.nameEn && (
                              <div className="text-xs text-[#6E8AB3]">{prod.nameEn}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-bold font-num" lang="en" dir="ltr">
                            <span className={isOut ? 'text-[#C9332B]' : 'text-[#14346B]'}>
                              {formatStockNumber(prod.stockQty)}
                            </span>{' '}
                            <span className="text-xs font-semibold text-[#4A6691]">
                              {prod.unit}
                            </span>
                          </td>
                          <td
                            className="py-3 px-4 text-xs text-[#4A6691] font-num"
                            lang="en"
                            dir="ltr"
                          >
                            {formatStockNumber(prod.minStockAlert)} {prod.unit}
                          </td>
                          <td
                            className="py-3 px-4 text-xs font-semibold text-[#14346B] font-num"
                            lang="en"
                            dir="ltr"
                          >
                            {formatMoney(prod.lastUnitCost, lang)}
                          </td>
                          <td className="py-3 px-4 text-xs font-bold">
                            <span
                              className={
                                isOut
                                  ? 'text-[#C9332B]'
                                  : isLow
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }
                            >
                              {isOut
                                ? str.restStockStatusOut
                                : isLow
                                  ? str.restStockStatusLow
                                  : str.restStockStatusOk}
                            </span>
                          </td>
                          {isAdminAccount && (
                            <td className="py-3 px-4 text-end">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditProductModal(prod)}
                                  className="min-h-[38px] px-3 rounded-lg border border-[#C4D7F2] text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>{str.editLabel}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingProduct(prod)}
                                  className="min-h-[38px] px-3 rounded-lg border border-red-200 text-[#C9332B] hover:bg-red-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{str.deleteLabel}</span>
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: ADD / EDIT MENU DISH WITH PHOTO & INGREDIENTS                 */}
      {/* ==================================================================== */}
      {dishModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-[#C4D7F2] shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-[#E6EFFA] px-5 py-4 flex items-center justify-between">
              <h3 className="text-base sm:text-lg font-bold text-[#14346B]">
                {editingDish ? str.restEditDishTitle : str.restAddDishBtn}
              </h3>
              <button
                type="button"
                onClick={() => setDishModalOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl text-[#4A6691] hover:bg-[#F4F8FD] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDish} className="p-5 space-y-4">
              {/* Vector Picker & Custom Photo Upload Section */}
              <div className="rounded-xl bg-[#F4F8FD] border border-[#DCE8F8] p-4 space-y-3.5">
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-28 h-28 rounded-2xl overflow-hidden border border-[#C4D7F2] bg-white shrink-0">
                    <DishImageFrame
                      src={dishImageUrl}
                      fallbackVectorUrl={getDefaultVectorForDish(
                        dishNameAr,
                        dishNameEn,
                        dishCategory,
                      )}
                      alt={dishNameAr || str.restDishPhoto}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="flex-1 space-y-2 text-center sm:text-start">
                    <div className="text-xs font-bold text-[#14346B]">{str.restDishPhoto}</div>
                    <p className="text-xs text-[#4A6691]">{str.restPhotoHint}</p>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoFileSelected}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingPhoto}
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#1B4D9E] text-white text-xs font-bold hover:bg-[#153D7E] transition inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {uploadingPhoto ? (
                          <ImageIcon className="w-4 h-4 animate-pulse" />
                        ) : (
                          <Camera className="w-4 h-4" />
                        )}
                        <span>{uploadingPhoto ? str.restUploadingPhoto : str.restUploadPhotoBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDishImageUrl(
                            getDefaultVectorForDish(dishNameAr, dishNameEn, dishCategory),
                          )
                        }
                        className="min-h-[40px] px-3 rounded-xl border border-[#C4D7F2] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs font-bold cursor-pointer"
                      >
                        {str.restUseDefaultVectorBtn}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#DCE8F8] space-y-2">
                  <div className="text-xs font-bold text-[#14346B]">
                    {str.restVectorLibraryTitle}
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-[210px] overflow-y-auto pe-1">
                    {DISH_VECTOR_OPTIONS.map((vec) => {
                      const active =
                        (dishImageUrl ||
                          getDefaultVectorForDish(dishNameAr, dishNameEn, dishCategory)) ===
                        vec.url;
                      return (
                        <button
                          key={vec.id}
                          type="button"
                          onClick={() => setDishImageUrl(vec.url)}
                          className={`rounded-xl p-1.5 border text-center transition cursor-pointer flex flex-col items-center gap-1 ${
                            active
                              ? 'border-[#1B4D9E] bg-[#EBF3FC] ring-2 ring-[#1B4D9E]/30'
                              : 'border-[#DCE8F8] bg-white hover:border-[#9AB8E3]'
                          }`}
                        >
                          <img
                            src={vec.url}
                            alt={localizeVectorLabel(vec, lang)}
                            className="w-12 h-12 rounded-lg object-cover"
                          />
                          <span className="text-[10px] font-bold text-[#14346B] leading-tight line-clamp-1">
                            {localizeVectorLabel(vec, lang)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Names, Category & Price */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restDishNameAr}
                  </label>
                  <input
                    type="text"
                    required
                    value={dishNameAr}
                    onChange={(e) => setDishNameAr(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restDishNameEn}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={dishNameEn}
                    onChange={(e) => setDishNameEn(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restDishCategory}
                  </label>
                  <select
                    value={dishCategory}
                    onChange={(e) => setDishCategory(e.target.value as RestaurantCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] bg-white text-sm font-semibold text-[#14346B]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {localizeRestaurantCategory(c, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restDishPrice}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.5"
                    required
                    lang="en"
                    dir="ltr"
                    value={dishPrice}
                    onChange={(e) => setDishPrice(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#14346B] font-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restDishDescAr}
                  </label>
                  <input
                    type="text"
                    value={dishDescAr}
                    onChange={(e) => setDishDescAr(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restDishDescEn}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={dishDescEn}
                    onChange={(e) => setDishDescEn(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm font-bold text-[#14346B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={dishIsAvailable}
                  onChange={(e) => setDishIsAvailable(e.target.checked)}
                  className="w-4 h-4 accent-[#1B4D9E]"
                />
                <span>{str.restAvailableLabel}</span>
              </label>

              {/* Recipe Ingredients Drawn from Available Stock */}
              <div className="rounded-xl border border-[#DCE8F8] p-4 space-y-3">
                <div>
                  <div className="text-xs font-bold text-[#14346B]">{str.restDishIngredients}</div>
                  <p className="text-[11px] text-[#4A6691] mt-0.5">{str.restDishIngredientsHint}</p>
                </div>

                {dishIngredients.map((row, idx) => {
                  const prod = products.find((p) => p.id === row.productId);
                  return (
                    <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <select
                        value={row.productId}
                        onChange={(e) => {
                          const pid = Number(e.target.value);
                          setDishIngredients((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, productId: pid } : r)),
                          );
                        }}
                        className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#C4D7F2] bg-white text-xs sm:text-sm font-semibold text-[#14346B]"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nameAr} ({p.unit})
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          lang="en"
                          dir="ltr"
                          value={row.quantityRequired}
                          onChange={(e) =>
                            setDishIngredients((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, quantityRequired: e.target.value } : r,
                              ),
                            )
                          }
                          placeholder={str.restQtyPerDish}
                          className="w-24 min-h-[42px] px-2.5 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#14346B] font-num"
                        />
                        <span className="text-xs text-[#4A6691] w-10">{prod?.unit ?? ''}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDishIngredients((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="min-h-[42px] min-w-[42px] rounded-xl border border-red-200 text-[#C9332B] hover:bg-red-50 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}

                <button
                  type="button"
                  disabled={products.length === 0}
                  onClick={() =>
                    setDishIngredients((prev) => [
                      ...prev,
                      { productId: products[0].id, quantityRequired: '1' },
                    ])
                  }
                  className="min-h-[40px] px-3.5 rounded-xl border border-dashed border-[#1B4D9E] text-[#1B4D9E] hover:bg-[#EBF3FC] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{str.restAddIngredientRow}</span>
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDishModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#4A6691] hover:bg-[#F4F8FD] cursor-pointer"
                >
                  {str.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingDish || uploadingPhoto}
                  className="min-h-[44px] px-5 rounded-xl bg-[#1B4D9E] text-white text-sm font-bold hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
                >
                  {savingDish ? str.saving : str.restSaveDishBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: QUICK EDIT DISH VECTOR / CUSTOM PHOTO                         */}
      {/* ==================================================================== */}
      {photoPickerDish && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-[#C4D7F2] shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-[#E6EFFA] px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-[#14346B] truncate">
                  {str.restEditDishPhotoTitle} —{' '}
                  {lang === 'en' && photoPickerDish.nameEn
                    ? photoPickerDish.nameEn
                    : photoPickerDish.nameAr}
                </h3>
                <p className="text-xs text-[#4A6691] mt-0.5">{str.restEditDishPhotoHint}</p>
              </div>
              <button
                type="button"
                disabled={uploadingCardDishId === photoPickerDish.id}
                onClick={() => setPhotoPickerDish(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl text-[#4A6691] hover:bg-[#F4F8FD] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Current Preview + Custom Upload */}
              <div className="rounded-xl bg-[#F4F8FD] border border-[#DCE8F8] p-4 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-24 h-24 rounded-2xl overflow-hidden border border-[#C4D7F2] bg-white shrink-0">
                  <DishImageFrame
                    src={photoPickerDish.imageUrl}
                    fallbackVectorUrl={getDefaultVectorForDish(
                      photoPickerDish.nameAr,
                      photoPickerDish.nameEn,
                      photoPickerDish.category,
                    )}
                    alt={photoPickerDish.nameAr}
                    className="w-full h-full"
                  />
                </div>
                <div className="flex-1 text-center sm:text-start space-y-2">
                  <div className="text-xs font-bold text-[#14346B]">
                    {str.restCustomPhotoTitle}
                  </div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      disabled={uploadingCardDishId === photoPickerDish.id}
                      onClick={() => triggerQuickCardPhoto(photoPickerDish.id)}
                      className="min-h-[42px] px-4 rounded-xl bg-[#1B4D9E] text-white text-xs font-bold hover:bg-[#153D7E] disabled:opacity-50 transition inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {uploadingCardDishId === photoPickerDish.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Camera className="w-4 h-4" />
                      )}
                      <span>
                        {uploadingCardDishId === photoPickerDish.id
                          ? str.restUploadingPhoto
                          : str.restUploadPhotoBtn}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={uploadingCardDishId === photoPickerDish.id}
                      onClick={() =>
                        void handleSelectQuickVector(
                          photoPickerDish.id,
                          getDefaultVectorForDish(
                            photoPickerDish.nameAr,
                            photoPickerDish.nameEn,
                            photoPickerDish.category,
                          ),
                        )
                      }
                      className="min-h-[42px] px-3.5 rounded-xl border border-[#C4D7F2] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] disabled:opacity-50 text-xs font-bold cursor-pointer"
                    >
                      {str.restUseDefaultVectorBtn}
                    </button>
                  </div>
                </div>
              </div>

              {/* Vector Gallery Grid */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#14346B]">{str.restVectorLibraryTitle}</div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {DISH_VECTOR_OPTIONS.map((vec) => {
                    const currentUrl =
                      photoPickerDish.imageUrl ||
                      getDefaultVectorForDish(
                        photoPickerDish.nameAr,
                        photoPickerDish.nameEn,
                        photoPickerDish.category,
                      );
                    const active = currentUrl === vec.url;
                    return (
                      <button
                        key={vec.id}
                        type="button"
                        disabled={uploadingCardDishId === photoPickerDish.id}
                        onClick={() => void handleSelectQuickVector(photoPickerDish.id, vec.url)}
                        className={`rounded-xl p-2 border text-center transition cursor-pointer flex flex-col items-center gap-1.5 disabled:opacity-50 ${
                          active
                            ? 'border-[#1B4D9E] bg-[#EBF3FC] ring-2 ring-[#1B4D9E]/30'
                            : 'border-[#DCE8F8] bg-white hover:border-[#9AB8E3] hover:bg-[#F8FBFF]'
                        }`}
                      >
                        <img
                          src={vec.url}
                          alt={localizeVectorLabel(vec, lang)}
                          className="w-14 h-14 rounded-lg object-cover"
                        />
                        <span className="text-[11px] font-bold text-[#14346B] leading-tight line-clamp-1">
                          {localizeVectorLabel(vec, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: ADD / EDIT PRODUCT                                            */}
      {/* ==================================================================== */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#C4D7F2] shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#14346B]">
                {editingProduct ? str.restEditStockTitle : str.restAddProductBtn}
              </h3>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl text-[#4A6691] hover:bg-[#F4F8FD] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#14346B] mb-1">
                  {str.restProductNameAr}
                </label>
                <input
                  type="text"
                  required
                  value={prodNameAr}
                  onChange={(e) => setProdNameAr(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#14346B] mb-1">
                  {str.restProductNameEn}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={prodNameEn}
                  onChange={(e) => setProdNameEn(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restUnitLabel}
                  </label>
                  <select
                    value={prodUnit}
                    onChange={(e) => setProdUnit(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] bg-white text-sm font-semibold text-[#14346B]"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restCurrentStockLabel}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    lang="en"
                    dir="ltr"
                    value={prodStock}
                    onChange={(e) => setProdStock(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#14346B] font-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restMinAlertLabel}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    lang="en"
                    dir="ltr"
                    value={prodMinAlert}
                    onChange={(e) => setProdMinAlert(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#14346B] font-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restLastCostLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    lang="en"
                    dir="ltr"
                    value={prodLastCost}
                    onChange={(e) => setProdLastCost(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#14346B] font-num"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#4A6691] cursor-pointer"
                >
                  {str.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="min-h-[44px] px-5 rounded-xl bg-[#1B4D9E] text-white text-sm font-bold hover:bg-[#153D7E] disabled:opacity-50 cursor-pointer"
                >
                  {savingProduct ? str.saving : str.saveChanges}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: CONFIRM DELETE PRODUCT (Manager Only)                         */}
      {/* ==================================================================== */}
      {deletingProduct && isAdminAccount && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#C4D7F2] p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-[#14346B]">{str.restDeleteProductTitle}</h3>
            <p className="text-sm text-[#4A6691]">
              <strong className="text-[#14346B]">{deletingProduct.nameAr}</strong> —{' '}
              {str.restDeleteProductDesc}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingProductBusy}
                onClick={() => setDeletingProduct(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#4A6691] hover:bg-[#F4F8FD] cursor-pointer"
              >
                {str.cancel}
              </button>
              <button
                type="button"
                disabled={deletingProductBusy}
                onClick={() => void handleConfirmDeleteProduct()}
                className="min-h-[42px] px-4 rounded-xl bg-[#C9332B] text-white text-sm font-bold hover:bg-red-700 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {deletingProductBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>{str.deleteLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: CONFIRM DELETE DISH                                           */}
      {/* ==================================================================== */}
      {deletingDish && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#C4D7F2] p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-[#14346B]">{str.restDeleteDishTitle}</h3>
            <p className="text-sm text-[#4A6691]">
              {deletingDish.nameAr} — {str.restDeleteDishDesc}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingDish(null)}
                className="min-h-[44px] px-4 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#4A6691] cursor-pointer"
              >
                {str.cancel}
              </button>
              <button
                type="button"
                disabled={savingDish}
                onClick={() => void handleConfirmDeleteDish()}
                className="min-h-[44px] px-5 rounded-xl bg-[#C9332B] text-white text-sm font-bold hover:bg-red-700 cursor-pointer"
              >
                {str.yesDelete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: GUEST ORDER CONFIRMATION (ينقل الطلب إلى تقديم وإرسال طبق)   */}
      {/* ==================================================================== */}
      {orderModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white border-2 border-[#1B4D9E] shadow-xl overflow-hidden my-auto">
            <div className="bg-[#1B4D9E] text-white px-5 py-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-bold">{str.restOrderModalTitle}</h3>
                <p className="text-xs text-blue-100 mt-0.5">{str.restOrderModalSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setOrderModalOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl text-blue-100 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitGuestOrder} className="p-5 space-y-4">
              {/* Ordered Items List */}
              <div className="space-y-2 max-h-[240px] overflow-y-auto pe-1">
                {cartEntries.map(({ dish, quantity, subtotal }) => {
                  const title = lang === 'en' && dish.nameEn ? dish.nameEn : dish.nameAr;
                  return (
                    <div
                      key={dish.id}
                      className="rounded-xl border border-[#DCE8F8] bg-[#FAFCFF] p-2.5 flex items-center gap-3"
                    >
                      <div className="w-14 h-12 rounded-lg overflow-hidden shrink-0">
                        <DishImageFrame
                          src={dish.imageUrl}
                          fallbackVectorUrl={getDefaultVectorForDish(
                            dish.nameAr,
                            dish.nameEn,
                            dish.category,
                          )}
                          alt={title}
                          className="w-full h-full"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold text-[#14346B] truncate">{title}</div>
                        <div lang="en" dir="ltr" className="text-xs font-bold text-[#1B4D9E] font-num">
                          {formatShortMoney(subtotal, lang)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setCartQty(dish.id, quantity - 1)}
                          className="min-h-[32px] min-w-[32px] rounded-lg border border-[#C4D7F2] bg-white text-[#1B4D9E] hover:bg-[#EBF3FC] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span
                          lang="en"
                          dir="ltr"
                          className="min-w-[24px] text-center text-sm font-bold text-[#14346B] font-num"
                        >
                          {toEnglishDigits(String(quantity))}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCartQty(dish.id, quantity + 1)}
                          className="min-h-[32px] min-w-[32px] rounded-lg bg-[#1B4D9E] text-white hover:bg-[#153D7E] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Room / Guest / Notes */}
              <div className="space-y-2.5">
                <label className="block text-xs font-bold text-[#14346B]">
                  {str.restRoomGuestLabel}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={orderRoom}
                    onChange={(e) => setOrderRoom(e.target.value)}
                    placeholder={str.restRoomPlaceholder}
                    className="min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                  />
                  <input
                    type="text"
                    value={orderGuest}
                    onChange={(e) => setOrderGuest(e.target.value)}
                    placeholder={str.restGuestNamePlaceholder}
                    className="min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                  />
                </div>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder={str.noteLabel}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                />
              </div>

              {/* Grand Total */}
              <div className="rounded-xl bg-[#F4F8FD] border border-[#DCE8F8] px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-bold text-[#14346B]">{str.restTotalLabel}</span>
                <span lang="en" dir="ltr" className="text-lg font-bold text-[#1B4D9E] font-num">
                  {formatMoney(cartTotalAmount, lang)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOrderModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#C4D7F2] text-sm font-bold text-[#4A6691] hover:bg-[#F4F8FD] cursor-pointer"
                >
                  {str.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingGuestOrder || cartEntries.length === 0}
                  className="min-h-[44px] px-5 rounded-xl bg-[#1B4D9E] text-white text-sm font-bold hover:bg-[#153D7E] disabled:opacity-45 transition inline-flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{submittingGuestOrder ? str.restSubmittingOrder : str.restSubmitOrderBtn}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: LIVE CAMERA-ONLY CAPTURE -> AUTO-SAVE & SEND BREAKFAST CARD   */}
      {/* ==================================================================== */}
      <CameraCaptureModal
        lang={lang}
        open={cameraOrderTarget !== null}
        dishLabel={cameraOrderTarget?.dishLabel}
        confirmLabel={str.restExecConfirmPhotoSaveBtn}
        onClose={() => setCameraOrderTarget(null)}
        onCapture={(jpegDataUrl) => void handleLivePhotoCapturedAndServe(jpegDataUrl)}
      />

      {/* Live Camera Modal for Purchase Invoice Capture & Auto-OCR */}
      <CameraCaptureModal
        lang={lang}
        open={purchaseCameraOpen}
        title={str.restScanInvoiceTitle}
        note={str.restScanCameraNote}
        confirmLabel={str.restScanConfirmBtn}
        maxDim={1200}
        targetBytes={240_000}
        onClose={() => setPurchaseCameraOpen(false)}
        onCapture={(dataUrl) => {
          setPurchaseCameraOpen(false);
          void handleScanPurchaseInvoiceDataUrl(dataUrl);
        }}
      />

      {/* Full-size In-App Purchase Invoice Photo Lightbox */}
      {previewInvoicePhotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1933]/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={str.restInvoicePhotoLabel}
          onClick={() => setPreviewInvoicePhotoUrl(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white border-2 border-[#1B4D9E] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1B4D9E] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-sm sm:text-base font-bold">
                <Receipt className="w-4 h-4 shrink-0" />
                <span>{str.restInvoicePhotoLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoicePhotoUrl(null)}
                aria-label={str.close}
                className="min-h-[36px] min-w-[36px] rounded-xl text-blue-100 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-[#0F1E3A] overflow-auto flex items-center justify-center">
              <img
                src={previewInvoicePhotoUrl}
                alt={str.restInvoicePhotoLabel}
                className="max-h-[78vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: MANAGER-ONLY EDIT PURCHASE INVOICE                            */}
      {/* ==================================================================== */}
      {isAdminAccount && editingPurchaseInvoice && editInvoiceSummary && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1933]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={str.restEditInvoiceModalTitle}
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white border-2 border-[#1B4D9E] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
            <div className="bg-[#1B4D9E] text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-sm sm:text-base font-bold">
                <Edit3 className="w-4 h-4 shrink-0" />
                <span>{str.restEditInvoiceModalTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditingPurchaseInvoice(null)}
                aria-label={str.close}
                className="min-h-[36px] min-w-[36px] rounded-xl text-blue-100 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveEditedPurchaseInvoice(e)}
              className="p-4 sm:p-5 space-y-4 overflow-y-auto"
            >
              {editInvoiceSummary.isDuplicate && (
                <div className="rounded-xl bg-red-50 border border-red-300 p-3 text-xs text-[#991B1B] flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-[#C9332B] shrink-0" />
                  <span>{str.restDuplicateInvoiceHint}</span>
                </div>
              )}

              {editInvoiceSummary.hasTotalMismatch && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">{str.restTotalMismatchTitle}</div>
                    <div>
                      {str.restTotalMismatchDetail}{' '}
                      <strong lang="en" dir="ltr" className="font-num tabular-nums text-[#C9332B]">
                        {editInvoiceSummary.totalDifference > 0 ? '+' : '-'}
                        {formatMoney(Math.abs(editInvoiceSummary.totalDifference), lang)}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restSupplierLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={editInvSupplier}
                    onChange={(e) => setEditInvSupplier(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restInvoiceNumberShort}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={editInvNumber}
                    onChange={(e) => setEditInvNumber(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#C4D7F2] text-sm font-num text-[#14346B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restPurchaseDateLabel}
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    required
                    value={editInvDate}
                    onChange={(e) => setEditInvDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#C4D7F2] text-sm font-num text-[#14346B]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#14346B]">
                  <span>{str.colDescription}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditInvLines((prev) => [
                        ...prev,
                        {
                          key: `edit-add-${Date.now()}`,
                          productId: null,
                          nameAr: '',
                          unit: 'حبة',
                          quantity: '1',
                          unitCost: '0',
                        },
                      ])
                    }
                    className="text-[#1B4D9E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{str.restAddPurchaseLine}</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {editInvLines.map((line) => (
                    <div
                      key={line.key}
                      className="grid grid-cols-12 gap-2 items-center bg-[#F4F8FD] p-2 rounded-xl border border-[#DCE8F8]"
                    >
                      <input
                        type="text"
                        required
                        value={line.nameAr}
                        onChange={(e) =>
                          setEditInvLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key
                                ? { ...row, productId: null, nameAr: e.target.value }
                                : row,
                            ),
                          )
                        }
                        placeholder={str.restNewItemPlaceholder}
                        className="col-span-12 sm:col-span-4 min-h-[38px] px-2.5 rounded-lg border border-[#C4D7F2] bg-white text-xs font-semibold text-[#14346B]"
                      />
                      <select
                        value={line.unit}
                        onChange={(e) =>
                          setEditInvLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key ? { ...row, unit: e.target.value } : row,
                            ),
                          )
                        }
                        className="col-span-4 sm:col-span-2 min-h-[38px] px-2 rounded-lg border border-[#C4D7F2] bg-white text-xs text-[#14346B]"
                      >
                        {PRODUCT_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        dir="ltr"
                        required
                        value={line.quantity}
                        onChange={(e) =>
                          setEditInvLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key ? { ...row, quantity: e.target.value } : row,
                            ),
                          )
                        }
                        className="col-span-3 sm:col-span-2 min-h-[38px] px-2 rounded-lg border border-[#C4D7F2] bg-white text-xs font-num text-[#14346B]"
                      />
                      <input
                        type="number"
                        step="any"
                        min="0"
                        dir="ltr"
                        required
                        value={line.unitCost}
                        onChange={(e) =>
                          setEditInvLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key ? { ...row, unitCost: e.target.value } : row,
                            ),
                          )
                        }
                        className="col-span-3 sm:col-span-3 min-h-[38px] px-2 rounded-lg border border-[#C4D7F2] bg-white text-xs font-num text-[#14346B]"
                      />
                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        {editInvLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditInvLines((prev) => prev.filter((row) => row.key !== line.key))
                            }
                            className="w-8 h-8 rounded-lg text-[#C9332B] hover:bg-red-50 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restTaxAmountLabel}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    dir="ltr"
                    value={editInvTax}
                    onChange={(e) => setEditInvTax(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#C4D7F2] text-sm font-num text-[#14346B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#14346B] mb-1">
                    {str.restDiscountAmountLabel}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    dir="ltr"
                    value={editInvDiscount}
                    onChange={(e) => setEditInvDiscount(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#C4D7F2] text-sm font-num text-[#14346B]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1 rounded-xl bg-[#F4F8FD] border border-[#DCE8F8] px-3 py-2 flex flex-col justify-center">
                  <span className="text-[11px] font-semibold text-[#4A6691]">
                    {str.restCalculatedTotalLabel}
                  </span>
                  <span
                    lang="en"
                    dir="ltr"
                    className="text-base font-bold text-[#1B4D9E] font-num tabular-nums"
                  >
                    {formatMoney(editInvoiceSummary.calculatedTotal, lang)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#14346B] mb-1">
                  {str.noteLabel}
                </label>
                <input
                  type="text"
                  value={editInvNotes}
                  onChange={(e) => setEditInvNotes(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#C4D7F2] text-sm text-[#14346B]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6EFFA]">
                <button
                  type="button"
                  disabled={savingEditInvoice}
                  onClick={() => setEditingPurchaseInvoice(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#C4D7F2] text-[#4A6691] hover:bg-[#F4F8FD] text-sm font-bold cursor-pointer"
                >
                  {str.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingEditInvoice || editInvoiceSummary.isDuplicate}
                  className="min-h-[44px] px-5 rounded-xl bg-[#1B4D9E] text-white hover:bg-[#153D7E] disabled:opacity-45 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  {savingEditInvoice && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{str.saveChanges}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: MANAGER-ONLY DELETE PURCHASE INVOICE CONFIRMATION             */}
      {/* ==================================================================== */}
      {isAdminAccount && deletingPurchaseInvoice && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1933]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={str.restDeleteInvoiceModalTitle}
        >
          <div className="w-full max-w-md rounded-2xl bg-white border-2 border-red-300 overflow-hidden shadow-2xl">
            <div className="bg-[#C9332B] text-white px-4 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm sm:text-base font-bold">
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{str.restDeleteInvoiceModalTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setDeletingPurchaseInvoice(null)}
                aria-label={str.close}
                className="min-h-[34px] min-w-[34px] rounded-lg text-red-100 hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-[#14346B] leading-relaxed">
                {str.restDeleteInvoiceModalDesc}
              </p>
              <div className="rounded-xl bg-red-50/70 border border-red-200 p-3 text-xs space-y-1 text-[#14346B]">
                <div className="font-bold">
                  {deletingPurchaseInvoice.supplierName}{' '}
                  <span lang="en" dir="ltr" className="font-num text-[#4A6691]">
                    ({deletingPurchaseInvoice.invoiceNumber})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span lang="en" dir="ltr" className="font-num">
                    {toEnglishDigits(deletingPurchaseInvoice.purchaseDate)}
                  </span>
                  <strong lang="en" dir="ltr" className="font-num text-[#C9332B]">
                    {formatMoney(deletingPurchaseInvoice.totalAmount, lang)}
                  </strong>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingPurchaseBusy}
                  onClick={() => setDeletingPurchaseInvoice(null)}
                  className="min-h-[42px] px-4 rounded-xl border border-[#C4D7F2] text-[#4A6691] hover:bg-[#F4F8FD] text-sm font-bold cursor-pointer"
                >
                  {str.cancel}
                </button>
                <button
                  type="button"
                  disabled={deletingPurchaseBusy}
                  onClick={() => void handleConfirmDeletePurchaseInvoice()}
                  className="min-h-[42px] px-5 rounded-xl bg-[#C9332B] text-white hover:bg-red-700 disabled:opacity-50 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  {deletingPurchaseBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{str.restManagerDeleteInvoiceBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: POST-SERVE WHATSAPP BREAKFAST CARD (صورة العامل الحديثة فقط)  */}
      {/* ==================================================================== */}
      {dispatchWaOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1933]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={str.restWaModalTitle}
        >
          {(() => {
            const waText = buildServedDishWhatsAppText(dispatchWaOrder, hotelName);
            const waHref = `https://wa.me/?text=${encodeURIComponent(waText)}`;
            const dishTitle =
              lang === 'en' && dispatchWaOrder.dishNameEn
                ? dispatchWaOrder.dishNameEn
                : dispatchWaOrder.dishNameAr;
            const dayDisplay =
              lang === 'ar' ? dispatchWaOrder.servedDayAr : dispatchWaOrder.servedDayEn;
            const menuMatch = menuItems.find((m) => m.id === dispatchWaOrder.menuItemId);
            const freshPhotoUrl = isFreshKitchenPhotoUrl(
              dispatchWaOrder.dishImageUrl,
              menuMatch?.imageUrl,
            )
              ? dispatchWaOrder.dishImageUrl
              : null;

            return (
              <div className="w-full max-w-lg rounded-2xl bg-white border-2 border-[#1B4D9E] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
                {/* Header */}
                <div className="bg-emerald-600 text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MessageCircle className="w-5 h-5 shrink-0" />
                    <h3 className="text-sm sm:text-base font-bold truncate">
                      {str.restWaModalTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDispatchWaOrder(null)}
                    aria-label={str.close}
                    className="min-h-[36px] min-w-[36px] rounded-xl text-emerald-100 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Body */}
                <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
                  {/* Fresh Worker Camera Photo ONLY + Meal Summary */}
                  <div className="rounded-xl bg-[#F4F8FD] border border-[#C4D7F2] overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-white border-b border-[#E2ECF9] flex items-baseline justify-between gap-3">
                      <div className="text-base font-bold text-[#14346B] truncate">
                        {dishTitle}
                        {dispatchWaOrder.quantity > 1 && (
                          <span lang="en" dir="ltr" className="text-[#1B4D9E] font-num ms-1">
                            ×{toEnglishDigits(String(dispatchWaOrder.quantity))}
                          </span>
                        )}
                      </div>
                      <div
                        lang="en"
                        dir="ltr"
                        className="text-base font-bold text-[#1B4D9E] font-num tabular-nums whitespace-nowrap shrink-0"
                      >
                        {formatMoney(dispatchWaOrder.totalAmount, lang)}
                      </div>
                    </div>

                    {freshPhotoUrl ? (
                      <div className="relative aspect-[16/9] w-full bg-[#0F1E3A]">
                        <img
                          src={freshPhotoUrl}
                          alt={dishTitle}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="py-6 text-center text-xs font-semibold text-[#6E8AB3]">
                        {str.restNoFreshPhotoLabel}
                      </div>
                    )}

                    <div className="px-3.5 py-2.5 text-xs text-[#4A6691] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        {str.restDayLabel}:{' '}
                        <strong className="text-[#14346B]">{dayDisplay}</strong>
                      </span>
                      <span aria-hidden="true" className="text-[#9AB1D1]">
                        ·
                      </span>
                      <span>
                        {str.restDateLabel}:{' '}
                        <strong lang="en" dir="ltr" className="font-num tabular-nums text-[#14346B]">
                          {toEnglishDigits(dispatchWaOrder.servedDate)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* WhatsApp Message Preview (Arabic) */}
                  <pre
                    dir="rtl"
                    className="rounded-xl bg-[#FAFCFF] border border-[#DCE8F8] p-3 text-xs sm:text-sm text-[#14346B] whitespace-pre-wrap font-sans leading-relaxed"
                  >
                    {waText}
                  </pre>

                  {/* Primary Actions: Share Photo Card to WhatsApp + Direct WhatsApp Link */}
                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      disabled={sharingOrderId === dispatchWaOrder.id}
                      onClick={() => void handleShareDishCard(dispatchWaOrder)}
                      className="w-full min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      <Share2 className="w-5 h-5 shrink-0" />
                      <span>{str.restShareBreakfastCardBtn}</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setDispatchWaOrder(null)}
                        className="min-h-[44px] px-3 rounded-xl bg-[#1B4D9E] hover:bg-[#153D7E] text-white text-xs font-bold transition inline-flex items-center justify-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>{str.restWaOpenBtn}</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => setDispatchWaOrder(null)}
                        className="min-h-[44px] px-3 rounded-xl border border-[#C4D7F2] text-[#4A6691] hover:bg-[#F4F8FD] text-xs font-bold transition cursor-pointer"
                      >
                        {str.close}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
