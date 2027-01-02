import type { BatchStatus, RestaurantCategory } from '../types';
import { toEnglishDigits } from './format';

export type AppLang = 'ar' | 'en' | 'hi';

export const LANG_STORAGE_KEY = 'fakhr_yanbu_lang';

export function isRTL(lang: AppLang): boolean {
  return lang === 'ar';
}

export function getStoredLang(): AppLang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'hi' || saved === 'ar') return saved;
  } catch {
    // ignore
  }
  return 'ar';
}

export function storeLang(lang: AppLang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore
  }
}

// Hindi translations for the standard hotel linen items (keyed by Arabic or normalized English name)
const ITEM_HI_BY_EN: Record<string, string> = {
  'pillow': 'तकिया',
  'waterproof pillow': 'वाटरप्रूफ तकिया कवर',
  'pillowslip': 'तकिया कवर',
  'bed protector': 'बेड प्रोटेक्टर',
  'big duvet cover': 'बड़ा डुवेट कवर',
  'small duvet cover': 'छोटा डुवेट कवर',
  'big bed sheet': 'बड़ी चादर',
  'small bed sheet': 'छोटी चादर',
  'big towel': 'बड़ा तौलिया',
  'mid towel': 'मध्यम तौलिया',
  'small towel': 'छोटा तौलिया',
  'duvet': 'डुवेट (रज़ाई)',
  'blanket': 'कंबल',
  'curtains': 'पर्दे',
  'big dinner table': 'बड़ा मेज़पोश',
};

const ITEM_HI_BY_AR: Record<string, string> = {
  'مخدة': 'तकिया',
  'واقي مخدة': 'वाटरप्रूफ तकिया कवर',
  'كيس مخدة': 'तकिया कवर',
  'واقي سرير': 'बेड प्रोटेक्टर',
  'كيس لحاف كبير': 'बड़ा डुवेट कवर',
  'كيس لحاف صغير': 'छोटा डुवेट कवर',
  'شرشف كبير': 'बड़ी चादर',
  'شرشف صغير': 'छोटी चादर',
  'منشفة كبيرة': 'बड़ा तौलिया',
  'منشفة وسط': 'मध्यम तौलिया',
  'منشفة صغيرة': 'छोटा तौलिया',
  'لحاف': 'डुवेट (रज़ाई)',
  'بطانية': 'कंबल',
  'ستارة': 'पर्दे',
  'مفرش سفرة كبير': 'बड़ा मेज़पोश',
};

const HOTEL_NAME_MAP: Record<string, { en: string; hi: string }> = {
  'فندق فخر ينبع': { en: 'Fakhr Yanbu Hotel', hi: 'फखर यानबू होटल' },
  'فخر 1': { en: 'Fakhr 1', hi: 'फखर 1' },
  'فخر 2': { en: 'Fakhr 2', hi: 'फखर 2' },
  'فخر 3': { en: 'Fakhr 3', hi: 'फखर 3' },
  'فخر 5': { en: 'Fakhr 5', hi: 'फखर 5' },
  'تيم': { en: 'Taim', hi: 'तैम' },
};

const LAUNDRY_NAME_MAP: Record<string, { en: string; hi: string }> = {
  'مغسلة وصايف': { en: 'Wasaif Laundry', hi: 'वसाइफ लॉन्ड्री' },
  'مغسلة الأحلام (محمد النزاوي)': { en: 'Al-Ahlam Laundry', hi: 'अल-अहलाम लॉन्ड्री' },
  'إتقان الرياض': { en: 'Itqan Al-Riyadh', hi: 'इतक़ान अल-रियाद' },
};

const ADDRESS_MAP: Record<string, { en: string; hi: string }> = {
  'ينبع - طريق الشاحنات': { en: 'Yanbu - Trucks Road', hi: 'यानबू - ट्रक रोड' },
  'ينبع البحر': { en: 'Yanbu Al-Bahr', hi: 'यानबू अल-बहर' },
  'الفرع الرئيسي': { en: 'Main Branch', hi: 'मुख्य शाखा' },
  'ينبع': { en: 'Yanbu', hi: 'यानबू' },
};

export function localizeItemName(nameAr: string, nameEn: string, lang: AppLang): string {
  if (lang === 'ar') return toEnglishDigits(nameAr);
  if (lang === 'en') return toEnglishDigits(nameEn || nameAr);
  const byAr = ITEM_HI_BY_AR[nameAr.trim()];
  if (byAr) return toEnglishDigits(byAr);
  const byEn = ITEM_HI_BY_EN[nameEn.trim().toLowerCase()];
  if (byEn) return toEnglishDigits(byEn);
  return toEnglishDigits(nameEn || nameAr);
}

export function localizeHotelName(name: string, lang: AppLang): string {
  const normalized = toEnglishDigits(name);
  if (lang === 'ar') return normalized;
  const hit = HOTEL_NAME_MAP[normalized.trim()];
  if (hit) return toEnglishDigits(hit[lang]);
  return normalized;
}

export function localizeLaundryName(name: string | null | undefined, lang: AppLang): string {
  if (!name) return '';
  const normalized = toEnglishDigits(name);
  if (lang === 'ar') return normalized;
  const hit = LAUNDRY_NAME_MAP[normalized.trim()];
  if (hit) return toEnglishDigits(hit[lang]);
  return normalized;
}

export function localizeAddress(address: string | null | undefined, lang: AppLang): string {
  if (!address) return '';
  const normalized = toEnglishDigits(address);
  if (lang === 'ar') return normalized;
  const hit = ADDRESS_MAP[normalized.trim()];
  if (hit) return toEnglishDigits(hit[lang]);
  return normalized;
}

export function localizeStatus(status: BatchStatus, lang: AppLang): string {
  if (lang === 'ar') {
    if (status === 'in_laundry') return 'في المغسلة';
    if (status === 'partially_received') return 'مستلم جزئيًا';
    if (status === 'fully_received') return 'مستلم بالكامل';
    if (status === 'completed_with_issues') return 'مكتمل مع تالف أو نواقص';
    return 'ملغاة';
  }
  if (lang === 'en') {
    if (status === 'in_laundry') return 'In Laundry';
    if (status === 'partially_received') return 'Partially Received';
    if (status === 'fully_received') return 'Fully Received';
    if (status === 'completed_with_issues') return 'Completed with Issues';
    return 'Cancelled';
  }
  if (status === 'in_laundry') return 'लॉन्ड्री में';
  if (status === 'partially_received') return 'आंशिक प्राप्त';
  if (status === 'fully_received') return 'पूर्ण प्राप्त';
  if (status === 'completed_with_issues') return 'खराब/कम के साथ पूर्ण';
  return 'रद्द';
}

export function localizeUserStatus(status: string, lang: AppLang): string {
  if (lang === 'ar') {
    if (status === 'pending') return 'بانتظار الموافقة';
    if (status === 'approved') return 'معتمد';
    if (status === 'rejected') return 'مرفوض';
    if (status === 'disabled') return 'موقوف';
    return status;
  }
  if (lang === 'en') {
    if (status === 'pending') return 'Pending';
    if (status === 'approved') return 'Approved';
    if (status === 'rejected') return 'Rejected';
    if (status === 'disabled') return 'Disabled';
    return status;
  }
  if (status === 'pending') return 'स्वीकृति की प्रतीक्षा';
  if (status === 'approved') return 'स्वीकृत';
  if (status === 'rejected') return 'अस्वीकृत';
  if (status === 'disabled') return 'निष्क्रिय';
  return status;
}

export function localizeAuditAction(action: string, lang: AppLang): string {
  const map: Record<string, { ar: string; en: string; hi: string }> = {
    create: { ar: 'إنشاء الفاتورة', en: 'Invoice Created', hi: 'बिल बनाया गया' },
    batch_create: { ar: 'إنشاء الفاتورة', en: 'Invoice Created', hi: 'बिल बनाया गया' },
    receive: { ar: 'تسجيل استلام', en: 'Receiving Recorded', hi: 'प्राप्ति दर्ज' },
    batch_receive: { ar: 'تسجيل استلام', en: 'Receiving Recorded', hi: 'प्राप्ति दर्ज' },
    close_with_missing: {
      ar: 'إغلاق الاستلام مع نواقص',
      en: 'Closed with Missing Items',
      hi: 'कम मात्रा के साथ बंद',
    },
    batch_close_with_missing: {
      ar: 'إغلاق الاستلام مع نواقص',
      en: 'Closed with Missing Items',
      hi: 'कम मात्रा के साथ बंद',
    },
    reopen: { ar: 'إعادة فتح الاستلام', en: 'Receiving Reopened', hi: 'प्राप्ति फिर खोली गई' },
    batch_reopen: { ar: 'إعادة فتح الاستلام', en: 'Receiving Reopened', hi: 'प्राप्ति फिर खोली गई' },
    edit_quantities: {
      ar: 'تصحيح الكميات',
      en: 'Quantities Corrected',
      hi: 'मात्रा संशोधित',
    },
    batch_edit_quantities: {
      ar: 'تصحيح الكميات',
      en: 'Quantities Corrected',
      hi: 'मात्रा संशोधित',
    },
    cancel: { ar: 'إلغاء الفاتورة', en: 'Invoice Cancelled', hi: 'बिल रद्द' },
    batch_cancel: { ar: 'إلغاء الفاتورة', en: 'Invoice Cancelled', hi: 'बिल रद्द' },
    user_approve: { ar: 'قبول مستخدم', en: 'User Approved', hi: 'उपयोगकर्ता स्वीकृत' },
    user_reject: { ar: 'رفض مستخدم', en: 'User Rejected', hi: 'उपयोगकर्ता अस्वीकृत' },
    user_disable: { ar: 'إيقاف مستخدم', en: 'User Disabled', hi: 'उपयोगकर्ता निष्क्रिय' },
    user_enable: { ar: 'تفعيل مستخدم', en: 'User Re-enabled', hi: 'उपयोगकर्ता पुनः सक्रिय' },
    user_update: { ar: 'تحديث صلاحيات مستخدم', en: 'User Updated', hi: 'उपयोगकर्ता अपडेट' },
    passcode_change: { ar: 'تغيير الرقم السري للمدير', en: 'Passcode Changed', hi: 'पासकोड बदला गया' },
  };
  const hit = map[action];
  return hit ? hit[lang] : action;
}

export function localizeRestaurantCategory(category: RestaurantCategory, lang: AppLang): string {
  const map: Record<RestaurantCategory, { ar: string; en: string; hi: string }> = {
    breakfast: { ar: 'الإفطار', en: 'Breakfast', hi: 'नाश्ता' },
    breakfast_meals: { ar: 'وجبات الفطور', en: 'Breakfast Meals', hi: 'नाश्ता मील' },
    appetizers: { ar: 'المقبلات', en: 'Appetizers', hi: 'स्टार्टर्स' },
    main: { ar: 'الأطباق الرئيسية', en: 'Main Courses', hi: 'मुख्य व्यंजन' },
    drinks: { ar: 'المشروبات', en: 'Beverages', hi: 'पेय पदार्थ' },
    desserts: { ar: 'الحلويات', en: 'Desserts', hi: 'मिठाई' },
  };
  return map[category]?.[lang] ?? category;
}

export function currencyUnit(lang: AppLang): string {
  if (lang === 'ar') return 'ر.س';
  if (lang === 'en') return 'SAR';
  return 'रियाल';
}

export function formatMoney(amount: number, lang: AppLang): string {
  const num = toEnglishDigits(
    Number(amount || 0).toLocaleString('en-US-u-nu-latn', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
  );
  return `${num} ${currencyUnit(lang)}`;
}

export function formatShortMoney(price: number, lang: AppLang): string {
  const num = toEnglishDigits(
    Number(price).toLocaleString('en-US-u-nu-latn', {
      minimumFractionDigits: price % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }),
  );
  return `${num} ${currencyUnit(lang)}`;
}

export interface UIStrings {
  // Navigation & Global
  loadingApp: string;
  loadError: string;
  retry: string;
  navDelivery: string;
  navReceiving: string;
  navHistory: string;
  navPrices: string;
  navReports: string;
  navSettings: string;
  newInvoiceBtn: string;
  offlineBanner: string;
  defaultWorkerName: string;

  // Delivery Page
  selectHotelTitle: string;
  pinnedOnDevice: string;
  changeHotelBtn: string;
  laundryLabel: string;
  noLaundryAssigned: string;
  noLaundryAlertPrefix: string;
  noLaundryAlertSuffix: string;
  assignLaundryNow: string;
  laundrySubtitle: string;
  crestBadge: string;
  invoiceWord: string;
  laundryServiceTitle: string;
  mrMessrs: string;
  resetQuantities: string;
  deliveryDate: string;
  returnDate: string;
  workerName: string;
  workerPlaceholder: string;
  workerPinnedOnDevice: string;
  chooseWorkerFromList: string;
  customWorkerOption: string;
  roomsCount: string;
  optional: string;
  roomsPlaceholder: string;
  invoiceNotes: string;
  notesPlaceholder: string;
  colDescription: string;
  colPrice: string;
  colQty: string;
  colAmount: string;
  unpriced: string;
  unpricedHint: string;
  unpricedBannerTitle: string;
  unpricedBannerBody: string;
  enterPriceNow: string;
  totalPieces: string;
  totalAmount: string;
  submittingInvoice: string;
  submitInvoicePrefix: string;
  invoiceApproved: string;
  sendWhatsApp: string;
  print: string;
  goToReceiving: string;
  newInvoice: string;
  piecesWord: string;
  errSelectHotel: string;
  errNoLaundry: string;
  errWorkerRequired: string;
  errAtLeastOne: string;
  errUnpriced: string;
  errInvalidRooms: string;
  errSaveFailed: string;

  // Receiving Page
  receivingTitle: string;
  receivingSubtitle: string;
  pendingReceive: string;
  allBatches: string;
  noPendingBatches: string;
  noPendingDesc: string;
  chooseInvoice: string;
  invoiceLabel: string;
  deliveredLabel: string;
  receivedLabel: string;
  receivedCleanLabel: string;
  damagedLabel: string;
  missingLabel: string;
  expectedStatus: string;
  expectedDate: string;
  actualReturnDate: string;
  receiveNotes: string;
  receiveNotesPlaceholder: string;
  markAllClean: string;
  whatsappShort: string;
  savedPrice: string;
  valueLabel: string;
  saveReceiving: string;
  saving: string;
  savedReceivingMsg: string;
  errNoNegative: string;
  errExceedsDelivered: string;

  // History Page
  historyTitle: string;
  shownInvoices: string;
  clearFilters: string;
  searchPlaceholder: string;
  allHotels: string;
  allLaundries: string;
  allStatuses: string;
  noMatchingInvoices: string;
  reviewReceiving: string;
  recordReceiving: string;
  deleteLabel: string;
  hideDetails: string;
  itemDetails: string;
  deliveryNotesLabel: string;
  receiveNotesLabel: string;
  deleteInvoiceTitle: string;
  deleteInvoiceDesc: string;
  confirmDeleteInvoice: string;

  // Laundries & Prices Page
  pricesPageTitle: string;
  pricesPageSubtitle: string;
  tabPrices: string;
  tabLaundries: string;
  tabItems: string;
  workerPricesNote: string;
  pricesOf: string;
  sarPerPiece: string;
  savePrices: string;
  pricesSavedMsg: string;
  editLaundry: string;
  addLaundry: string;
  cancelEdit: string;
  laundryNameLabel: string;
  laundryNamePlaceholder: string;
  laundryAddressLabel: string;
  laundryAddressPlaceholder: string;
  laundryPhoneLabel: string;
  saveChanges: string;
  addLaundryBtn: string;
  noAddress: string;
  noWhatsapp: string;
  editLabel: string;
  editItem: string;
  addItem: string;
  itemNameArLabel: string;
  itemNameEnLabel: string;
  addItemBtn: string;
  deleteLaundryTitle: string;
  deleteItemTitle: string;
  confirmDeleteGeneric: string;
  yesDelete: string;
  setAsUnpriced: string;

  // Reports Page
  reportsTitle: string;
  reportsSubtitle: string;
  exportExcel: string;
  printPdf: string;
  monthLabel: string;
  hotelLabel: string;
  refresh: string;
  loadingReport: string;
  monthlyStatementSubtitle: string;
  printDate: string;
  invoicesCount: string;
  totalDelivered: string;
  totalReceived: string;
  totalMissing: string;
  totalDamaged: string;
  monthlyDue: string;
  noBatchesInMonth: string;
  itemsMonthlySummary: string;
  invoicesBreakdown: string;
  statusCol: string;
  linenOfficer: string;
  laundryRep: string;
  hotelMgmt: string;
  signature: string;
  approval: string;

  // Settings Page
  settingsTitle: string;
  settingsSubtitle: string;
  tabHotelsAssign: string;
  tabLaundriesPrices: string;
  tabStaff: string;
  tabGeneral: string;
  tabGeneralStaff: string;
  assignLaundryListTitle: string;
  currentLaundryPrefix: string;
  noLaundryYet: string;
  noLaundryOption: string;
  editHotelTitle: string;
  addHotelTitle: string;
  hotelNameInput: string;
  hotelNamePlaceholder: string;
  hotelPhoneInput: string;
  hotelPhonePlaceholder: string;
  hotelRoomsLabel: string;
  hotelRoomsPlaceholder: string;
  hotelRoomsAddBtn: string;
  hotelRoomsRangeLabel: string;
  hotelRoomsFrom: string;
  hotelRoomsTo: string;
  hotelRoomsAddRangeBtn: string;
  hotelRoomsTotalLabel: string;
  hotelRoomsClearAll: string;
  hotelRoomsEmptyHint: string;
  hotelRoomsCountSuffix: string;
  hotelRoomsNotAdded: string;
  assignedLaundryInput: string;
  chooseLaundryOption: string;
  saveHotelEdits: string;
  addHotelBtn: string;
  modeCardTitle: string;
  adminMode: string;
  workerMode: string;
  adminModeDesc: string;
  workerModeDesc: string;
  pwaCardTitle: string;
  pwaCardDesc: string;
  groupDataTitle: string;
  groupNameLabel: string;
  cityLabel: string;
  contactPhoneLabel: string;
  noteLabel: string;
  saveDataBtn: string;
  staffTitle: string;
  staffSubtitle: string;
  addStaffTitle: string;
  editStaffTitle: string;
  staffAppearInDeliveryHint: string;
  staffEmptyList: string;
  staffRoleLabel: string;
  staffNamePlaceholder: string;
  workerRole: string;
  adminRole: string;
  addBtn: string;
  loadingList: string;
  activeStatus: string;
  disabledStatus: string;
  switchToAdminHint: string;
  deleteHotelTitle: string;
  deleteHotelDesc: string;
  deleteUserTitle: string;
  adminLockTitle: string;
  adminLockSubtitle: string;
  adminPasscodeLabel: string;
  adminPasscodePlaceholder: string;
  adminUnlockBtn: string;
  adminLockReturnWorker: string;
  adminActiveBadge: string;
  adminPasscodeWrong: string;

  // Dialogs & Modals
  cancel: string;
  processing: string;
  waTitle: string;
  waNoPhoneWarning: string;
  waPhoneLabel: string;
  waSavePhoneCheck: string;
  waArabicNote: string;
  waPreviewLabel: string;
  waCopy: string;
  waCopied: string;
  waOpenNow: string;
  waEnterPhoneBtn: string;
  close: string;
  pwaInstalledMsg: string;
  pwaInstallBtn: string;
  pwaGuideBtn: string;
  pwaGuideTitle: string;
  pwaIosTitle: string;
  pwaIos1: string;
  pwaIos2: string;
  pwaIos3: string;
  pwaAndroidTitle: string;
  pwaAndroid1: string;
  pwaAndroid2: string;
  pwaAndroid3: string;
  pwaHuaweiTitle: string;
  pwaHuawei1: string;
  pwaHuawei2: string;
  pwaHuawei3: string;
  pwaTabIos: string;
  pwaTabAndroid: string;
  pwaTabHuawei: string;
  pwaInAppTip: string;
  pwaCopyLink: string;
  pwaLinkCopied: string;
  ok: string;

  // App Name & Google Auth / Approval Screens
  appSystemName: string;
  loginTitle: string;
  loginSubtitle: string;
  signInWithGoogle: string;
  enterDepartment: string;
  signingIn: string;
  signOut: string;
  signedInAs: string;
  errPopupClosed: string;
  errPopupBlocked: string;
  errUnauthorizedDomain: string;
  errAuthGeneric: string;
  errWhatsAppBrowserLogin: string;
  pendingTitle: string;
  pendingSubtitle: string;
  checkStatusBtn: string;
  checkingStatus: string;
  rejectedTitle: string;
  rejectedSubtitle: string;
  disabledTitle: string;
  disabledSubtitle: string;
  emailVerifiedRequired: string;
  noAllowedHotelsTitle: string;
  noAllowedHotelsDesc: string;

  // Access Requests & Users Management
  tabAccessUsers: string;
  pendingRequestsTitle: string;
  pendingRequestsEmpty: string;
  approvedUsersTitle: string;
  rejectedDisabledUsersTitle: string;
  legacyStaffTitle: string;
  legacyStaffNote: string;
  requestDateLabel: string;
  approveBtn: string;
  rejectBtn: string;
  disableUserBtn: string;
  enableUserBtn: string;
  allowedHotelsLabel: string;
  allHotelsAccessHint: string;
  selectAtLeastOneHotel: string;
  ownerAdminBadge: string;
  ownerProtectedHint: string;
  saveUserAccessBtn: string;
  userUpdatedMsg: string;

  // Delivery Review Modal & Account Worker
  workerAccountAutoLabel: string;
  reviewInvoiceTitle: string;
  reviewInvoiceSubtitle: string;
  confirmAndSaveBtn: string;
  backToEditBtn: string;

  // Receiving (In-Laundry vs Missing, Lock/Reopen, Overdue)
  inLaundryLabel: string;
  overdueBadgePrefix: string;
  daysUnit: string;
  closeWithMissingBtn: string;
  closeWithMissingTitle: string;
  closeWithMissingDesc: string;
  confirmCloseWithMissing: string;
  receivingLockedBanner: string;
  reopenReceivingBtn: string;
  reopenModalTitle: string;
  reopenModalDesc: string;
  reasonLabel: string;
  reasonPlaceholder: string;
  reasonRequiredErr: string;
  confirmReopenBtn: string;
  receivedByInfoLabel: string;

  // History (Expected Return, Date Labels, Cancel, Edit Quantities, Audit Log)
  expectedReturnDateLabel: string;
  fromDateLabel: string;
  toDateLabel: string;
  cancelInvoiceBtn: string;
  cancelInvoiceTitle: string;
  cancelInvoiceDesc: string;
  confirmCancelInvoice: string;
  cancelledByLabel: string;
  cancelReasonLabel: string;
  editQuantitiesBtn: string;
  editQuantitiesTitle: string;
  editQuantitiesDesc: string;
  saveQuantitiesBtn: string;
  auditLogTitle: string;
  auditLogEmpty: string;
  loadingAuditLog: string;
  beforeLabel: string;
  afterLabel: string;

  // Reports (Damaged/Missing Informational Value & English Month/Year)
  yearLabel: string;
  damagedValueInfoLabel: string;
  missingValueInfoLabel: string;
  infoOnlyNoDeduction: string;
  totalInLaundry: string;

  // Settings (Change Passcode, 5-Min Auto-Lock, Saudi Mobile Validation)
  changePasscodeTitle: string;
  currentPasscodeLabel: string;
  newPasscodeLabel: string;
  confirmPasscodeLabel: string;
  changePasscodeBtn: string;
  passcodeChangedMsg: string;
  errPasscodeMismatch: string;
  errPasscodeShort: string;
  autoLockNotice: string;
  saudiMobileError: string;
  incompletePhoneWarning: string;

  // Restaurant Module
  navRestaurant: string;
  restTitle: string;
  restSubtitle: string;
  restTabMenu: string;
  restTabServe: string;
  restTabPurchases: string;
  restTabInventory: string;
  restGuestModeOn: string;
  restGuestModeOff: string;
  restGuestBannerTitle: string;
  restGuestBannerSubtitle: string;
  restAllCategories: string;
  restAddDishBtn: string;
  restEditDishTitle: string;
  restDishNameAr: string;
  restDishNameEn: string;
  restDishDescAr: string;
  restDishDescEn: string;
  restDishCategory: string;
  restDishPrice: string;
  restDishPhoto: string;
  restUploadPhotoBtn: string;
  restUploadingPhoto: string;
  restRemovePhoto: string;
  restPhotoHint: string;
  restVectorLibraryTitle: string;
  restCustomPhotoTitle: string;
  restEditDishPhotoTitle: string;
  restEditDishPhotoHint: string;
  restUseDefaultVectorBtn: string;
  restDishIngredients: string;
  restDishIngredientsHint: string;
  restAddIngredientRow: string;
  restQtyPerDish: string;
  restAvailableLabel: string;
  restUnavailableLabel: string;
  restCanPreparePrefix: string;
  restServingsUnit: string;
  restOutOfStockLabel: string;
  restSaveDishBtn: string;
  restDeleteDishTitle: string;
  restDeleteDishDesc: string;
  restServeNowBtn: string;
  restServeTitle: string;
  restServeSubtitle: string;
  restChooseDishLabel: string;
  restQuantityLabel: string;
  restRoomGuestLabel: string;
  restRoomPlaceholder: string;
  restGuestNamePlaceholder: string;
  restWillDeductTitle: string;
  restConfirmServeBtn: string;
  restServingBtn: string;
  restServedSuccessMsg: string;
  restRecentServedTitle: string;
  restNoServedYet: string;
  restDayLabel: string;
  restDateLabel: string;
  restDishLabel: string;
  restTotalLabel: string;
  restServedByLabel: string;
  restSendDishCardBtn: string;
  restShareWhatsAppBtn: string;
  restDownloadCardBtn: string;
  restCopyDetailsBtn: string;
  restPurchaseTitle: string;
  restPurchaseSubtitle: string;
  restSupplierLabel: string;
  restSupplierPlaceholder: string;
  restInvoiceNoLabel: string;
  restInvoiceNoPlaceholder: string;
  restPurchaseDateLabel: string;
  restAddPurchaseLine: string;
  restUnitCostLabel: string;
  restSavePurchaseBtn: string;
  restSavingPurchase: string;
  restPurchaseSavedMsg: string;
  restPurchasesHistoryTitle: string;
  restNoPurchasesYet: string;
  restInventoryTitle: string;
  restInventorySubtitle: string;
  restInventoryEmptyTitle: string;
  restInventoryEmptyDesc: string;
  restInventoryGoScanBtn: string;
  restAddProductBtn: string;
  restProductNameAr: string;
  restProductNameEn: string;
  restUnitLabel: string;
  restCurrentStockLabel: string;
  restMinAlertLabel: string;
  restLastCostLabel: string;
  restStockStatusOk: string;
  restStockStatusLow: string;
  restStockStatusOut: string;
  restQuickAddProduct: string;
  restEditStockTitle: string;
  restDeleteProductTitle: string;
  restDeleteProductDesc: string;
  restProductDeletedMsg: string;
  restActionsCol: string;
  restInsertPhotoBtn: string;
  restChangePhotoBtn: string;
  restPhotoUpdatedMsg: string;

  // Separated Workspaces (Laundry vs Restaurant)
  workspaceLaundry: string;
  workspaceRestaurant: string;
  chooseWorkspaceLabel: string;
  laundryDescShort: string;
  restaurantDescShort: string;
  switchToRestaurant: string;
  switchToLaundry: string;
  loginBrandTitle: string;
  restOrderDishBtn: string;
  restOrderBarItems: string;
  restConfirmOrderBtn: string;
  restClearOrderBtn: string;
  restOrderModalTitle: string;
  restOrderModalSubtitle: string;
  restSubmitOrderBtn: string;
  restSubmittingOrder: string;
  restOrderSentMsg: string;
  restIncomingOrdersTitle: string;
  restIncomingOrdersSubtitle: string;
  restServeGuestOrderBtn: string;
  restCancelGuestOrderBtn: string;
  restOrderNumberPrefix: string;
  restOrderCancelledMsg: string;
  restTakePreparedPhotoBtn: string;
  restRetakePhotoBtn: string;
  restPreparedPhotoReady: string;
  restCameraOnlyNote: string;
  restCameraTitle: string;
  restCameraCaptureBtn: string;
  restCameraUseBtn: string;
  restCameraSwitchBtn: string;
  restCameraDeniedErr: string;
  restCameraUnsupportedErr: string;
  restWaModalTitle: string;
  restWaOpenBtn: string;
  restExecPageTitle: string;
  restExecPageSubtitle: string;
  restExecNoPendingTitle: string;
  restExecNoPendingDesc: string;
  restExecGoToMenuBtn: string;
  restExecCaptureAndSendBtn: string;
  restExecConfirmPhotoSaveBtn: string;
  restExecLockedOrderNote: string;
  restNoFreshPhotoLabel: string;
  restFreshPhotoOnlyLabel: string;
  restShareBreakfastCardBtn: string;
  restTapCameraHint: string;
  restRetentionNotice: string;
  restPnlTitle: string;
  restPnlSubtitle: string;
  restPnlPeriodAll: string;
  restPnlPeriodMonth: string;
  restPnlPeriod7d: string;
  restPnlTotalSales: string;
  restPnlTotalPurchases: string;
  restPnlNetResult: string;
  restPnlStatusProfit: string;
  restPnlStatusLoss: string;
  restPnlStatusEven: string;
  restPnlSalesOpsUnit: string;
  restPnlInvoicesUnit: string;
  restPnlSalesLedgerTab: string;
  restPnlNoSalesYet: string;
  restScanInvoiceBtn: string;
  restUploadInvoiceBtn: string;
  restScanInvoiceTitle: string;
  restScanInvoiceHint: string;
  restScanCameraNote: string;
  restScanConfirmBtn: string;
  restScanningInvoice: string;
  restScannedSuccessMsg: string;
  restInvoicePhotoLabel: string;
  restViewInvoicePhoto: string;
  restNewItemOption: string;
  restNewItemPlaceholder: string;
  restNewItemAutoHint: string;
  restReviewTitle: string;
  restReviewSubtitle: string;
  restConfirmSaveBtn: string;
  restSavingConfirmBtn: string;
  restRetakeInvoiceBtn: string;
  restReviewReadOnlyNote: string;
  restItemsSubtotalLabel: string;
  restTaxAmountLabel: string;
  restDiscountAmountLabel: string;
  restPrintedTotalLabel: string;
  restCalculatedTotalLabel: string;
  restTotalMismatchTitle: string;
  restTotalMismatchDetail: string;
  restDuplicateInvoiceTitle: string;
  restDuplicateInvoiceHint: string;
  restManagerEditInvoiceBtn: string;
  restManagerDeleteInvoiceBtn: string;
  restEditInvoiceModalTitle: string;
  restDeleteInvoiceModalTitle: string;
  restDeleteInvoiceModalDesc: string;
  restPurchaseUpdatedMsg: string;
  restPurchaseDeletedMsg: string;
  restInvoiceNumberShort: string;
  restNotSpecified: string;
  restManagerEditToggle: string;
  restFinishEditToggle: string;
}

const AR: UIStrings = {
  loadingApp: 'جارٍ تحميل نظام مفارش فخر ينبع...',
  loadError: 'تعذر تحميل البيانات من الخادم.',
  retry: 'إعادة المحاولة',
  navDelivery: 'التسليم',
  navReceiving: 'الاستلام',
  navHistory: 'السجل',
  navPrices: 'الأسعار',
  navReports: 'التقارير',
  navSettings: 'الإعدادات',
  newInvoiceBtn: 'فاتورة جديدة',
  offlineBanner: 'أنت غير متصل بالإنترنت حاليًا — يتطلب حفظ التعديلات اتصالًا بالشبكة.',
  defaultWorkerName: 'عامل المفارش',

  selectHotelTitle: '1. اختيار الفندق (السيد / السادة)',
  pinnedOnDevice: 'مثبّت على جهازك:',
  changeHotelBtn: 'تغيير الفندق',
  laundryLabel: 'المغسلة',
  noLaundryAssigned: 'بدون مغسلة مسندة',
  noLaundryAlertPrefix: 'لم يتم إسناد مغسلة لفندق',
  noLaundryAlertSuffix: 'حتى الآن. يرجى إسناد مغسلة له من الإعدادات لتحديد الأسعار.',
  assignLaundryNow: 'إسناد مغسلة الآن',
  laundrySubtitle: 'للغسيل والتنظيف وتعقيم المفارش والفنادق',
  crestBadge: 'توصيل منازل وفنادق',
  invoiceWord: 'فاتورة',
  laundryServiceTitle: 'خدمة المغسلة',
  mrMessrs: 'السيد / السادة:',
  resetQuantities: 'تصفير الكميات',
  deliveryDate: 'تاريخ التسليم',
  returnDate: 'تاريخ الاستلام',
  workerName: 'اسم العامل',
  workerPlaceholder: 'اكتب اسمك هنا...',
  workerPinnedOnDevice: 'مثبّت على جهازك',
  chooseWorkerFromList: 'اختر من القائمة',
  customWorkerOption: '— كتابة اسم آخر —',
  roomsCount: 'عدد الغرف',
  optional: 'اختياري',
  roomsPlaceholder: 'مثال: 12',
  invoiceNotes: 'ملاحظات الفاتورة (اختياري)',
  notesPlaceholder: 'أي ملاحظات على البقع أو الغسيل المستعجل...',
  colDescription: 'البيان',
  colPrice: 'السعر',
  colQty: 'العدد',
  colAmount: 'المبلغ',
  unpriced: 'غير مسعّر',
  unpricedHint: 'أدخل السعر من الإعدادات للاعتماد',
  unpricedBannerTitle: 'تنبيه: توجد أصناف غير مسعّرة لدى',
  unpricedBannerBody: 'لا يمكن اعتماد الفاتورة حتى يتم إدخال السعر من الإعدادات.',
  enterPriceNow: 'إدخال السعر الآن',
  totalPieces: 'إجمالي القطع',
  totalAmount: 'المجموع',
  submittingInvoice: 'جارٍ اعتماد الفاتورة...',
  submitInvoicePrefix: 'اعتماد وحفظ الفاتورة',
  invoiceApproved: 'تم اعتماد الفاتورة',
  sendWhatsApp: 'إرسال واتساب للمغسلة',
  print: 'طباعة',
  goToReceiving: 'الانتقال للاستلام',
  newInvoice: 'فاتورة جديدة',
  piecesWord: 'قطعة',
  errSelectHotel: 'يرجى اختيار الفندق أولًا.',
  errNoLaundry: 'لم يتم إسناد مغسلة لهذا الفندق بعد. يرجى إسناد مغسلة من صفحة الإعدادات.',
  errWorkerRequired: 'يرجى إدخال اسم العامل.',
  errAtLeastOne: 'يرجى تحديد كمية لصنف واحد على الأقل.',
  errUnpriced: 'لا يمكن اعتماد الفاتورة لأن بعض الأصناف المختارة غير مسعّرة. يرجى إدخال السعر من الإعدادات أولًا.',
  errInvalidRooms: 'عدد الغرف غير صالح.',
  errSaveFailed: 'تعذر حفظ الفاتورة.',

  receivingTitle: 'استلام المفارش من المغسلة',
  receivingSubtitle: 'أدخل الكميات المستلمة والتالفة لحساب الناقص وتحديث حالة الفاتورة تلقائيًا',
  pendingReceive: 'بانتظار الاستلام',
  allBatches: 'كل الدفعات',
  noPendingBatches: 'لا توجد دفعات بانتظار الاستلام حاليًا',
  noPendingDesc: 'جميع الفواتير المسجلة تم استلامها بالكامل، أو يمكنك عرض «كل الدفعات» لمراجعتها.',
  chooseInvoice: 'اختر الفاتورة',
  invoiceLabel: 'فاتورة',
  deliveredLabel: 'المسلّم',
  receivedLabel: 'المستلم',
  receivedCleanLabel: 'المستلم السليم',
  damagedLabel: 'التالف',
  missingLabel: 'الناقص',
  expectedStatus: 'الحالة المتوقعة',
  expectedDate: 'المتوقع',
  actualReturnDate: 'تاريخ الاستلام الفعلي',
  receiveNotes: 'ملاحظات الاستلام',
  receiveNotesPlaceholder: 'سبب النقص أو وصف التلف...',
  markAllClean: 'استلام الكل سليم',
  whatsappShort: 'واتساب',
  savedPrice: 'السعر المحفوظ:',
  valueLabel: 'القيمة',
  saveReceiving: 'حفظ بيانات الاستلام',
  saving: 'جارٍ الحفظ...',
  savedReceivingMsg: 'تم حفظ الاستلام بنجاح.',
  errNoNegative: 'لا يُسمح بإدخال كميات سالبة.',
  errExceedsDelivered: 'مجموع المستلم والتالف أكبر من الكمية المسلّمة.',

  historyTitle: 'سجل الفواتير والدفعات',
  shownInvoices: 'إجمالي الفواتير المعروضة:',
  clearFilters: 'مسح التصفية',
  searchPlaceholder: 'بحث برقم الفاتورة، الفندق، المغسلة، اسم العامل، أو الملاحظات...',
  allHotels: 'جميع الفنادق',
  allLaundries: 'جميع المغاسل',
  allStatuses: 'جميع الحالات',
  noMatchingInvoices: 'لا توجد فواتير مطابقة لمعايير البحث الحالية.',
  reviewReceiving: 'مراجعة الاستلام',
  recordReceiving: 'تسجيل استلام',
  deleteLabel: 'حذف',
  hideDetails: 'إخفاء التفاصيل',
  itemDetails: 'تفاصيل الأصناف',
  deliveryNotesLabel: 'ملاحظات التسليم:',
  receiveNotesLabel: 'ملاحظات الاستلام:',
  deleteInvoiceTitle: 'حذف فاتورة',
  deleteInvoiceDesc: 'هل أنت متأكد من حذف هذه الفاتورة؟ لا يمكن التراجع عن هذه العملية.',
  confirmDeleteInvoice: 'نعم، احذف الفاتورة',

  pricesPageTitle: 'المغاسل والأصناف والأسعار',
  pricesPageSubtitle: 'تعديل الأسعار لا يغيّر الفواتير المسجلة سابقًا، وترك السعر فارغًا يعني «غير مسعّر»',
  tabPrices: 'الأسعار',
  tabLaundries: 'المغاسل',
  tabItems: 'الأصناف',
  workerPricesNote: 'أنت في وضع العامل — يمكنك استعراض الأسعار فقط، والتعديل متاح لمدير الفندق.',
  pricesOf: 'أسعار',
  sarPerPiece: 'الريال السعودي لكل قطعة',
  savePrices: 'حفظ الأسعار',
  pricesSavedMsg: 'تم حفظ الأسعار بنجاح. ستنطبق الأسعار الجديدة على الفواتير القادمة فقط.',
  editLaundry: 'تعديل بيانات المغسلة',
  addLaundry: 'إضافة مغسلة جديدة',
  cancelEdit: 'إلغاء التعديل',
  laundryNameLabel: 'اسم المغسلة',
  laundryNamePlaceholder: 'مثال: مغسلة النخبة',
  laundryAddressLabel: 'الموقع / الفرع',
  laundryAddressPlaceholder: 'مثال: ينبع البحر',
  laundryPhoneLabel: 'رقم واتساب المغسلة (اختياري)',
  saveChanges: 'حفظ التعديلات',
  addLaundryBtn: 'إضافة المغسلة',
  noAddress: 'بدون عنوان',
  noWhatsapp: 'بدون رقم واتساب',
  editLabel: 'تعديل',
  editItem: 'تعديل الصنف',
  addItem: 'إضافة صنف جديد',
  itemNameArLabel: 'اسم الصنف بالعربي',
  itemNameEnLabel: 'اسم الصنف بالإنجليزي',
  addItemBtn: 'إضافة الصنف',
  deleteLaundryTitle: 'تأكيد حذف المغسلة',
  deleteItemTitle: 'تأكيد حذف الصنف',
  confirmDeleteGeneric: 'هل أنت متأكد من الحذف؟',
  yesDelete: 'نعم، احذف',
  setAsUnpriced: 'تعيين كـ غير مسعّر',

  reportsTitle: 'التقارير الشهرية للمغاسل',
  reportsSubtitle: 'كشف شهري بالقطع والمبالغ والنواقص والتوالف مع تصدير إكسل وطباعة',
  exportExcel: 'تصدير إكسل',
  printPdf: 'طباعة',
  monthLabel: 'الشهر',
  hotelLabel: 'الفندق',
  refresh: 'تحديث',
  loadingReport: 'جارٍ تجهيز الكشف الشهري...',
  monthlyStatementSubtitle: 'كشف حساب وحركة المفارش الشهري للمغاسل',
  printDate: 'تاريخ الطباعة:',
  invoicesCount: 'عدد الفواتير',
  totalDelivered: 'إجمالي المسلّم',
  totalReceived: 'إجمالي المستلم',
  totalMissing: 'إجمالي النواقص',
  totalDamaged: 'إجمالي التوالف',
  monthlyDue: 'مستحق الشهر',
  noBatchesInMonth: 'لا توجد فواتير مسجلة لهذه المغسلة خلال هذا الشهر.',
  itemsMonthlySummary: 'ملخص الأصناف خلال الشهر',
  invoicesBreakdown: 'تفصيل الفواتير',
  statusCol: 'الحالة',
  linenOfficer: 'مسؤول المفارش',
  laundryRep: 'مندوب المغسلة',
  hotelMgmt: 'إدارة الفندق',
  signature: 'التوقيع',
  approval: 'الاعتماد',

  settingsTitle: 'الإعدادات',
  settingsSubtitle: 'إدارة الفنادق وإسناد المغاسل، الأسعار والأصناف، وأسماء الموظفين',
  tabHotelsAssign: 'الفنادق وإسناد المغاسل',
  tabLaundriesPrices: 'الأسعار والمغاسل',
  tabStaff: 'أسماء الموظفين',
  tabGeneral: 'عام',
  tabGeneralStaff: 'عام والموظفون',
  assignLaundryListTitle: 'إسناد المغسلة لكل فندق',
  currentLaundryPrefix: 'المغسلة الحالية:',
  noLaundryYet: 'لم يتم إسناد مغسلة بعد',
  noLaundryOption: '— بدون مغسلة —',
  editHotelTitle: 'تعديل الفندق',
  addHotelTitle: 'إضافة فندق جديد',
  hotelNameInput: 'اسم الفندق',
  hotelNamePlaceholder: 'مثال: فخر 6',
  hotelPhoneInput: 'رقم جوال الفندق (اختياري)',
  hotelPhonePlaceholder: 'مثال: 0531114507',
  hotelRoomsLabel: 'أرقام الغرف (اختياري)',
  hotelRoomsPlaceholder: 'مثال: 101, 102, 103 أو 101-115',
  hotelRoomsAddBtn: 'إضافة',
  hotelRoomsRangeLabel: 'إضافة نطاق سريع:',
  hotelRoomsFrom: 'من',
  hotelRoomsTo: 'إلى',
  hotelRoomsAddRangeBtn: 'إضافة النطاق',
  hotelRoomsTotalLabel: 'إجمالي الغرف:',
  hotelRoomsClearAll: 'مسح الكل',
  hotelRoomsEmptyHint: 'أدخل أرقام الغرف مفصولة بفاصلة أو أضف نطاقًا (مثل من 101 إلى 115)',
  hotelRoomsCountSuffix: 'غرفة',
  hotelRoomsNotAdded: 'لم تُضف أرقام الغرف بعد',
  assignedLaundryInput: 'المغسلة المسندة لهذا الفندق',
  chooseLaundryOption: '— اختر المغسلة —',
  saveHotelEdits: 'حفظ تعديلات الفندق',
  addHotelBtn: 'إضافة الفندق',
  modeCardTitle: 'وضع الاستخدام على هذا الجهاز',
  adminMode: 'وضع المدير',
  workerMode: 'وضع العامل',
  adminModeDesc: 'وضع المدير: كامل الصلاحيات (التسليم، الاستلام، السجل والحذف، الفنادق والمغاسل والأسعار، الموظفين، التقارير، والإعدادات).',
  workerModeDesc: 'وضع العامل: واجهة مبسّطة للتسليم والاستلام ومتابعة السجل وإرسال واتساب فقط (بدون تعديل الأسعار أو حذف السجلات).',
  pwaCardTitle: 'تثبيت التطبيق على الجوال',
  pwaCardDesc: 'يمكنك تثبيت النظام كأيقونة على الشاشة الرئيسية لجوالك للوصول السريع أثناء تسليم واستلام المفارش.',
  groupDataTitle: 'بيانات المجموعة / الفندق الرئيسي',
  groupNameLabel: 'اسم الفندق / المجموعة',
  cityLabel: 'المدينة',
  contactPhoneLabel: 'رقم التواصل (اختياري)',
  noteLabel: 'ملاحظة',
  saveDataBtn: 'حفظ البيانات',
  staffTitle: 'أسماء الموظفين والعمال',
  staffSubtitle: 'أضف أسماء الموظفين والعمال لتظهر تلقائيًا في قائمة اختيار العامل عند تسليم المفارش.',
  addStaffTitle: 'إضافة موظف جديد',
  editStaffTitle: 'تعديل اسم الموظف',
  staffAppearInDeliveryHint: 'الأسماء النشطة تظهر تلقائيًا في قائمة اختيار العامل بصفحة التسليم.',
  staffEmptyList: 'لا توجد أسماء موظفين مسجلة بعد.',
  staffRoleLabel: 'الصفة',
  staffNamePlaceholder: 'اكتب اسم الموظف أو العامل...',
  workerRole: 'عامل',
  adminRole: 'مدير',
  addBtn: 'إضافة الموظف',
  loadingList: 'جارٍ تحميل القائمة...',
  activeStatus: 'نشط',
  disabledStatus: 'معطّل',
  switchToAdminHint: 'لإسناد المغاسل للفنادق أو تعديل الأسعار أو إدارة أسماء الموظفين، اختر «وضع المدير» من بطاقة وضع الاستخدام.',
  deleteHotelTitle: 'تأكيد حذف الفندق',
  deleteHotelDesc: 'هل أنت متأكد من حذف هذا الفندق؟ الفواتير السابقة المسجلة باسمه ستبقى محفوظة في السجل.',
  deleteUserTitle: 'حذف موظف',
  adminLockTitle: 'دخول المدير للإعدادات',
  adminLockSubtitle: 'الإعدادات خاصة بالمدير فقط. أدخل الرقم السري للتحول إلى وضع المدير.',
  adminPasscodeLabel: 'الرقم السري للمدير',
  adminPasscodePlaceholder: 'أدخل الرقم السري...',
  adminUnlockBtn: 'دخول وضع المدير',
  adminLockReturnWorker: 'العودة لوضع العامل (قفل الإعدادات)',
  adminActiveBadge: 'وضع المدير مفعّل حاليًا',
  adminPasscodeWrong: 'الرقم السري غير صحيح.',

  cancel: 'إلغاء',
  processing: 'جارٍ التنفيذ...',
  waTitle: 'إرسال فاتورة عبر واتساب',
  waNoPhoneWarning: 'لا يوجد رقم واتساب مسجل لهذه المغسلة. يرجى إدخال الرقم أدناه لفتح الرسالة مباشرة.',
  waPhoneLabel: 'رقم واتساب المغسلة',
  waSavePhoneCheck: 'حفظ هذا الرقم تلقائيًا في بيانات المغسلة',
  waArabicNote: 'رسالة الواتساب تُجهّز تلقائيًا باللغة العربية المعتمدة للمجموعة.',
  waPreviewLabel: 'معاينة الرسالة الجاهزة (بالعربية)',
  waCopy: 'نسخ النص',
  waCopied: 'تم النسخ',
  waOpenNow: 'فتح في واتساب الآن',
  waEnterPhoneBtn: 'أدخل رقم الجوال للمتابعة',
  close: 'إغلاق',
  pwaInstalledMsg: 'التطبيق مثبّت بالفعل على جهازك ويعمل بوضع التطبيق المستقل.',
  pwaInstallBtn: 'تثبيت التطبيق',
  pwaGuideBtn: 'طريقة التثبيت على الجوال',
  pwaGuideTitle: 'تثبيت التطبيق على الجوال',
  pwaIosTitle: 'على أجهزة آيفون (Safari):',
  pwaIos1: 'افتح الرابط في متصفح Safari ثم اضغط على زر المشاركة (المربع بسهم لأعلى) أسفل الشاشة.',
  pwaIos2: 'مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية».',
  pwaIos3: 'اضغط «إضافة» أعلى الشاشة ليظهر التطبيق كأيقونة مستقلة.',
  pwaAndroidTitle: 'على أجهزة أندرويد (Chrome / Samsung):',
  pwaAndroid1: 'افتح قائمة المتصفح (الثلاث نقاط ⋮ أعلى الشاشة أو القائمة السفلية).',
  pwaAndroid2: 'اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».',
  pwaAndroid3: 'اضغط «تثبيت» لتظهر أيقونة التطبيق مباشرة على الشاشة الرئيسية.',
  pwaHuaweiTitle: 'هواوي، شاومي، أوبو، فيفو، وأونر:',
  pwaHuawei1: 'افتح الرابط في متصفح الجهاز (متصفح هواوي / Mi Browser) أو متصفح Chrome.',
  pwaHuawei2: 'اضغط على القائمة السفلية (☰ أو ⋮) ثم اختر «إضافة إلى الشاشة الرئيسية» أو «إضافة اختصار».',
  pwaHuawei3: 'إن طُلب منك إذن «اختصارات الشاشة الرئيسية» في إعدادات هواوي أو شاومي، اختر «السماح» ثم «إضافة».',
  pwaTabIos: 'آيفون',
  pwaTabAndroid: 'أندرويد',
  pwaTabHuawei: 'هواوي والصينية',
  pwaInAppTip: 'يبدو أنك فتحت الرابط من داخل تطبيق (مثل واتساب). انسخ الرابط وافتحه في Safari (للآيفون) أو Chrome / متصفح الجوال لتثبيته بسهولة.',
  pwaCopyLink: 'نسخ رابط التطبيق',
  pwaLinkCopied: 'تم نسخ الرابط',
  ok: 'حسنًا',

  appSystemName: 'نظام مفارش فخر ينبع',
  loginTitle: 'نظام مفارش فخر ينبع',
  loginSubtitle: 'سجّل الدخول بحساب Google المعتمد للوصول إلى تسليم واستلام المفارش.',
  signInWithGoogle: 'الدخول بحساب Google',
  enterDepartment: 'دخول القسم',
  signingIn: 'جارٍ تسجيل الدخول...',
  signOut: 'تسجيل خروج',
  signedInAs: 'الحساب المسجل:',
  errPopupClosed: 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية. يرجى المحاولة مرة أخرى.',
  errPopupBlocked: 'قام المتصفح بحظر نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة أو فتح الرابط في المتصفح الأساسي.',
  errUnauthorizedDomain: 'هذا النطاق غير مضاف في إعدادات Firebase Auth (Authorized domains). يرجى مراجعة مدير النظام.',
  errAuthGeneric: 'تعذر تسجيل الدخول بحساب Google. يرجى المحاولة مرة أخرى.',
  errWhatsAppBrowserLogin: 'أنت تتصفح من داخل واتساب أو تطبيق آخر. انسخ الرابط وافتحه في متصفح Safari أو Chrome لتتمكن من الدخول بحساب Google.',
  pendingTitle: 'طلبك بانتظار موافقة الإدارة',
  pendingSubtitle: 'تم استلام طلب دخولك بنجاح. بعد موافقة مدير النظام وتحديد الفنادق المسموحة لك ستتمكن من استخدام التطبيق.',
  checkStatusBtn: 'تحقق من الحالة',
  checkingStatus: 'جارٍ التحقق...',
  rejectedTitle: 'تم رفض طلب الدخول',
  rejectedSubtitle: 'عذرًا، تم رفض طلب انضمامك من قبل الإدارة. تواصل مع المدير إذا كان هناك التباس.',
  disabledTitle: 'تم إيقاف هذا الحساب',
  disabledSubtitle: 'تم إيقاف صلاحية دخول هذا الحساب من قبل الإدارة. يرجى مراجعة المدير.',
  emailVerifiedRequired: 'يجب أن يكون البريد الإلكتروني في حساب Google موثّقًا للمتابعة.',
  noAllowedHotelsTitle: 'لا توجد فنادق مسموحة لحسابك حاليًا',
  noAllowedHotelsDesc: 'يرجى التواصل مع الإدارة لتحديد الفنادق المسموح لك بالعمل عليها.',

  tabAccessUsers: 'طلبات الدخول والمستخدمون',
  pendingRequestsTitle: 'طلبات الدخول المعلقة',
  pendingRequestsEmpty: 'لا توجد طلبات دخول معلقة حاليًا.',
  approvedUsersTitle: 'المستخدمون المعتمدون',
  rejectedDisabledUsersTitle: 'الحسابات الموقوفة أو المرفوضة',
  legacyStaffTitle: 'أسماء الموظفين السابقة (للسجل فقط)',
  legacyStaffNote: 'هذه الأسماء القديمة محفوظة للسجل التاريخي فقط ولا تمنح صلاحية تسجيل دخول.',
  requestDateLabel: 'تاريخ الطلب',
  approveBtn: 'قبول',
  rejectBtn: 'رفض',
  disableUserBtn: 'إيقاف الحساب',
  enableUserBtn: 'إعادة تفعيل',
  allowedHotelsLabel: 'الفنادق المسموحة',
  allHotelsAccessHint: 'المدير يملك صلاحية الوصول لجميع الفنادق تلقائيًا.',
  selectAtLeastOneHotel: 'يرجى اختيار فندق واحد على الأقل للعامل.',
  ownerAdminBadge: 'المدير الأساسي',
  ownerProtectedHint: 'حساب الإدارة الأساسي محمي ولا يمكن إيقافه أو تخفيض دوره.',
  saveUserAccessBtn: 'حفظ الصلاحيات',
  userUpdatedMsg: 'تم تحديث بيانات المستخدم بنجاح.',

  workerAccountAutoLabel: 'مسجّل تلقائيًا من حسابك',
  reviewInvoiceTitle: 'مراجعة الفاتورة قبل الحفظ',
  reviewInvoiceSubtitle: 'تأكد من الفندق والمغسلة والأصناف والكميات قبل الاعتماد النهائي.',
  confirmAndSaveBtn: 'تأكيد وحفظ',
  backToEditBtn: 'رجوع',

  inLaundryLabel: 'في المغسلة',
  overdueBadgePrefix: 'متأخرة',
  daysUnit: 'يوم',
  closeWithMissingBtn: 'إغلاق الاستلام مع نواقص',
  closeWithMissingTitle: 'تأكيد إغلاق الاستلام مع نواقص',
  closeWithMissingDesc: 'القطع التي ما زالت في المغسلة ستُسجَّل رسميًا كـ «ناقص» وتُقفل الفاتورة. هل أنت متأكد؟',
  confirmCloseWithMissing: 'نعم، إغلاق مع نواقص',
  receivingLockedBanner: 'تم إغلاق الاستلام لهذه الفاتورة. لا يمكن تعديلها إلا بعد إعادة فتحها من قِبل المدير.',
  reopenReceivingBtn: 'إعادة فتح الاستلام (المدير)',
  reopenModalTitle: 'إعادة فتح استلام الفاتورة',
  reopenModalDesc: 'أدخل سبب إعادة فتح الفاتورة لتسجيله في سجل التعديلات.',
  reasonLabel: 'السبب (إلزامي)',
  reasonPlaceholder: 'اكتب السبب بوضوح...',
  reasonRequiredErr: 'يرجى كتابة السبب أولًا (3 أحرف على الأقل).',
  confirmReopenBtn: 'تأكيد إعادة الفتح',
  receivedByInfoLabel: 'المستلم:',

  expectedReturnDateLabel: 'الاستلام المتوقع',
  fromDateLabel: 'من تاريخ',
  toDateLabel: 'إلى تاريخ',
  cancelInvoiceBtn: 'إلغاء الفاتورة',
  cancelInvoiceTitle: 'إلغاء الفاتورة',
  cancelInvoiceDesc: 'ستبقى الفاتورة في السجل بحالة «ملغاة» ولن تدخل في المجاميع ولن يُعاد استخدام رقمها أبدًا.',
  confirmCancelInvoice: 'تأكيد الإلغاء',
  cancelledByLabel: 'أُلغيت بواسطة:',
  cancelReasonLabel: 'سبب الإلغاء:',
  editQuantitiesBtn: 'تصحيح الكميات',
  editQuantitiesTitle: 'تصحيح كميات الفاتورة',
  editQuantitiesDesc: 'يمكن للمدير تصحيح كميات فاتورة لم يبدأ استلامها بعد مع حفظ السبب في سجل التعديلات.',
  saveQuantitiesBtn: 'حفظ التصحيح',
  auditLogTitle: 'سجل التعديلات',
  auditLogEmpty: 'لا توجد سجلات تعديل لهذه الفاتورة.',
  loadingAuditLog: 'جارٍ تحميل سجل التعديلات...',
  beforeLabel: 'قبل:',
  afterLabel: 'بعد:',

  yearLabel: 'السنة',
  damagedValueInfoLabel: 'قيمة التالف (للعلم فقط دون خصم)',
  missingValueInfoLabel: 'قيمة الناقص (للعلم فقط دون خصم)',
  infoOnlyNoDeduction: 'للعلم فقط دون خصم من مستحق المغسلة',
  totalInLaundry: 'ما زال في المغسلة',

  changePasscodeTitle: 'تغيير الرقم السري للمدير',
  currentPasscodeLabel: 'الرقم السري الحالي',
  newPasscodeLabel: 'الرقم السري الجديد',
  confirmPasscodeLabel: 'تأكيد الرقم السري الجديد',
  changePasscodeBtn: 'تحديث الرقم السري',
  passcodeChangedMsg: 'تم تحديث الرقم السري للمدير بنجاح.',
  errPasscodeMismatch: 'الرقم السري الجديد وتأكيده غير متطابقين.',
  errPasscodeShort: 'الرقم السري الجديد يجب ألا يقل عن 3 أحرف أو أرقام.',
  autoLockNotice: 'يُقفل وضع المدير تلقائيًا بعد 5 دقائق من عدم النشاط لحماية الإعدادات.',
  saudiMobileError: 'رقم الجوال السعودي يجب أن يتكون من 10 أرقام ويبدأ بـ 05.',
  incompletePhoneWarning: 'رقم الجوال غير مكتمل (يجب أن يكون 10 أرقام ويبدأ بـ 05)',

  navRestaurant: 'المطعم',
  restTitle: 'مطعم فندق فخر ينبع',
  restSubtitle: 'منيو الضيوف بالصور، فواتير الشراء، سحب المخزون التلقائي، وإرسال الطبق المقدّم',
  restTabMenu: 'منيو الضيوف',
  restTabServe: 'تقرير الأطباق',
  restTabPurchases: 'فواتير الشراء',
  restTabInventory: 'المنتجات المتوفرة',
  restGuestModeOn: 'وضع عرض الضيوف',
  restGuestModeOff: 'العودة لوضع الإدارة',
  restGuestBannerTitle: 'أهلًا بكم في مطعم فندق فخر ينبع',
  restGuestBannerSubtitle: 'تصفحوا قائمة أطباقنا الطازجة والمشروبات المختارة لضيوف الفندق',
  restAllCategories: 'الكل',
  restAddDishBtn: 'إضافة طبق للمنيو',
  restEditDishTitle: 'تعديل بيانات الطبق',
  restDishNameAr: 'اسم الطبق (عربي)',
  restDishNameEn: 'اسم الطبق (إنجليزي)',
  restDishDescAr: 'وصف الطبق (عربي)',
  restDishDescEn: 'وصف الطبق (إنجليزي)',
  restDishCategory: 'التصنيف',
  restDishPrice: 'السعر (ر.س)',
  restDishPhoto: 'صورة الطبق',
  restUploadPhotoBtn: 'اختيار / تصوير صورة للطبق',
  restUploadingPhoto: 'جارٍ رفع الصورة...',
  restRemovePhoto: 'إزالة الصورة',
  restPhotoHint: 'يمكنك اختيار صورة فيكتور جاهزة أو رفع صورة مخصصة للطبق',
  restVectorLibraryTitle: 'اختر صورة فيكتور للطبق',
  restCustomPhotoTitle: 'أو ارفع صورة مخصصة من جهازك',
  restEditDishPhotoTitle: 'تعديل صورة الصنف',
  restEditDishPhotoHint: 'اختر صورة فيكتور مناسبة أو ارفع صورة حقيقية من الجهاز أو الكاميرا.',
  restUseDefaultVectorBtn: 'الفيكتور الافتراضي',
  restDishIngredients: 'المنتجات المسحوبة لكل طبق من المخزون',
  restDishIngredientsHint: 'عند تقديم هذا الطبق، يتم خصم هذه الكميات تلقائيًا من المنتجات المتوفرة.',
  restAddIngredientRow: 'إضافة منتج مسحوب',
  restQtyPerDish: 'الكمية للطبق الواحد',
  restAvailableLabel: 'متاح للضيوف',
  restUnavailableLabel: 'غير متاح مؤقتًا',
  restCanPreparePrefix: 'يكفي لـ',
  restServingsUnit: 'طبق',
  restOutOfStockLabel: 'المكونات غير كافية',
  restSaveDishBtn: 'حفظ الطبق في المنيو',
  restDeleteDishTitle: 'حذف الطبق من المنيو',
  restDeleteDishDesc: 'هل أنت متأكد من حذف هذا الطبق؟ ستبقى الأطباق المقدّمة سابقًا محفوظة في السجل.',
  restServeNowBtn: 'تقديم هذا الطبق',
  restServeTitle: 'تقديم وإرسال الطبق للضيف',
  restServeSubtitle: 'عند التقديم تُخصم المكونات تلقائيًا من المنتجات المتوفرة وتُجهّز بطاقة الإرسال بالصورة والتاريخ والمبلغ',
  restChooseDishLabel: 'اختر الطبق',
  restQuantityLabel: 'الكمية',
  restRoomGuestLabel: 'رقم الغرفة / اسم الضيف (اختياري)',
  restRoomPlaceholder: 'رقم الغرفة (مثال: 204)',
  restGuestNamePlaceholder: 'اسم الضيف (اختياري)',
  restWillDeductTitle: 'سيتم سحب المنتجات التالية تلقائيًا:',
  restConfirmServeBtn: 'اعتماد التقديم وسحب المخزون',
  restServingBtn: 'جارٍ التقديم وسحب المخزون...',
  restServedSuccessMsg: 'تم تسجيل تقديم الطبق وخصم المكونات من المخزون بنجاح.',
  restRecentServedTitle: 'الأطباق التي تم تقديمها',
  restNoServedYet: 'لم يتم تسجيل أي طبق مقدّم بعد.',
  restDayLabel: 'اليوم',
  restDateLabel: 'التاريخ',
  restDishLabel: 'اسم الطبق',
  restTotalLabel: 'إجمالي المبلغ',
  restServedByLabel: 'بواسطة',
  restSendDishCardBtn: 'إرسال بطاقة الطبق بالصورة',
  restShareWhatsAppBtn: 'إرسال واتساب',
  restDownloadCardBtn: 'تحميل صورة البطاقة',
  restCopyDetailsBtn: 'نسخ البيانات',
  restPurchaseTitle: 'إدخال فاتورة شراء للمطعم',
  restPurchaseSubtitle: 'تُضاف جميع الكميات المشتراة تلقائيًا إلى رصيد المنتجات المتوفرة فور الحفظ',
  restSupplierLabel: 'اسم المورد / المتجر',
  restSupplierPlaceholder: 'مثال: أسواق ينبع المركزية',
  restInvoiceNoLabel: 'رقم الفاتورة (اختياري)',
  restInvoiceNoPlaceholder: 'يُنشأ تلقائيًا إن تُرك فارغًا',
  restPurchaseDateLabel: 'تاريخ الشراء',
  restAddPurchaseLine: 'إضافة منتج للفاتورة',
  restUnitCostLabel: 'سعر الوحدة',
  restSavePurchaseBtn: 'حفظ فاتورة الشراء وتوريد المخزون',
  restSavingPurchase: 'جارٍ حفظ الفاتورة...',
  restPurchaseSavedMsg: 'تم حفظ فاتورة الشراء وإضافة الكميات إلى المنتجات المتوفرة بنجاح.',
  restPurchasesHistoryTitle: 'سجل فواتير الشراء السابقة',
  restNoPurchasesYet: 'لا توجد فواتير شراء مسجلة بعد.',
  restInventoryTitle: 'المنتجات المتوفرة في مخزون المطعم',
  restInventorySubtitle: 'تأتي المنتجات المتوفرة تلقائيًا من تصوير فواتير الشراء، ويمكن إضافة منتج أو تعديله أو حذفه.',
  restInventoryEmptyTitle: 'لا توجد منتجات متوفرة حاليًا',
  restInventoryEmptyDesc: 'صوّر فاتورة الشراء في قسم «فواتير الشراء» لتُضاف المنتجات تلقائيًا هنا، أو أضف منتجًا يدويًا.',
  restInventoryGoScanBtn: 'تصوير فاتورة شراء',
  restAddProductBtn: 'إضافة منتج جديد',
  restProductNameAr: 'اسم المنتج (عربي)',
  restProductNameEn: 'اسم المنتج (إنجليزي)',
  restUnitLabel: 'الوحدة',
  restCurrentStockLabel: 'المتوفر حاليًا',
  restMinAlertLabel: 'حد التنبيه المنخفض',
  restLastCostLabel: 'آخر سعر شراء',
  restStockStatusOk: 'متوفر',
  restStockStatusLow: 'منخفض',
  restStockStatusOut: 'نفد',
  restQuickAddProduct: 'منتج جديد',
  restEditStockTitle: 'تعديل بيانات / رصيد المنتج',
  restDeleteProductTitle: 'تأكيد حذف المنتج',
  restDeleteProductDesc: 'هل أنت متأكد من حذف هذا المنتج من قائمة المنتجات المتوفرة؟',
  restProductDeletedMsg: 'تم حذف المنتج بنجاح.',
  restActionsCol: 'الإجراءات',
  restInsertPhotoBtn: 'إدراج صورة',
  restChangePhotoBtn: 'تغيير الصورة',
  restPhotoUpdatedMsg: 'تم تحديث صورة الصنف بنجاح.',

  workspaceLaundry: 'المغسلة',
  workspaceRestaurant: 'المطعم',
  chooseWorkspaceLabel: 'اختر القسم للدخول',
  laundryDescShort: 'تسليم واستلام المفارش والفواتير',
  restaurantDescShort: 'المنيو، الطلبات، المشتريات والمخزون',
  switchToRestaurant: 'المطعم',
  switchToLaundry: 'المغسلة',
  loginBrandTitle: 'فندق فخر ينبع',
  restOrderDishBtn: 'طلب الصنف',
  restOrderBarItems: 'أصناف في الطلب',
  restConfirmOrderBtn: 'تأكيد وإرسال الطلب',
  restClearOrderBtn: 'مسح',
  restOrderModalTitle: 'تأكيد طلب الضيف',
  restOrderModalSubtitle: 'ينتقل الطلب فورًا إلى قسم تقرير الأطباق للتجهيز وسحب المخزون',
  restSubmitOrderBtn: 'إرسال الطلب الآن',
  restSubmittingOrder: 'جارٍ إرسال الطلب...',
  restOrderSentMsg: 'تم تسجيل طلب الضيف ونقله مباشرة إلى «تقرير الأطباق».',
  restIncomingOrdersTitle: 'طلبات الضيوف الواردة من المنيو',
  restIncomingOrdersSubtitle: 'اضغط «تقديم وسحب المخزون وإرسال» لتجهيز الطبق وإصدار بطاقة الإرسال',
  restServeGuestOrderBtn: 'تقديم وسحب المخزون وإرسال',
  restCancelGuestOrderBtn: 'إلغاء الطلب',
  restOrderNumberPrefix: 'طلب ضيف',
  restOrderCancelledMsg: 'تم إلغاء طلب الضيف.',
  restTakePreparedPhotoBtn: 'تصوير الطبق بعد الإعداد (الكاميرا فقط)',
  restRetakePhotoBtn: 'إعادة التصوير بالكاميرا',
  restPreparedPhotoReady: 'تم تصوير الطبق بعد الإعداد',
  restCameraOnlyNote: 'التصوير متاح عبر الكاميرا المباشرة فقط — لا يمكن الإدراج من الاستديو',
  restCameraTitle: 'تصوير الطبق بعد الإعداد',
  restCameraCaptureBtn: 'التقاط الصورة',
  restCameraUseBtn: 'اعتماد الصورة',
  restCameraSwitchBtn: 'تبديل الكاميرا',
  restCameraDeniedErr: 'يرجى السماح بصلاحية الكاميرا في المتصفح لتصوير الطبق مباشرة.',
  restCameraUnsupportedErr: 'الكاميرا المباشرة غير متاحة على هذا الجهاز أو المتصفح.',
  restWaModalTitle: 'تم تنفيذ الطلب — إرسال بطاقة الوجبة للإدارة',
  restWaOpenBtn: 'فتح واتساب وإرسال البيانات',
  restExecPageTitle: 'قائمة تنفيذ الطلبات الواردة (متابعة الإدارة)',
  restExecPageSubtitle: 'الطلبات الواردة ثابتة ولا يمكن تعديلها — التقط صورة الطبق الحديثة بالكاميرا لحفظها مع الطلب وإرسال بطاقة الإفطار عبر واتساب',
  restExecNoPendingTitle: 'لا توجد طلبات واردة قيد التنفيذ حاليًا',
  restExecNoPendingDesc: 'عند تسجيل طلب من «منيو الضيوف» يظهر هنا مباشرة كطلب ثابت للتنفيذ والتصوير بالكاميرا.',
  restExecGoToMenuBtn: 'الانتقال إلى منيو الضيوف',
  restExecCaptureAndSendBtn: 'تصوير الطبق بالكاميرا وإرسال',
  restExecConfirmPhotoSaveBtn: 'اعتماد الصورة وحفظ وإرسال البطاقة',
  restExecLockedOrderNote: 'طلب وارد ثابت — غير قابل للتعديل',
  restNoFreshPhotoLabel: 'لم تُلتقط صورة حديثة بالكاميرا',
  restFreshPhotoOnlyLabel: 'صورة الطبق الحديثة (من الكاميرا)',
  restShareBreakfastCardBtn: 'إرسال بطاقة الطلب',
  restTapCameraHint: 'اضغط هنا لالتقاط صورة الطبق بالكاميرا',
  restRetentionNotice:
    'تُضغط الصور تلقائيًا وتُحذف الأطباق المقدمة بالصورة بعد 7 أيام، مع بقاء عمليات البيع في قسم فواتير الشراء لحساب الربح والخسارة.',
  restPnlTitle: 'مقارنة المبيعات بالمشتريات (الربح والخسارة)',
  restPnlSubtitle:
    'تبقى عمليات بيع الأطباق محفوظة هنا تلقائيًا لمقارنتها بفواتير الشراء حتى بعد حذف الصور والأطباق المقدمة كل 7 أيام.',
  restPnlPeriodAll: 'الكل',
  restPnlPeriodMonth: 'هذا الشهر',
  restPnlPeriod7d: 'آخر 7 أيام',
  restPnlTotalSales: 'إجمالي المبيعات (الأطباق)',
  restPnlTotalPurchases: 'إجمالي المشتريات (الفواتير)',
  restPnlNetResult: 'صافي الربح / الخسارة',
  restPnlStatusProfit: 'ربح',
  restPnlStatusLoss: 'خسارة',
  restPnlStatusEven: 'تعادل',
  restPnlSalesOpsUnit: 'عملية بيع',
  restPnlInvoicesUnit: 'فاتورة شراء',
  restPnlSalesLedgerTab: 'سجل مبيعات الأطباق المحفوظ',
  restPnlNoSalesYet: 'لا توجد عمليات بيع مسجلة في هذه الفترة.',
  restScanInvoiceBtn: 'التقط صورة الفاتورة',
  restUploadInvoiceBtn: 'اختيار صورة فاتورة',
  restScanInvoiceTitle: 'التقاط صورة فاتورة الشراء',
  restScanInvoiceHint:
    'التقط صورة الفاتورة لقراءة المورد والتاريخ ورقم الفاتورة والأصناف والأسعار ثم مراجعتها قبل الحفظ',
  restScanCameraNote: 'وجّه الكاميرا الخلفية بوضوح نحو الفاتورة لقراءة البيانات وعرضها للمراجعة',
  restScanConfirmBtn: 'قراءة الفاتورة للمراجعة',
  restScanningInvoice: 'جارٍ قراءة بيانات الفاتورة من الصورة لعرضها للمراجعة...',
  restScannedSuccessMsg: 'تم تأكيد وحفظ الفاتورة وتحديث المخزون والأرباح بنجاح.',
  restInvoicePhotoLabel: 'صورة الفاتورة',
  restViewInvoicePhoto: 'عرض صورة الفاتورة',
  restNewItemOption: '+ صنف جديد (يُضاف للمخزون تلقائيًا)',
  restNewItemPlaceholder: 'اسم الصنف كما في الفاتورة...',
  restNewItemAutoHint: 'صنف جديد — يُضاف تلقائيًا للمخزون عند الحفظ',
  restReviewTitle: 'مراجعة بيانات الفاتورة قبل الحفظ',
  restReviewSubtitle:
    'تحقق من البيانات المستخرجة من الصورة — لن يُحدَّث المخزون ولا الأرباح إلا بعد الضغط على «تأكيد وحفظ».',
  restConfirmSaveBtn: 'تأكيد وحفظ',
  restSavingConfirmBtn: 'جارٍ التأكيد والحفظ...',
  restRetakeInvoiceBtn: 'إعادة التصوير',
  restReviewReadOnlyNote:
    'للمراجعة فقط (لا يملك الموظف صلاحية التعديل أو الحذف) — اضغط «تأكيد وحفظ» أو «إعادة التصوير».',
  restItemsSubtotalLabel: 'مجموع الأصناف',
  restTaxAmountLabel: 'الضريبة (VAT)',
  restDiscountAmountLabel: 'الخصم',
  restPrintedTotalLabel: 'إجمالي الفاتورة المطبوع',
  restCalculatedTotalLabel: 'الإجمالي المحسوب',
  restTotalMismatchTitle: 'تنبيه: مجموع الأصناف لا يطابق إجمالي الفاتورة!',
  restTotalMismatchDetail:
    'يوجد فرق بين الإجمالي المحسوب (مجموع الأصناف + الضريبة - الخصم) وإجمالي الفاتورة المطبوع بمقدار:',
  restDuplicateInvoiceTitle: 'تنبيه: فاتورة مكررة مسجلة مسبقًا',
  restDuplicateInvoiceHint:
    'توجد فاتورة محفوظة بالفعل بنفس اسم المورد ورقم الفاتورة ولا يمكن حفظها مرة أخرى.',
  restManagerEditInvoiceBtn: 'تعديل',
  restManagerDeleteInvoiceBtn: 'حذف',
  restEditInvoiceModalTitle: 'تعديل فاتورة الشراء (صلاحية المدير)',
  restDeleteInvoiceModalTitle: 'حذف فاتورة الشراء',
  restDeleteInvoiceModalDesc:
    'سيتم حذف هذه الفاتورة وعكس تأثيرها تلقائيًا على رصيد المخزون والأرباح والخسائر. هل أنت متأكد؟',
  restPurchaseUpdatedMsg: 'تم تعديل فاتورة الشراء وتحديث المخزون والأرباح بنجاح.',
  restPurchaseDeletedMsg: 'تم حذف فاتورة الشراء وتحديث المخزون والأرباح بنجاح.',
  restInvoiceNumberShort: 'رقم الفاتورة',
  restNotSpecified: 'غير محدد',
  restManagerEditToggle: 'تعديل البيانات (المدير)',
  restFinishEditToggle: 'إنهاء التعديل',
};

const EN: UIStrings = {
  loadingApp: 'Loading Fakhr Yanbu Linen System...',
  loadError: 'Failed to load data from server.',
  retry: 'Try Again',
  navDelivery: 'Delivery',
  navReceiving: 'Receiving',
  navHistory: 'History',
  navPrices: 'Prices',
  navReports: 'Reports',
  navSettings: 'Settings',
  newInvoiceBtn: 'New Invoice',
  offlineBanner: 'You are currently offline — saving changes requires a network connection.',
  defaultWorkerName: 'Linen Staff',

  selectHotelTitle: '1. Select Hotel (Mr. / Messrs)',
  pinnedOnDevice: 'Pinned on device:',
  changeHotelBtn: 'Change Hotel',
  laundryLabel: 'Laundry',
  noLaundryAssigned: 'No laundry assigned',
  noLaundryAlertPrefix: 'No laundry is assigned to',
  noLaundryAlertSuffix: 'yet. Please assign a laundry in Settings to load prices.',
  assignLaundryNow: 'Assign Laundry Now',
  laundrySubtitle: 'Dry & Steam Cleaning for Hotel Linens',
  crestBadge: 'Home & Hotel Delivery',
  invoiceWord: 'INVOICE',
  laundryServiceTitle: 'Laundry Service',
  mrMessrs: 'Mr. / Messrs:',
  resetQuantities: 'Clear Quantities',
  deliveryDate: 'Delivery Date',
  returnDate: 'Return Date',
  workerName: 'Staff Name',
  workerPlaceholder: 'Type your name here...',
  workerPinnedOnDevice: 'Pinned on device',
  chooseWorkerFromList: 'Select from list',
  customWorkerOption: '— Type another name —',
  roomsCount: 'Rooms Count',
  optional: 'Optional',
  roomsPlaceholder: 'e.g. 12',
  invoiceNotes: 'Invoice Notes (Optional)',
  notesPlaceholder: 'Notes on stains or express items...',
  colDescription: 'Description',
  colPrice: 'Price',
  colQty: 'Qty.',
  colAmount: 'Amount',
  unpriced: 'Unpriced',
  unpricedHint: 'Set price in Settings to submit',
  unpricedBannerTitle: 'Alert: Unpriced items at',
  unpricedBannerBody: 'Cannot approve invoice until prices are set in Settings.',
  enterPriceNow: 'Set Prices Now',
  totalPieces: 'Total Pieces',
  totalAmount: 'Total',
  submittingInvoice: 'Saving invoice...',
  submitInvoicePrefix: 'Approve & Save Invoice',
  invoiceApproved: 'Invoice Approved',
  sendWhatsApp: 'Send WhatsApp to Laundry',
  print: 'Print',
  goToReceiving: 'Go to Receiving',
  newInvoice: 'New Invoice',
  piecesWord: 'pcs',
  errSelectHotel: 'Please select a hotel first.',
  errNoLaundry: 'No laundry is assigned to this hotel yet. Please assign one in Settings.',
  errWorkerRequired: 'Please enter the staff name.',
  errAtLeastOne: 'Please enter quantity for at least one item.',
  errUnpriced: 'Cannot approve invoice because some selected items are unpriced. Please set prices in Settings first.',
  errInvalidRooms: 'Invalid rooms count.',
  errSaveFailed: 'Failed to save invoice.',

  receivingTitle: 'Receive Linens from Laundry',
  receivingSubtitle: 'Enter received and damaged counts to calculate missing items automatically',
  pendingReceive: 'Pending',
  allBatches: 'All Invoices',
  noPendingBatches: 'No invoices pending receiving',
  noPendingDesc: 'All recorded invoices are fully received, or switch to All Invoices to review.',
  chooseInvoice: 'Select Invoice',
  invoiceLabel: 'Invoice',
  deliveredLabel: 'Delivered',
  receivedLabel: 'Received',
  receivedCleanLabel: 'Received Clean',
  damagedLabel: 'Damaged',
  missingLabel: 'Missing',
  expectedStatus: 'Status',
  expectedDate: 'Due',
  actualReturnDate: 'Actual Return Date',
  receiveNotes: 'Receiving Notes',
  receiveNotesPlaceholder: 'Missing reason or damage details...',
  markAllClean: 'Receive All Clean',
  whatsappShort: 'WhatsApp',
  savedPrice: 'Saved price:',
  valueLabel: 'Amount',
  saveReceiving: 'Save Receiving',
  saving: 'Saving...',
  savedReceivingMsg: 'Receiving saved successfully.',
  errNoNegative: 'Negative quantities are not allowed.',
  errExceedsDelivered: 'Received plus damaged exceeds delivered quantity.',

  historyTitle: 'Invoices History',
  shownInvoices: 'Shown invoices:',
  clearFilters: 'Clear Filters',
  searchPlaceholder: 'Search by invoice #, hotel, laundry, staff, or notes...',
  allHotels: 'All Hotels',
  allLaundries: 'All Laundries',
  allStatuses: 'All Statuses',
  noMatchingInvoices: 'No invoices match the current filters.',
  reviewReceiving: 'Review Receiving',
  recordReceiving: 'Record Receiving',
  deleteLabel: 'Delete',
  hideDetails: 'Hide Details',
  itemDetails: 'Item Details',
  deliveryNotesLabel: 'Delivery Notes:',
  receiveNotesLabel: 'Receiving Notes:',
  deleteInvoiceTitle: 'Delete Invoice',
  deleteInvoiceDesc: 'Are you sure you want to delete this invoice? This action cannot be undone.',
  confirmDeleteInvoice: 'Yes, Delete Invoice',

  pricesPageTitle: 'Laundries, Items & Prices',
  pricesPageSubtitle: 'Changing prices does not affect older invoices; leaving empty means Unpriced',
  tabPrices: 'Prices',
  tabLaundries: 'Laundries',
  tabItems: 'Items',
  workerPricesNote: 'Worker mode — view only. Price edits require Manager mode.',
  pricesOf: 'Prices for',
  sarPerPiece: 'SAR per piece',
  savePrices: 'Save Prices',
  pricesSavedMsg: 'Prices saved. New prices apply to future invoices only.',
  editLaundry: 'Edit Laundry',
  addLaundry: 'Add New Laundry',
  cancelEdit: 'Cancel Edit',
  laundryNameLabel: 'Laundry Name',
  laundryNamePlaceholder: 'e.g. Elite Laundry',
  laundryAddressLabel: 'Location / Branch',
  laundryAddressPlaceholder: 'e.g. Yanbu Al-Bahr',
  laundryPhoneLabel: 'WhatsApp Number (Optional)',
  saveChanges: 'Save Changes',
  addLaundryBtn: 'Add Laundry',
  noAddress: 'No address',
  noWhatsapp: 'No WhatsApp number',
  editLabel: 'Edit',
  editItem: 'Edit Item',
  addItem: 'Add New Item',
  itemNameArLabel: 'Arabic Item Name',
  itemNameEnLabel: 'English Item Name',
  addItemBtn: 'Add Item',
  deleteLaundryTitle: 'Confirm Delete Laundry',
  deleteItemTitle: 'Confirm Delete Item',
  confirmDeleteGeneric: 'Are you sure you want to delete this item?',
  yesDelete: 'Yes, Delete',
  setAsUnpriced: 'Mark as unpriced',

  reportsTitle: 'Monthly Laundry Reports',
  reportsSubtitle: 'Monthly statement of pieces, amounts, missing & damaged items with Excel & Print',
  exportExcel: 'Export Excel',
  printPdf: 'Print / PDF',
  monthLabel: 'Month',
  hotelLabel: 'Hotel',
  refresh: 'Refresh',
  loadingReport: 'Preparing monthly report...',
  monthlyStatementSubtitle: 'Monthly Linen & Laundry Account Statement',
  printDate: 'Print Date:',
  invoicesCount: 'Invoices',
  totalDelivered: 'Total Delivered',
  totalReceived: 'Total Received',
  totalMissing: 'Total Missing',
  totalDamaged: 'Total Damaged',
  monthlyDue: 'Monthly Total',
  noBatchesInMonth: 'No invoices recorded for this laundry in the selected month.',
  itemsMonthlySummary: 'Monthly Items Summary',
  invoicesBreakdown: 'Invoices Breakdown',
  statusCol: 'Status',
  linenOfficer: 'Linen Officer',
  laundryRep: 'Laundry Rep',
  hotelMgmt: 'Hotel Management',
  signature: 'Signature',
  approval: 'Approval',

  settingsTitle: 'Settings',
  settingsSubtitle: 'Manage hotels, laundry assignments, prices, items & staff names',
  tabHotelsAssign: 'Hotels & Laundries',
  tabLaundriesPrices: 'Prices & Laundries',
  tabStaff: 'Staff Names',
  tabGeneral: 'General',
  tabGeneralStaff: 'General & Staff',
  assignLaundryListTitle: 'Assign Laundry per Hotel',
  currentLaundryPrefix: 'Current laundry:',
  noLaundryYet: 'No laundry assigned yet',
  noLaundryOption: '— None —',
  editHotelTitle: 'Edit Hotel',
  addHotelTitle: 'Add New Hotel',
  hotelNameInput: 'Hotel Name',
  hotelNamePlaceholder: 'e.g. Fakhr 6',
  hotelPhoneInput: 'Hotel Phone (Optional)',
  hotelPhonePlaceholder: 'e.g. 0531114507',
  hotelRoomsLabel: 'Room Numbers (optional)',
  hotelRoomsPlaceholder: 'e.g. 101, 102, 103 or 101-115',
  hotelRoomsAddBtn: 'Add',
  hotelRoomsRangeLabel: 'Quick range:',
  hotelRoomsFrom: 'From',
  hotelRoomsTo: 'To',
  hotelRoomsAddRangeBtn: 'Add Range',
  hotelRoomsTotalLabel: 'Total rooms:',
  hotelRoomsClearAll: 'Clear all',
  hotelRoomsEmptyHint: 'Enter room numbers separated by commas or add a range (e.g. 101 to 115)',
  hotelRoomsCountSuffix: 'rooms',
  hotelRoomsNotAdded: 'No room numbers added yet',
  assignedLaundryInput: 'Assigned Laundry',
  chooseLaundryOption: '— Select Laundry —',
  saveHotelEdits: 'Save Hotel',
  addHotelBtn: 'Add Hotel',
  modeCardTitle: 'Device Access Mode',
  adminMode: 'Manager Mode',
  workerMode: 'Worker Mode',
  adminModeDesc: 'Manager Mode: Full access to deliveries, receiving, history deletion, hotels, laundries, prices, staff, reports & settings.',
  workerModeDesc: 'Worker Mode: Simplified delivery, receiving, history view & WhatsApp only (no price edits or deletions).',
  pwaCardTitle: 'Install Mobile App',
  pwaCardDesc: 'Install this system on your phone home screen for fast daily access.',
  groupDataTitle: 'Main Hotel / Group Info',
  groupNameLabel: 'Hotel / Group Name',
  cityLabel: 'City',
  contactPhoneLabel: 'Contact Phone (Optional)',
  noteLabel: 'Note',
  saveDataBtn: 'Save Info',
  staffTitle: 'Staff Names',
  staffSubtitle: 'Add staff names so workers can select their name quickly on the Delivery screen.',
  addStaffTitle: 'Add New Staff',
  editStaffTitle: 'Edit Staff Name',
  staffAppearInDeliveryHint: 'Active names appear automatically in the Delivery staff dropdown.',
  staffEmptyList: 'No staff names added yet.',
  staffRoleLabel: 'Role',
  staffNamePlaceholder: 'Type employee or worker name...',
  workerRole: 'Worker',
  adminRole: 'Manager',
  addBtn: 'Add Staff',
  loadingList: 'Loading list...',
  activeStatus: 'Active',
  disabledStatus: 'Disabled',
  switchToAdminHint: 'To assign laundries, edit prices, or manage staff names, switch to Manager Mode.',
  deleteHotelTitle: 'Delete Hotel',
  deleteHotelDesc: 'Are you sure you want to delete this hotel? Previous invoices remain saved in history.',
  deleteUserTitle: 'Delete Staff Member',
  adminLockTitle: 'Manager Settings Access',
  adminLockSubtitle: 'Settings are restricted to the manager. Enter the passcode to switch to Manager Mode.',
  adminPasscodeLabel: 'Manager Passcode',
  adminPasscodePlaceholder: 'Enter passcode...',
  adminUnlockBtn: 'Enter Manager Mode',
  adminLockReturnWorker: 'Return to Worker Mode (Lock Settings)',
  adminActiveBadge: 'Manager Mode Active',
  adminPasscodeWrong: 'Incorrect passcode.',

  cancel: 'Cancel',
  processing: 'Processing...',
  waTitle: 'Send Invoice via WhatsApp',
  waNoPhoneWarning: 'No WhatsApp number saved for this laundry. Enter it below to open WhatsApp.',
  waPhoneLabel: 'Laundry WhatsApp Number',
  waSavePhoneCheck: 'Save this number to laundry profile',
  waArabicNote: 'WhatsApp messages are always sent in Arabic for the group.',
  waPreviewLabel: 'Message Preview (Arabic)',
  waCopy: 'Copy Text',
  waCopied: 'Copied',
  waOpenNow: 'Open in WhatsApp',
  waEnterPhoneBtn: 'Enter Phone to Continue',
  close: 'Close',
  pwaInstalledMsg: 'The app is already installed on your device.',
  pwaInstallBtn: 'Install App',
  pwaGuideBtn: 'How to Install on Mobile',
  pwaGuideTitle: 'Install on Mobile',
  pwaIosTitle: 'On iPhone / iPad (Safari):',
  pwaIos1: 'Open the link in Safari and tap the Share button (square with up arrow) at the bottom.',
  pwaIos2: 'Scroll down and tap Add to Home Screen.',
  pwaIos3: 'Tap Add to place the app icon on your home screen.',
  pwaAndroidTitle: 'On Android (Chrome / Samsung):',
  pwaAndroid1: 'Open the browser menu (three dots ⋮ at top or bottom).',
  pwaAndroid2: 'Tap Install App or Add to Home Screen.',
  pwaAndroid3: 'Tap Install to add the icon to your home screen.',
  pwaHuaweiTitle: 'Huawei, Xiaomi, Oppo, Vivo & Honor:',
  pwaHuawei1: 'Open the link in Huawei Browser, Mi Browser, or Chrome.',
  pwaHuawei2: 'Tap the menu (☰ or ⋮) and choose Add to Home Screen or Add Shortcut.',
  pwaHuawei3: 'If prompted for Home Screen Shortcut permission on Huawei/Xiaomi, allow it and tap Add.',
  pwaTabIos: 'iPhone',
  pwaTabAndroid: 'Android',
  pwaTabHuawei: 'Huawei & CN',
  pwaInAppTip: 'It looks like you opened this inside an app (such as WhatsApp). Copy the link and open it in Safari (iPhone) or Chrome / your phone browser to install.',
  pwaCopyLink: 'Copy App Link',
  pwaLinkCopied: 'Link Copied',
  ok: 'OK',

  appSystemName: 'Fakhr Yanbu Linen System',
  loginTitle: 'Fakhr Yanbu Linen System',
  loginSubtitle: 'Sign in with your approved Google account to manage linen deliveries and receiving.',
  signInWithGoogle: 'Sign in with Google',
  enterDepartment: 'Enter Department',
  signingIn: 'Signing in...',
  signOut: 'Sign Out',
  signedInAs: 'Signed in as:',
  errPopupClosed: 'The sign-in popup was closed before completing. Please try again.',
  errPopupBlocked: 'Sign-in popup was blocked by your browser. Please allow popups or open the link in Safari/Chrome.',
  errUnauthorizedDomain: 'This domain is not authorized in Firebase Auth settings. Please contact the administrator.',
  errAuthGeneric: 'Unable to sign in with Google. Please try again.',
  errWhatsAppBrowserLogin: 'You opened this inside WhatsApp or another app. Copy the link and open it in Safari or Chrome to sign in with Google.',
  pendingTitle: 'Your request is awaiting management approval',
  pendingSubtitle: 'Your access request has been received. Once the manager approves your account and assigns hotels, you can start using the app.',
  checkStatusBtn: 'Check Status',
  checkingStatus: 'Checking...',
  rejectedTitle: 'Access Request Rejected',
  rejectedSubtitle: 'Sorry, your access request was rejected by management. Contact the manager if you believe this is a mistake.',
  disabledTitle: 'Account Disabled',
  disabledSubtitle: 'This account has been disabled by management. Please contact your manager.',
  emailVerifiedRequired: 'Your Google account email must be verified to continue.',
  noAllowedHotelsTitle: 'No Hotels Assigned to Your Account',
  noAllowedHotelsDesc: 'Please contact management to assign your allowed hotel(s).',

  tabAccessUsers: 'Access & Users',
  pendingRequestsTitle: 'Pending Access Requests',
  pendingRequestsEmpty: 'No pending access requests.',
  approvedUsersTitle: 'Approved Users',
  rejectedDisabledUsersTitle: 'Disabled & Rejected Accounts',
  legacyStaffTitle: 'Legacy Staff Names (History Only)',
  legacyStaffNote: 'These older staff records are kept for history only and do not grant sign-in access.',
  requestDateLabel: 'Requested',
  approveBtn: 'Approve',
  rejectBtn: 'Reject',
  disableUserBtn: 'Disable',
  enableUserBtn: 'Re-enable',
  allowedHotelsLabel: 'Allowed Hotels',
  allHotelsAccessHint: 'Managers automatically have access to all hotels.',
  selectAtLeastOneHotel: 'Select at least one hotel for a worker.',
  ownerAdminBadge: 'Owner Admin',
  ownerProtectedHint: 'The primary owner account cannot be disabled, rejected, or demoted.',
  saveUserAccessBtn: 'Save Access',
  userUpdatedMsg: 'User access updated successfully.',

  workerAccountAutoLabel: 'Filled automatically from your account',
  reviewInvoiceTitle: 'Review Invoice Before Saving',
  reviewInvoiceSubtitle: 'Verify the hotel, laundry, items, and quantities before final submission.',
  confirmAndSaveBtn: 'Confirm & Save',
  backToEditBtn: 'Back',

  inLaundryLabel: 'In Laundry',
  overdueBadgePrefix: 'Overdue',
  daysUnit: 'days',
  closeWithMissingBtn: 'Close Receiving with Missing',
  closeWithMissingTitle: 'Confirm Closing with Missing Items',
  closeWithMissingDesc: 'Remaining items still in the laundry will be marked officially as Missing and the invoice will lock. Continue?',
  confirmCloseWithMissing: 'Yes, Close with Missing',
  receivingLockedBanner: 'Receiving is locked for this invoice. Only a manager can reopen it with a reason.',
  reopenReceivingBtn: 'Reopen Receiving (Manager)',
  reopenModalTitle: 'Reopen Invoice Receiving',
  reopenModalDesc: 'Provide a reason for reopening this invoice; it will be recorded in the audit log.',
  reasonLabel: 'Reason (Required)',
  reasonPlaceholder: 'Enter clear reason...',
  reasonRequiredErr: 'Please enter a reason (at least 3 characters).',
  confirmReopenBtn: 'Confirm Reopen',
  receivedByInfoLabel: 'Received by:',

  expectedReturnDateLabel: 'Expected Return',
  fromDateLabel: 'From Date',
  toDateLabel: 'To Date',
  cancelInvoiceBtn: 'Cancel Invoice',
  cancelInvoiceTitle: 'Cancel Invoice',
  cancelInvoiceDesc: 'The invoice stays in history as Cancelled, is excluded from totals, and its number is never reused.',
  confirmCancelInvoice: 'Confirm Cancel',
  cancelledByLabel: 'Cancelled by:',
  cancelReasonLabel: 'Cancel reason:',
  editQuantitiesBtn: 'Correct Quantities',
  editQuantitiesTitle: 'Correct Invoice Quantities',
  editQuantitiesDesc: 'Managers can adjust quantities before receiving starts. Changes are logged in the audit trail.',
  saveQuantitiesBtn: 'Save Correction',
  auditLogTitle: 'Audit Log',
  auditLogEmpty: 'No audit entries recorded for this invoice.',
  loadingAuditLog: 'Loading audit log...',
  beforeLabel: 'Before:',
  afterLabel: 'After:',

  yearLabel: 'Year',
  damagedValueInfoLabel: 'Damaged Value (Info Only, No Deduction)',
  missingValueInfoLabel: 'Missing Value (Info Only, No Deduction)',
  infoOnlyNoDeduction: 'Informational only — not deducted from laundry due',
  totalInLaundry: 'Still in Laundry',

  changePasscodeTitle: 'Change Manager Passcode',
  currentPasscodeLabel: 'Current Passcode',
  newPasscodeLabel: 'New Passcode',
  confirmPasscodeLabel: 'Confirm New Passcode',
  changePasscodeBtn: 'Update Passcode',
  passcodeChangedMsg: 'Manager passcode updated successfully.',
  errPasscodeMismatch: 'New passcode and confirmation do not match.',
  errPasscodeShort: 'New passcode must be at least 3 characters.',
  autoLockNotice: 'Manager mode locks automatically after 5 minutes of inactivity.',
  saudiMobileError: 'Saudi mobile number must be 10 digits starting with 05.',
  incompletePhoneWarning: 'Incomplete mobile number (must be 10 digits starting with 05)',

  navRestaurant: 'Restaurant',
  restTitle: 'Fakhr Yanbu Hotel Restaurant',
  restSubtitle: 'Guest photo menu, purchase invoices, automatic stock deduction, and dish dispatch cards',
  restTabMenu: 'Guest Menu',
  restTabServe: 'Dishes Report',
  restTabPurchases: 'Purchase Invoices',
  restTabInventory: 'Available Stock',
  restGuestModeOn: 'Guest Menu View',
  restGuestModeOff: 'Back to Staff View',
  restGuestBannerTitle: 'Welcome to Fakhr Yanbu Hotel Restaurant',
  restGuestBannerSubtitle: 'Browse our freshly prepared hotel dishes and beverages',
  restAllCategories: 'All',
  restAddDishBtn: 'Add Menu Dish',
  restEditDishTitle: 'Edit Dish Details',
  restDishNameAr: 'Dish Name (Arabic)',
  restDishNameEn: 'Dish Name (English)',
  restDishDescAr: 'Description (Arabic)',
  restDishDescEn: 'Description (English)',
  restDishCategory: 'Category',
  restDishPrice: 'Price (SAR)',
  restDishPhoto: 'Dish Photo',
  restUploadPhotoBtn: 'Choose / Capture Dish Photo',
  restUploadingPhoto: 'Uploading photo...',
  restRemovePhoto: 'Remove Photo',
  restPhotoHint: 'Choose a vector illustration or upload a custom dish photo',
  restVectorLibraryTitle: 'Choose a Vector Illustration',
  restCustomPhotoTitle: 'Or upload a custom photo from your device',
  restEditDishPhotoTitle: 'Edit Dish Image',
  restEditDishPhotoHint: 'Pick a vector illustration or upload a custom photo from your device or camera.',
  restUseDefaultVectorBtn: 'Default Vector',
  restDishIngredients: 'Inventory Products Deducted per Dish',
  restDishIngredientsHint: 'These quantities are automatically deducted from available stock when serving this dish.',
  restAddIngredientRow: 'Add Ingredient',
  restQtyPerDish: 'Qty per Dish',
  restAvailableLabel: 'Available',
  restUnavailableLabel: 'Unavailable',
  restCanPreparePrefix: 'Stock for',
  restServingsUnit: 'servings',
  restOutOfStockLabel: 'Insufficient Stock',
  restSaveDishBtn: 'Save Menu Dish',
  restDeleteDishTitle: 'Delete Dish from Menu',
  restDeleteDishDesc: 'Are you sure you want to delete this dish? Previous served orders remain in history.',
  restServeNowBtn: 'Serve Dish',
  restServeTitle: 'Serve & Dispatch Dish',
  restServeSubtitle: 'Automatically deducts ingredients from stock and prepares a shareable card with dish photo, day, date, and total',
  restChooseDishLabel: 'Select Dish',
  restQuantityLabel: 'Quantity',
  restRoomGuestLabel: 'Room / Guest (Optional)',
  restRoomPlaceholder: 'Room No. (e.g. 204)',
  restGuestNamePlaceholder: 'Guest Name (Optional)',
  restWillDeductTitle: 'Products to be deducted automatically:',
  restConfirmServeBtn: 'Confirm Serve & Deduct Stock',
  restServingBtn: 'Serving & deducting stock...',
  restServedSuccessMsg: 'Dish served and ingredients deducted from stock successfully.',
  restRecentServedTitle: 'Served Dishes',
  restNoServedYet: 'No served dishes recorded yet.',
  restDayLabel: 'Day',
  restDateLabel: 'Date',
  restDishLabel: 'Dish Name',
  restTotalLabel: 'Total Amount',
  restServedByLabel: 'By',
  restSendDishCardBtn: 'Share Dish Card (Photo)',
  restShareWhatsAppBtn: 'Send WhatsApp',
  restDownloadCardBtn: 'Download Card Image',
  restCopyDetailsBtn: 'Copy Details',
  restPurchaseTitle: 'Enter Restaurant Purchase Invoice',
  restPurchaseSubtitle: 'Purchased quantities are automatically added to available restaurant stock upon saving',
  restSupplierLabel: 'Supplier / Store Name',
  restSupplierPlaceholder: 'e.g. Yanbu Central Market',
  restInvoiceNoLabel: 'Invoice Number (Optional)',
  restInvoiceNoPlaceholder: 'Auto-generated if left blank',
  restPurchaseDateLabel: 'Purchase Date',
  restAddPurchaseLine: 'Add Product Line',
  restUnitCostLabel: 'Unit Cost',
  restSavePurchaseBtn: 'Save Purchase Invoice & Add Stock',
  restSavingPurchase: 'Saving invoice...',
  restPurchaseSavedMsg: 'Purchase invoice saved and stock updated successfully.',
  restPurchasesHistoryTitle: 'Purchase Invoice History',
  restNoPurchasesYet: 'No purchase invoices recorded yet.',
  restInventoryTitle: 'Available Restaurant Products',
  restInventorySubtitle: 'Products are added automatically from photographed purchase invoices, and you can add, edit, or delete any product.',
  restInventoryEmptyTitle: 'No available products yet',
  restInventoryEmptyDesc: 'Photograph a purchase invoice in Purchase Invoices to populate products automatically, or add a product manually.',
  restInventoryGoScanBtn: 'Capture Purchase Invoice',
  restAddProductBtn: 'Add New Product',
  restProductNameAr: 'Product Name (Arabic)',
  restProductNameEn: 'Product Name (English)',
  restUnitLabel: 'Unit',
  restCurrentStockLabel: 'Available Stock',
  restMinAlertLabel: 'Low Stock Alert',
  restLastCostLabel: 'Last Cost',
  restStockStatusOk: 'In Stock',
  restStockStatusLow: 'Low Stock',
  restStockStatusOut: 'Out of Stock',
  restQuickAddProduct: 'New Product',
  restEditStockTitle: 'Edit Product / Stock',
  restDeleteProductTitle: 'Confirm Delete Product',
  restDeleteProductDesc: 'Are you sure you want to remove this product from available inventory?',
  restProductDeletedMsg: 'Product deleted successfully.',
  restActionsCol: 'Actions',
  restInsertPhotoBtn: 'Insert Photo',
  restChangePhotoBtn: 'Change Photo',
  restPhotoUpdatedMsg: 'Dish photo updated successfully.',

  workspaceLaundry: 'Laundry',
  workspaceRestaurant: 'Restaurant',
  chooseWorkspaceLabel: 'Choose Department to Enter',
  laundryDescShort: 'Linen delivery, receiving & invoices',
  restaurantDescShort: 'Guest menu, orders, purchases & stock',
  switchToRestaurant: 'Restaurant',
  switchToLaundry: 'Laundry',
  loginBrandTitle: 'Fakhr Yanbu Hotel',
  restOrderDishBtn: 'Order Item',
  restOrderBarItems: 'items in order',
  restConfirmOrderBtn: 'Confirm & Send Order',
  restClearOrderBtn: 'Clear',
  restOrderModalTitle: 'Confirm Guest Order',
  restOrderModalSubtitle: 'The order transfers immediately to Dishes Report for preparation and stock deduction',
  restSubmitOrderBtn: 'Place Order Now',
  restSubmittingOrder: 'Sending order...',
  restOrderSentMsg: 'Guest order sent and transferred to Dishes Report.',
  restIncomingOrdersTitle: 'Incoming Guest Menu Orders',
  restIncomingOrdersSubtitle: 'Tap Serve & Deduct Stock to fulfill the dish and generate its dispatch card',
  restServeGuestOrderBtn: 'Serve, Deduct Stock & Dispatch',
  restCancelGuestOrderBtn: 'Cancel Order',
  restOrderNumberPrefix: 'Guest Order',
  restOrderCancelledMsg: 'Guest order cancelled.',
  restTakePreparedPhotoBtn: 'Photograph Prepared Dish (Camera Only)',
  restRetakePhotoBtn: 'Retake with Camera',
  restPreparedPhotoReady: 'Prepared dish photo captured',
  restCameraOnlyNote: 'Live camera capture only — gallery upload is disabled',
  restCameraTitle: 'Capture Prepared Dish',
  restCameraCaptureBtn: 'Capture Photo',
  restCameraUseBtn: 'Use Photo',
  restCameraSwitchBtn: 'Switch Camera',
  restCameraDeniedErr: 'Please allow camera permission in your browser to photograph the dish.',
  restCameraUnsupportedErr: 'Live camera is not available on this device or browser.',
  restWaModalTitle: 'Order Fulfilled — Send Meal Card to Management',
  restWaOpenBtn: 'Open WhatsApp & Send Text',
  restExecPageTitle: 'Incoming Orders Execution List (Management Tracking)',
  restExecPageSubtitle: 'Incoming guest orders are locked and non-editable — capture a live camera photo of the prepared dish to save and send the meal card via WhatsApp',
  restExecNoPendingTitle: 'No incoming orders pending execution',
  restExecNoPendingDesc: 'Orders placed from the Guest Menu appear here automatically as locked execution items ready for live camera capture.',
  restExecGoToMenuBtn: 'Go to Guest Menu',
  restExecCaptureAndSendBtn: 'Capture Live Photo & Send',
  restExecConfirmPhotoSaveBtn: 'Confirm Photo, Save & Send Card',
  restExecLockedOrderNote: 'Locked incoming order — read-only',
  restNoFreshPhotoLabel: 'No live camera photo captured',
  restFreshPhotoOnlyLabel: 'Live prepared dish photo (Camera)',
  restShareBreakfastCardBtn: 'Send Order Card',
  restTapCameraHint: 'Tap here to capture dish photo with camera',
  restRetentionNotice:
    'Photos are auto-compressed and served dishes with photos are deleted after 7 days; sales remain saved in Purchases for Profit & Loss.',
  restPnlTitle: 'Sales vs. Purchases (Profit & Loss)',
  restPnlSubtitle:
    'Dish sales stay permanently saved here for Profit & Loss tracking even after served dish cards and photos are auto-purged every 7 days.',
  restPnlPeriodAll: 'All Time',
  restPnlPeriodMonth: 'This Month',
  restPnlPeriod7d: 'Last 7 Days',
  restPnlTotalSales: 'Total Dish Sales',
  restPnlTotalPurchases: 'Total Purchases',
  restPnlNetResult: 'Net Profit / Loss',
  restPnlStatusProfit: 'Profit',
  restPnlStatusLoss: 'Loss',
  restPnlStatusEven: 'Break-even',
  restPnlSalesOpsUnit: 'sales',
  restPnlInvoicesUnit: 'invoices',
  restPnlSalesLedgerTab: 'Retained Dish Sales Ledger',
  restPnlNoSalesYet: 'No dish sales recorded for this period.',
  restScanInvoiceBtn: 'Capture Invoice Photo',
  restUploadInvoiceBtn: 'Upload Invoice Image',
  restScanInvoiceTitle: 'Capture Purchase Invoice',
  restScanInvoiceHint:
    'Capture the invoice to read supplier, date, invoice number, items, and prices, then review before saving',
  restScanCameraNote: 'Point the rear camera clearly at the invoice to read and review before saving',
  restScanConfirmBtn: 'Read Invoice for Review',
  restScanningInvoice: 'Reading invoice details from photo for review...',
  restScannedSuccessMsg: 'Invoice confirmed and saved; stock and profit/loss updated.',
  restInvoicePhotoLabel: 'Invoice Photo',
  restViewInvoicePhoto: 'View Invoice Photo',
  restNewItemOption: '+ New Item (Auto-added to Stock)',
  restNewItemPlaceholder: 'Item name from invoice...',
  restNewItemAutoHint: 'New item — auto-added to stock on save',
  restReviewTitle: 'Review Purchase Invoice Before Saving',
  restReviewSubtitle:
    'Verify the extracted invoice details — stock and profit/loss will only update after clicking "Confirm & Save".',
  restConfirmSaveBtn: 'Confirm & Save',
  restSavingConfirmBtn: 'Confirming & Saving...',
  restRetakeInvoiceBtn: 'Retake Photo',
  restReviewReadOnlyNote:
    'Read-only review for staff (editing and deletion are restricted to the manager) — Confirm & Save or Retake Photo.',
  restItemsSubtotalLabel: 'Items Subtotal',
  restTaxAmountLabel: 'Tax (VAT)',
  restDiscountAmountLabel: 'Discount',
  restPrintedTotalLabel: 'Printed Invoice Total',
  restCalculatedTotalLabel: 'Calculated Total',
  restTotalMismatchTitle: 'Warning: Items total does not match the invoice total!',
  restTotalMismatchDetail:
    'There is a mismatch between the calculated total (items + tax - discount) and the printed invoice total of:',
  restDuplicateInvoiceTitle: 'Warning: Duplicate Invoice Detected',
  restDuplicateInvoiceHint:
    'An invoice with the same supplier name and invoice number already exists and cannot be saved again.',
  restManagerEditInvoiceBtn: 'Edit',
  restManagerDeleteInvoiceBtn: 'Delete',
  restEditInvoiceModalTitle: 'Edit Purchase Invoice (Manager Only)',
  restDeleteInvoiceModalTitle: 'Delete Purchase Invoice',
  restDeleteInvoiceModalDesc:
    'This invoice will be deleted and its quantities and cost will be automatically reversed from stock and profit/loss. Continue?',
  restPurchaseUpdatedMsg: 'Purchase invoice updated; stock and profit/loss recalculated.',
  restPurchaseDeletedMsg: 'Purchase invoice deleted; stock and profit/loss updated.',
  restInvoiceNumberShort: 'Invoice No.',
  restNotSpecified: 'Not specified',
  restManagerEditToggle: 'Edit Data (Manager)',
  restFinishEditToggle: 'Done Editing',
};

const HI: UIStrings = {
  loadingApp: 'फखर यानबू लिनन सिस्टम लोड हो रहा है...',
  loadError: 'सर्वर से डेटा लोड नहीं हो सका।',
  retry: 'पुनः प्रयास करें',
  navDelivery: 'डिलीवरी',
  navReceiving: 'प्राप्ति',
  navHistory: 'इतिहास',
  navPrices: 'दरें',
  navReports: 'रिपोर्ट',
  navSettings: 'सेटिंग्स',
  newInvoiceBtn: 'नया बिल',
  offlineBanner: 'आप अभी ऑफ़लाइन हैं — सेव करने के लिए इंटरनेट आवश्यक है।',
  defaultWorkerName: 'लिनन कर्मचारी',

  selectHotelTitle: '1. होटल चुनें',
  pinnedOnDevice: 'आपके फ़ोन पर पिन:',
  changeHotelBtn: 'होटल बदलें',
  laundryLabel: 'लॉन्ड्री',
  noLaundryAssigned: 'कोई लॉन्ड्री नहीं जुड़ी',
  noLaundryAlertPrefix: 'होटल',
  noLaundryAlertSuffix: 'के लिए अभी कोई लॉन्ड्री नहीं जुड़ी है। कृपया सेटिंग्स से लॉन्ड्री चुनें।',
  assignLaundryNow: 'लॉन्ड्री जोड़ें',
  laundrySubtitle: 'होटल चादर और कपड़ों की धुलाई व सफाई सेवा',
  crestBadge: 'होम और होटल डिलीवरी',
  invoiceWord: 'बिल',
  laundryServiceTitle: 'लॉन्ड्री सेवा',
  mrMessrs: 'होटल:',
  resetQuantities: 'मात्रा रीसेट करें',
  deliveryDate: 'डिलीवरी तारीख',
  returnDate: 'वापसी तारीख',
  workerName: 'कर्मचारी का नाम',
  workerPlaceholder: 'अपना नाम यहाँ लिखें...',
  workerPinnedOnDevice: 'फ़ोन पर पिन',
  chooseWorkerFromList: 'सूची से चुनें',
  customWorkerOption: '— दूसरा नाम लिखें —',
  roomsCount: 'कमरे',
  optional: 'वैकल्पिक',
  roomsPlaceholder: 'जैसे: 12',
  invoiceNotes: 'नोट्स (वैकल्पिक)',
  notesPlaceholder: 'दाग या ज़रूरी कपड़ों के बारे में नोट्स...',
  colDescription: 'विवरण',
  colPrice: 'दर',
  colQty: 'मात्रा',
  colAmount: 'राशि',
  unpriced: 'मूल्य नहीं',
  unpricedHint: 'सेटिंग्स में मूल्य दर्ज करें',
  unpricedBannerTitle: 'चेतावनी: इन वस्तुओं का मूल्य दर्ज नहीं है:',
  unpricedBannerBody: 'सेटिंग्स में मूल्य दर्ज करने से पहले बिल सेव नहीं हो सकता।',
  enterPriceNow: 'मूल्य दर्ज करें',
  totalPieces: 'कुल पीस',
  totalAmount: 'कुल राशि',
  submittingInvoice: 'बिल सेव हो रहा है...',
  submitInvoicePrefix: 'बिल सेव करें',
  invoiceApproved: 'बिल सेव हो गया',
  sendWhatsApp: 'लॉन्ड्री को व्हाट्सऐप भेजें',
  print: 'प्रिंट',
  goToReceiving: 'प्राप्ति पर जाएं',
  newInvoice: 'नया बिल',
  piecesWord: 'पीस',
  errSelectHotel: 'कृपया पहले होटल चुनें।',
  errNoLaundry: 'इस होटल के लिए कोई लॉन्ड्री नहीं जुड़ी है। कृपया सेटिंग्स से चुनें।',
  errWorkerRequired: 'कृपया कर्मचारी का नाम दर्ज करें।',
  errAtLeastOne: 'कृपया कम से कम एक वस्तु की मात्रा चुनें।',
  errUnpriced: 'कुछ चुनी गई वस्तुओं का मूल्य दर्ज नहीं है। कृपया सेटिंग्स में मूल्य दर्ज करें।',
  errInvalidRooms: 'कमरों की संख्या अमान्य है।',
  errSaveFailed: 'बिल सेव नहीं हो सका।',

  receivingTitle: 'लॉन्ड्री से कपड़ों की प्राप्ति',
  receivingSubtitle: 'प्राप्त और खराब मात्रा दर्ज करें, कम मात्रा अपने आप निकलेगी',
  pendingReceive: 'बाकी बिल',
  allBatches: 'सभी बिल',
  noPendingBatches: 'अभी कोई बिल प्राप्ति के लिए बाकी नहीं है',
  noPendingDesc: 'सभी बिल पूरे प्राप्त हो चुके हैं, या देखने के लिए सभी बिल चुनें।',
  chooseInvoice: 'बिल चुनें',
  invoiceLabel: 'बिल',
  deliveredLabel: 'दिया गया',
  receivedLabel: 'प्राप्त',
  receivedCleanLabel: 'सही प्राप्त',
  damagedLabel: 'खराब',
  missingLabel: 'कम',
  expectedStatus: 'स्थिति',
  expectedDate: 'वापसी',
  actualReturnDate: 'वास्तविक वापसी तारीख',
  receiveNotes: 'प्राप्ति नोट्स',
  receiveNotesPlaceholder: 'कम या खराब होने का विवरण...',
  markAllClean: 'सब सही प्राप्त',
  whatsappShort: 'व्हाट्सऐप',
  savedPrice: 'दर्ज मूल्य:',
  valueLabel: 'राशि',
  saveReceiving: 'प्राप्ति सेव करें',
  saving: 'सेव हो रहा है...',
  savedReceivingMsg: 'प्राप्ति सफलतापूर्वक सेव हो गई।',
  errNoNegative: 'ऋणात्मक संख्या मान्य नहीं है।',
  errExceedsDelivered: 'प्राप्त और खराब का योग दी गई मात्रा से अधिक है।',

  historyTitle: 'बिल इतिहास',
  shownInvoices: 'दिखाए गए बिल:',
  clearFilters: 'फ़िल्टर हटाएं',
  searchPlaceholder: 'बिल नंबर, होटल, लॉन्ड्री, कर्मचारी या नोट्स खोजें...',
  allHotels: 'सभी होटल',
  allLaundries: 'सभी लॉन्ड्री',
  allStatuses: 'सभी स्थितियाँ',
  noMatchingInvoices: 'इस खोज से कोई बिल नहीं मिला।',
  reviewReceiving: 'प्राप्ति देखें',
  recordReceiving: 'प्राप्ति दर्ज करें',
  deleteLabel: 'हटाएं',
  hideDetails: 'विवरण छुपाएं',
  itemDetails: 'वस्तु विवरण',
  deliveryNotesLabel: 'डिलीवरी नोट्स:',
  receiveNotesLabel: 'प्राप्ति नोट्स:',
  deleteInvoiceTitle: 'बिल हटाएं',
  deleteInvoiceDesc: 'क्या आप इस बिल को हटाना चाहते हैं? यह वापस नहीं आएगा।',
  confirmDeleteInvoice: 'हाँ, हटाएं',

  pricesPageTitle: 'लॉन्ड्री, वस्तुएं और दरें',
  pricesPageSubtitle: 'दरें बदलने से पुराने बिल नहीं बदलते; खाली छोड़ने का मतलब «मूल्य नहीं» है',
  tabPrices: 'दरें',
  tabLaundries: 'लॉन्ड्री',
  tabItems: 'वस्तुएं',
  workerPricesNote: 'कर्मचारी मोड — केवल देखने के लिए। बदलाव के लिए मैनेजर मोड चुनें।',
  pricesOf: 'दरें:',
  sarPerPiece: 'प्रति पीस रियाल',
  savePrices: 'दरें सेव करें',
  pricesSavedMsg: 'दरें सेव हो गईं। नई दरें अगले बिल पर लागू होंगी।',
  editLaundry: 'लॉन्ड्री संपादित करें',
  addLaundry: 'नई लॉन्ड्री जोड़ें',
  cancelEdit: 'रद्द करें',
  laundryNameLabel: 'लॉन्ड्री का नाम',
  laundryNamePlaceholder: 'जैसे: नई लॉन्ड्री',
  laundryAddressLabel: 'पता / शाखा',
  laundryAddressPlaceholder: 'जैसे: यानबू',
  laundryPhoneLabel: 'व्हाट्सऐप नंबर (वैकल्पिक)',
  saveChanges: 'बदलाव सेव करें',
  addLaundryBtn: 'लॉन्ड्री जोड़ें',
  noAddress: 'कोई पता नहीं',
  noWhatsapp: 'कोई नंबर नहीं',
  editLabel: 'बदलें',
  editItem: 'वस्तु बदलें',
  addItem: 'नई वस्तु जोड़ें',
  itemNameArLabel: 'अरबी नाम',
  itemNameEnLabel: 'अंग्रेज़ी नाम',
  addItemBtn: 'वस्तु जोड़ें',
  deleteLaundryTitle: 'लॉन्ड्री हटाएं',
  deleteItemTitle: 'वस्तु हटाएं',
  confirmDeleteGeneric: 'क्या आप इसे हटाना चाहते हैं?',
  yesDelete: 'हाँ, हटाएं',
  setAsUnpriced: 'मूल्य खाली करें',

  reportsTitle: 'मासिक लॉन्ड्री रिपोर्ट',
  reportsSubtitle: 'मासिक पीस, राशि, कम और खराब विवरण — एक्सेल और प्रिंट के साथ',
  exportExcel: 'एक्सेल डाउनलोड',
  printPdf: 'प्रिंट',
  monthLabel: 'महीना',
  hotelLabel: 'होटल',
  refresh: 'रिफ्रेश',
  loadingReport: 'रिपोर्ट तैयार हो रही है...',
  monthlyStatementSubtitle: 'मासिक लॉन्ड्री और चादर खाता विवरण',
  printDate: 'प्रिंट तारीख:',
  invoicesCount: 'कुल बिल',
  totalDelivered: 'कुल दिया',
  totalReceived: 'कुल प्राप्त',
  totalMissing: 'कुल कम',
  totalDamaged: 'कुल खराब',
  monthlyDue: 'मासिक राशि',
  noBatchesInMonth: 'इस महीने के लिए इस लॉन्ड्री में कोई बिल नहीं है।',
  itemsMonthlySummary: 'मासिक वस्तु सारांश',
  invoicesBreakdown: 'बिल विवरण',
  statusCol: 'स्थिति',
  linenOfficer: 'लिनन प्रभारी',
  laundryRep: 'लॉन्ड्री प्रतिनिधि',
  hotelMgmt: 'होटल प्रबंधन',
  signature: 'हस्ताक्षर',
  approval: 'स्वीकृति',

  settingsTitle: 'सेटिंग्स',
  settingsSubtitle: 'होटल को लॉन्ड्री जोड़ें, दरें व वस्तुएं बदलें और कर्मचारियों के नाम जोड़ें',
  tabHotelsAssign: 'होटल और लॉन्ड्री',
  tabLaundriesPrices: 'दरें और लॉन्ड्री',
  tabStaff: 'कर्मचारी नाम',
  tabGeneral: 'सामान्य',
  tabGeneralStaff: 'सामान्य और स्टाफ',
  assignLaundryListTitle: 'प्रत्येक होटल की लॉन्ड्री चुनें',
  currentLaundryPrefix: 'वर्तमान लॉन्ड्री:',
  noLaundryYet: 'कोई लॉन्ड्री नहीं जुड़ी',
  noLaundryOption: '— कोई नहीं —',
  editHotelTitle: 'होटल बदलें',
  addHotelTitle: 'नया होटल जोड़ें',
  hotelNameInput: 'होटल का नाम',
  hotelNamePlaceholder: 'जैसे: फखर 6',
  hotelPhoneInput: 'होटल फ़ोन नंबर (वैकल्पिक)',
  hotelPhonePlaceholder: 'जैसे: 0531114507',
  hotelRoomsLabel: 'कमरा नंबर (वैकल्पिक)',
  hotelRoomsPlaceholder: 'जैसे: 101, 102, 103 या 101-115',
  hotelRoomsAddBtn: 'जोड़ें',
  hotelRoomsRangeLabel: 'त्वरित रेंज:',
  hotelRoomsFrom: 'से',
  hotelRoomsTo: 'तक',
  hotelRoomsAddRangeBtn: 'रेंज जोड़ें',
  hotelRoomsTotalLabel: 'कुल कमरे:',
  hotelRoomsClearAll: 'सभी हटाएँ',
  hotelRoomsEmptyHint: 'कॉमा से अलग कमरा नंबर लिखें या रेंज जोड़ें (जैसे 101 से 115)',
  hotelRoomsCountSuffix: 'कमरे',
  hotelRoomsNotAdded: 'अभी तक कमरा नंबर नहीं जोड़े गए',
  assignedLaundryInput: 'इस होटल की लॉन्ड्री',
  chooseLaundryOption: '— लॉन्ड्री चुनें —',
  saveHotelEdits: 'होटल सेव करें',
  addHotelBtn: 'होटल जोड़ें',
  modeCardTitle: 'इस डिवाइस का मोड',
  adminMode: 'मैनेजर मोड',
  workerMode: 'कर्मचारी मोड',
  adminModeDesc: 'मैनेजर मोड: सभी अधिकार (डिलीवरी, प्राप्ति, हटाना, होटल, लॉन्ड्री, दरें, कर्मचारी और रिपोर्ट)।',
  workerModeDesc: 'कर्मचारी मोड: केवल डिलीवरी, प्राप्ति, इतिहास देखना और व्हाट्सऐप भेजना।',
  pwaCardTitle: 'मोबाइल ऐप इंस्टॉल करें',
  pwaCardDesc: 'तेज़ उपयोग के लिए इसे अपने फ़ोन की होम स्क्रीन पर जोड़ें।',
  groupDataTitle: 'मुख्य होटल / समूह विवरण',
  groupNameLabel: 'होटल / समूह का नाम',
  cityLabel: 'शहर',
  contactPhoneLabel: 'फ़ोन नंबर (वैकल्पिक)',
  noteLabel: 'नोट',
  saveDataBtn: 'डेटा सेव करें',
  staffTitle: 'कर्मचारियों के नाम',
  staffSubtitle: 'कर्मचारियों के नाम जोड़ें ताकि डिलीवरी पेज पर वे अपना नाम आसानी से चुन सकें।',
  addStaffTitle: 'नया कर्मचारी जोड़ें',
  editStaffTitle: 'कर्मचारी का नाम बदलें',
  staffAppearInDeliveryHint: 'सक्रिय नाम डिलीवरी पेज की कर्मचारी सूची में अपने आप दिखेंगे।',
  staffEmptyList: 'अभी कोई कर्मचारी नाम दर्ज नहीं है।',
  staffRoleLabel: 'भूमिका',
  staffNamePlaceholder: 'कर्मचारी का नाम लिखें...',
  workerRole: 'कर्मचारी',
  adminRole: 'मैनेजर',
  addBtn: 'कर्मचारी जोड़ें',
  loadingList: 'सूची लोड हो रही है...',
  activeStatus: 'सक्रिय',
  disabledStatus: 'निष्क्रिय',
  switchToAdminHint: 'लॉन्ड्री, दरें या कर्मचारी नाम बदलने के लिए मैनेजर मोड चुनें।',
  deleteHotelTitle: 'होटल हटाएं',
  deleteHotelDesc: 'क्या आप इस होटल को हटाना चाहते हैं? पुराने बिल इतिहास में सुरक्षित रहेंगे।',
  deleteUserTitle: 'कर्मचारी हटाएं',
  adminLockTitle: 'मैनेजर सेटिंग्स प्रवेश',
  adminLockSubtitle: 'सेटिंग्स केवल मैनेजर के लिए हैं। मैनेजर मोड खोलने के लिए पासकोड दर्ज करें।',
  adminPasscodeLabel: 'मैनेजर पासकोड',
  adminPasscodePlaceholder: 'पासकोड दर्ज करें...',
  adminUnlockBtn: 'मैनेजर मोड खोलें',
  adminLockReturnWorker: 'कर्मचारी मोड पर लौटें (सेटिंग्स लॉक करें)',
  adminActiveBadge: 'मैनेजर मोड सक्रिय है',
  adminPasscodeWrong: 'पासकोड गलत है।',

  cancel: 'रद्द करें',
  processing: 'प्रक्रिया जारी...',
  waTitle: 'व्हाट्सऐप पर बिल भेजें',
  waNoPhoneWarning: 'इस लॉन्ड्री का व्हाट्सऐप नंबर दर्ज नहीं है। कृपया नीचे नंबर दर्ज करें।',
  waPhoneLabel: 'लॉन्ड्री व्हाट्सऐप नंबर',
  waSavePhoneCheck: 'यह नंबर लॉन्ड्री प्रोफ़ाइल में सेव करें',
  waArabicNote: 'ग्रुप के लिए व्हाट्सऐप संदेश हमेशा अरबी भाषा में तैयार होता है।',
  waPreviewLabel: 'संदेश पूर्वावलोकन (अरबी)',
  waCopy: 'कॉपी करें',
  waCopied: 'कॉपी हो गया',
  waOpenNow: 'व्हाट्सऐप खोलें',
  waEnterPhoneBtn: 'आगे बढ़ने के लिए नंबर दर्ज करें',
  close: 'बंद करें',
  pwaInstalledMsg: 'यह ऐप पहले से आपके डिवाइस पर इंस्टॉल है।',
  pwaInstallBtn: 'ऐप इंस्टॉल करें',
  pwaGuideBtn: 'इंस्टॉल करने का तरीका',
  pwaGuideTitle: 'मोबाइल पर इंस्टॉल करें',
  pwaIosTitle: 'आईफोन पर (Safari):',
  pwaIos1: 'लिंक को Safari में खोलें और नीचे शेयर बटन (ऊपर तीर वाला बॉक्स) दबाएं।',
  pwaIos2: 'नीचे स्क्रॉल करें और «होम स्क्रीन पर जोड़ें» (Add to Home Screen) चुनें।',
  pwaIos3: '«जोड़ें» (Add) दबाएं ताकि ऐप आइकन होम स्क्रीन पर आ जाए।',
  pwaAndroidTitle: 'एंड्रॉयड पर (Chrome / Samsung):',
  pwaAndroid1: 'ब्राउज़र मेन्यू (ऊपर या नीचे तीन बिंदु ⋮) खोलें।',
  pwaAndroid2: '«ऐप इंस्टॉल करें» या «होम स्क्रीन पर जोड़ें» चुनें।',
  pwaAndroid3: '«इंस्टॉल» दबाएं।',
  pwaHuaweiTitle: 'Huawei, Xiaomi, Oppo, Vivo और Honor:',
  pwaHuawei1: 'लिंक को Huawei Browser, Mi Browser या Chrome में खोलें।',
  pwaHuawei2: 'मेन्यू (☰ या ⋮) दबाएं और «Add to Home Screen» या «Shortcut» चुनें।',
  pwaHuawei3: 'यदि होम स्क्रीन शॉर्टकट की अनुमति माँगी जाए तो Allow चुनें और Add दबाएं।',
  pwaTabIos: 'iPhone',
  pwaTabAndroid: 'Android',
  pwaTabHuawei: 'Huawei / अन्य',
  pwaInAppTip: 'ऐसा लगता है कि यह लिंक WhatsApp या किसी ऐप के अंदर खुला है। लिंक कॉपी करें और Safari या Chrome में खोलकर इंस्टॉल करें।',
  pwaCopyLink: 'ऐप लिंक कॉपी करें',
  pwaLinkCopied: 'लिंक कॉपी हो गया',
  ok: 'ठीक है',

  appSystemName: 'फखर यानबू लिनन सिस्टम',
  loginTitle: 'फखर यानबू लिनन सिस्टम',
  loginSubtitle: 'लिनन डिलीवरी और प्राप्ति के लिए अपने स्वीकृत Google खाते से लॉग इन करें।',
  signInWithGoogle: 'Google से लॉग इन करें',
  enterDepartment: 'विभाग में प्रवेश करें',
  signingIn: 'लॉग इन हो रहा है...',
  signOut: 'लॉग आउट',
  signedInAs: 'लॉग इन खाता:',
  errPopupClosed: 'लॉग इन विंडो पूरी होने से पहले बंद हो गई। कृपया पुनः प्रयास करें।',
  errPopupBlocked: 'ब्राउज़र ने लॉग इन विंडो रोक दी। कृपया पॉपअप की अनुमति दें या Safari/Chrome में खोलें।',
  errUnauthorizedDomain: 'यह डोमेन Firebase Auth में अधिकृत नहीं है। कृपया एडमिन से संपर्क करें।',
  errAuthGeneric: 'Google से लॉग इन नहीं हो सका। कृपया पुनः प्रयास करें।',
  errWhatsAppBrowserLogin: 'आप यह लिंक WhatsApp या किसी अन्य ऐप के अंदर खोल रहे हैं। Google लॉग इन के लिए लिंक कॉपी करें और Safari या Chrome में खोलें।',
  pendingTitle: 'आपका अनुरोध प्रबंधन की स्वीकृति की प्रतीक्षा में है',
  pendingSubtitle: 'आपका प्रवेश अनुरोध प्राप्त हो गया है। मैनेजर द्वारा स्वीकृति और होटल चुनने के बाद आप ऐप का उपयोग कर सकेंगे।',
  checkStatusBtn: 'स्थिति जांचें',
  checkingStatus: 'जांचा जा रहा है...',
  rejectedTitle: 'प्रवेश अनुरोध अस्वीकृत',
  rejectedSubtitle: 'क्षमा करें, प्रबंधन द्वारा आपका अनुरोध अस्वीकृत कर दिया गया है। अधिक जानकारी के लिए मैनेजर से संपर्क करें।',
  disabledTitle: 'खाता निष्क्रिय है',
  disabledSubtitle: 'प्रबंधन द्वारा यह खाता निष्क्रिय कर दिया गया है। कृपया मैनेजर से संपर्क करें।',
  emailVerifiedRequired: 'आगे बढ़ने के लिए आपका Google ईमेल सत्यापित होना आवश्यक है।',
  noAllowedHotelsTitle: 'आपके खाते के लिए कोई होटल निर्धारित नहीं है',
  noAllowedHotelsDesc: 'कृपया अपने अनुमत होटल निर्धारित करने के लिए प्रबंधन से संपर्क करें।',

  tabAccessUsers: 'अनुरोध और उपयोगकर्ता',
  pendingRequestsTitle: 'लंबित प्रवेश अनुरोध',
  pendingRequestsEmpty: 'अभी कोई लंबित अनुरोध नहीं है।',
  approvedUsersTitle: 'स्वीकृत उपयोगकर्ता',
  rejectedDisabledUsersTitle: 'निष्क्रिय या अस्वीकृत खाते',
  legacyStaffTitle: 'पुराने कर्मचारी नाम (केवल रिकॉर्ड)',
  legacyStaffNote: 'ये पुराने नाम केवल पुराने रिकॉर्ड के लिए हैं और लॉग इन की अनुमति नहीं देते।',
  requestDateLabel: 'अनुरोध तिथि',
  approveBtn: 'स्वीकृत करें',
  rejectBtn: 'अस्वीकार करें',
  disableUserBtn: 'निष्क्रिय करें',
  enableUserBtn: 'पुनः सक्रिय करें',
  allowedHotelsLabel: 'अनुमत होटल',
  allHotelsAccessHint: 'मैनेजर को सभी होटलों की पहुंच अपने आप मिलती है।',
  selectAtLeastOneHotel: 'कृपया कर्मचारी के लिए कम से कम एक होटल चुनें।',
  ownerAdminBadge: 'मुख्य मैनेजर',
  ownerProtectedHint: 'मुख्य मैनेजर खाते को निष्क्रिय या परिवर्तित नहीं किया जा सकता।',
  saveUserAccessBtn: 'अधिकार सेव करें',
  userUpdatedMsg: 'उपयोगकर्ता अधिकार अपडेट हो गए।',

  workerAccountAutoLabel: 'आपके खाते से स्वतः भरा गया',
  reviewInvoiceTitle: 'सेव करने से पहले बिल की समीक्षा करें',
  reviewInvoiceSubtitle: 'अंतिम स्वीकृति से पहले होटल, लॉन्ड्री, वस्तुएं और मात्रा जांच लें।',
  confirmAndSaveBtn: 'पुष्टि करें और सेव करें',
  backToEditBtn: 'वापस जाएं',

  inLaundryLabel: 'लॉन्ड्री में',
  overdueBadgePrefix: 'देरी',
  daysUnit: 'दिन',
  closeWithMissingBtn: 'कम मात्रा के साथ प्राप्ति बंद करें',
  closeWithMissingTitle: 'कम मात्रा के साथ बंद करने की पुष्टि',
  closeWithMissingDesc: 'लॉन्ड्री में बची वस्तुएं आधिकारिक रूप से «कम» दर्ज होंगी और बिल लॉक हो जाएगा। क्या आप आगे बढ़ना चाहते हैं?',
  confirmCloseWithMissing: 'हाँ, कम के साथ बंद करें',
  receivingLockedBanner: 'इस बिल की प्राप्ति लॉक हो चुकी है। इसे केवल मैनेजर कारण लिखकर पुनः खोल सकता है।',
  reopenReceivingBtn: 'प्राप्ति पुनः खोलें (मैनेजर)',
  reopenModalTitle: 'बिल प्राप्ति पुनः खोलें',
  reopenModalDesc: 'पुनः खोलने का कारण लिखें; यह ऑडिट लॉग में दर्ज होगा।',
  reasonLabel: 'कारण (अनिवार्य)',
  reasonPlaceholder: 'स्पष्ट कारण लिखें...',
  reasonRequiredErr: 'कृपया कारण लिखें (कम से कम 3 अक्षर)।',
  confirmReopenBtn: 'पुनः खोलने की पुष्टि करें',
  receivedByInfoLabel: 'प्राप्तकर्ता:',

  expectedReturnDateLabel: 'अपेक्षित वापसी',
  fromDateLabel: 'तारीख से',
  toDateLabel: 'तारीख तक',
  cancelInvoiceBtn: 'बिल रद्द करें',
  cancelInvoiceTitle: 'बिल रद्द करें',
  cancelInvoiceDesc: 'यह बिल इतिहास में «रद्द» के रूप में रहेगा, योग में शामिल नहीं होगा और इसका नंबर दोबारा उपयोग नहीं होगा।',
  confirmCancelInvoice: 'रद्द करने की पुष्टि करें',
  cancelledByLabel: 'रद्द किया:',
  cancelReasonLabel: 'रद्द करने का कारण:',
  editQuantitiesBtn: 'मात्रा सुधारें',
  editQuantitiesTitle: 'बिल की मात्रा सुधारें',
  editQuantitiesDesc: 'प्राप्ति शुरू होने से पहले मैनेजर मात्रा सुधार सकता है। बदलाव ऑडिट लॉग में दर्ज होंगे।',
  saveQuantitiesBtn: 'सुधार सेव करें',
  auditLogTitle: 'परिवर्तन लॉग (ऑडिट)',
  auditLogEmpty: 'इस बिल के लिए कोई परिवर्तन लॉग नहीं है।',
  loadingAuditLog: 'परिवर्तन लॉग लोड हो रहा है...',
  beforeLabel: 'पहले:',
  afterLabel: 'बाद में:',

  yearLabel: 'वर्ष',
  damagedValueInfoLabel: 'खराब मूल्य (केवल जानकारी, कोई कटौती नहीं)',
  missingValueInfoLabel: 'कम मूल्य (केवल जानकारी, कोई कटौती नहीं)',
  infoOnlyNoDeduction: 'केवल जानकारी के लिए — लॉन्ड्री राशि से कटौती नहीं',
  totalInLaundry: 'अभी लॉन्ड्री में',

  changePasscodeTitle: 'मैनेजर पासकोड बदलें',
  currentPasscodeLabel: 'वर्तमान पासकोड',
  newPasscodeLabel: 'नया पासकोड',
  confirmPasscodeLabel: 'नया पासकोड पुनः दर्ज करें',
  changePasscodeBtn: 'पासकोड अपडेट करें',
  passcodeChangedMsg: 'मैनेजर पासकोड सफलतापूर्वक बदल गया।',
  errPasscodeMismatch: 'नया पासकोड और पुष्टि मेल नहीं खाते।',
  errPasscodeShort: 'नया पासकोड कम से कम 3 अक्षरों का होना चाहिए।',
  autoLockNotice: '5 मिनट तक कोई गतिविधि न होने पर मैनेजर मोड अपने आप लॉक हो जाता है।',
  saudiMobileError: 'सऊदी मोबाइल नंबर 10 अंकों का होना चाहिए और 05 से शुरू होना चाहिए।',
  incompletePhoneWarning: 'अधूरा नंबर (05 से शुरू होने वाले 10 अंक आवश्यक)',

  navRestaurant: 'रेस्तरां',
  restTitle: 'फखर यानबू होटल रेस्तरां',
  restSubtitle: 'मेहमान फोटो मेन्यू, खरीद बिल, ऑटो स्टॉक कटौती और परोसे गए व्यंजन भेजें',
  restTabMenu: 'मेहमान मेन्यू',
  restTabServe: 'व्यंजन रिपोर्ट',
  restTabPurchases: 'खरीद बिल',
  restTabInventory: 'उपलब्ध स्टॉक',
  restGuestModeOn: 'मेहमान मेन्यू व्यू',
  restGuestModeOff: 'स्टाफ व्यू पर लौटें',
  restGuestBannerTitle: 'फखर यानबू होटल रेस्तरां में आपका स्वागत है',
  restGuestBannerSubtitle: 'हमारे ताज़ा होटल व्यंजन और पेय पदार्थ देखें',
  restAllCategories: 'सभी',
  restAddDishBtn: 'नया व्यंजन जोड़ें',
  restEditDishTitle: 'व्यंजन संपादित करें',
  restDishNameAr: 'व्यंजन का नाम (अरबी)',
  restDishNameEn: 'व्यंजन का नाम (अंग्रेज़ी)',
  restDishDescAr: 'विवरण (अरबी)',
  restDishDescEn: 'विवरण (अंग्रेज़ी)',
  restDishCategory: 'श्रेणी',
  restDishPrice: 'मूल्य (रियाल)',
  restDishPhoto: 'व्यंजन की फोटो',
  restUploadPhotoBtn: 'फोटो चुनें / खींचें',
  restUploadingPhoto: 'फोटो अपलोड हो रही है...',
  restRemovePhoto: 'फोटो हटाएं',
  restPhotoHint: 'तैयार वेक्टर चित्र चुनें या व्यंजन की कस्टम फोटो अपलोड करें',
  restVectorLibraryTitle: 'वेक्टर चित्र चुनें',
  restCustomPhotoTitle: 'या अपने डिवाइस से कस्टम फोटो अपलोड करें',
  restEditDishPhotoTitle: 'व्यंजन की छवि बदलें',
  restEditDishPhotoHint: 'वेक्टर चित्र चुनें या अपने डिवाइस या कैमरे से फोटो अपलोड करें।',
  restUseDefaultVectorBtn: 'डिफ़ॉल्ट वेक्टर',
  restDishIngredients: 'प्रति व्यंजन स्टॉक से घटने वाली सामग्री',
  restDishIngredientsHint: 'व्यंजन परोसने पर यह मात्रा उपलब्ध स्टॉक से अपने आप घट जाएगी।',
  restAddIngredientRow: 'सामग्री जोड़ें',
  restQtyPerDish: 'प्रति व्यंजन मात्रा',
  restAvailableLabel: 'उपलब्ध',
  restUnavailableLabel: 'अनुपलब्ध',
  restCanPreparePrefix: 'तैयार हो सकते हैं:',
  restServingsUnit: 'प्लेट',
  restOutOfStockLabel: 'स्टॉक कम है',
  restSaveDishBtn: 'व्यंजन सेव करें',
  restDeleteDishTitle: 'मेन्यू से व्यंजन हटाएं',
  restDeleteDishDesc: 'क्या आप इस व्यंजन को हटाना चाहते हैं? पुराने परोसे गए ऑर्डर सुरक्षित रहेंगे।',
  restServeNowBtn: 'यह व्यंजन परोसें',
  restServeTitle: 'व्यंजन परोसें और भेजें',
  restServeSubtitle: 'परोसने पर स्टॉक अपने आप घटता है और दिन, तारीख, नाम, कुल राशि व फोटो के साथ कार्ड तैयार होता है',
  restChooseDishLabel: 'व्यंजन चुनें',
  restQuantityLabel: 'मात्रा',
  restRoomGuestLabel: 'कमरा नंबर / मेहमान का नाम (वैकल्पिक)',
  restRoomPlaceholder: 'कमरा नंबर (जैसे: 204)',
  restGuestNamePlaceholder: 'मेहमान का नाम (वैकल्पिक)',
  restWillDeductTitle: 'स्टॉक से अपने आप घटने वाले उत्पाद:',
  restConfirmServeBtn: 'परोसें और स्टॉक घटाएं',
  restServingBtn: 'परोसा जा रहा है...',
  restServedSuccessMsg: 'व्यंजन दर्ज हो गया और स्टॉक से सामग्री घट गई।',
  restRecentServedTitle: 'परोसे गए व्यंजन',
  restNoServedYet: 'अभी कोई व्यंजन दर्ज नहीं है।',
  restDayLabel: 'दिन',
  restDateLabel: 'तारीख',
  restDishLabel: 'व्यंजन का नाम',
  restTotalLabel: 'कुल राशि',
  restServedByLabel: 'द्वारा',
  restSendDishCardBtn: 'फोटो कार्ड भेजें',
  restShareWhatsAppBtn: 'व्हाट्सऐप भेजें',
  restDownloadCardBtn: 'कार्ड इमेज डाउनलोड',
  restCopyDetailsBtn: 'विवरण कॉपी करें',
  restPurchaseTitle: 'रेस्तरां खरीद बिल दर्ज करें',
  restPurchaseSubtitle: 'खरीदी गई मात्रा सेव करते ही उपलब्ध स्टॉक में जुड़ जाएगी',
  restSupplierLabel: 'आपूर्तिकर्ता / दुकान का नाम',
  restSupplierPlaceholder: 'जैसे: यानबू सेंट्रल मार्केट',
  restInvoiceNoLabel: 'बिल नंबर (वैकल्पिक)',
  restInvoiceNoPlaceholder: 'खाली छोड़ने पर स्वतः बनेगा',
  restPurchaseDateLabel: 'खरीद तारीख',
  restAddPurchaseLine: 'उत्पाद पंक्ति जोड़ें',
  restUnitCostLabel: 'इकाई मूल्य',
  restSavePurchaseBtn: 'खरीद बिल सेव करें और स्टॉक जोड़ें',
  restSavingPurchase: 'बिल सेव हो रहा है...',
  restPurchaseSavedMsg: 'खरीद बिल सेव हो गया और स्टॉक बढ़ गया।',
  restPurchasesHistoryTitle: 'पिछले खरीद बिल',
  restNoPurchasesYet: 'अभी कोई खरीद बिल दर्ज नहीं है।',
  restInventoryTitle: 'उपलब्ध रेस्तरां उत्पाद',
  restInventorySubtitle: 'उत्पाद खरीदारी के बिल की फोटो से अपने आप जुड़ते हैं, और आप किसी भी उत्पाद को जोड़, संपादित या हटा सकते हैं।',
  restInventoryEmptyTitle: 'अभी कोई उपलब्ध उत्पाद नहीं है',
  restInventoryEmptyDesc: 'उत्पादों को अपने आप जोड़ने के लिए खरीद बिल की फोटो लें, या मैन्युअल रूप से उत्पाद जोड़ें।',
  restInventoryGoScanBtn: 'खरीद बिल की फोटो लें',
  restAddProductBtn: 'नया उत्पाद जोड़ें',
  restProductNameAr: 'उत्पाद का नाम (अरबी)',
  restProductNameEn: 'उत्पाद का नाम (अंग्रेज़ी)',
  restUnitLabel: 'इकाई',
  restCurrentStockLabel: 'उपलब्ध मात्रा',
  restMinAlertLabel: 'कम स्टॉक चेतावनी',
  restLastCostLabel: 'अंतिम खरीद मूल्य',
  restStockStatusOk: 'उपलब्ध',
  restStockStatusLow: 'कम',
  restStockStatusOut: 'समाप्त',
  restQuickAddProduct: 'नया उत्पाद',
  restEditStockTitle: 'उत्पाद / स्टॉक बदलें',
  restDeleteProductTitle: 'उत्पाद हटाने की पुष्टि करें',
  restDeleteProductDesc: 'क्या आप वाकई इस उत्पाद को उपलब्ध सूची से हटाना चाहते हैं?',
  restProductDeletedMsg: 'उत्पाद सफलतापूर्वक हटा दिया गया।',
  restActionsCol: 'कार्रवाई',
  restInsertPhotoBtn: 'फोटो जोड़ें',
  restChangePhotoBtn: 'फोटो बदलें',
  restPhotoUpdatedMsg: 'व्यंजन की फोटो अपडेट हो गई।',

  workspaceLaundry: 'लॉन्ड्री',
  workspaceRestaurant: 'रेस्तरां',
  chooseWorkspaceLabel: 'प्रवेश के लिए विभाग चुनें',
  laundryDescShort: 'लिनन डिलीवरी, प्राप्ति और बिल',
  restaurantDescShort: 'मेन्यू, ऑर्डर, खरीद और स्टॉक',
  switchToRestaurant: 'रेस्तरां',
  switchToLaundry: 'लॉन्ड्री',
  loginBrandTitle: 'फखर यानबू होटल',
  restOrderDishBtn: 'ऑर्डर करें',
  restOrderBarItems: 'आइटम ऑर्डर में',
  restConfirmOrderBtn: 'ऑर्डर की पुष्टि करें',
  restClearOrderBtn: 'साफ़ करें',
  restOrderModalTitle: 'मेहमान ऑर्डर की पुष्टि',
  restOrderModalSubtitle: 'यह ऑर्डर तुरंत «व्यंजन रिपोर्ट» विभाग में पहुंच जाएगा',
  restSubmitOrderBtn: 'अभी ऑर्डर भेजें',
  restSubmittingOrder: 'ऑर्डर भेजा जा रहा है...',
  restOrderSentMsg: 'मेहमान का ऑर्डर दर्ज हो गया और «व्यंजन रिपोर्ट» में भेज दिया गया।',
  restIncomingOrdersTitle: 'मेन्यू से आए मेहमान ऑर्डर',
  restIncomingOrdersSubtitle: 'व्यंजन तैयार करने और कार्ड भेजने के लिए «परोसें व स्टॉक घटाएं» दबाएं',
  restServeGuestOrderBtn: 'परोसें, स्टॉक घटाएं व भेजें',
  restCancelGuestOrderBtn: 'ऑर्डर रद्द करें',
  restOrderNumberPrefix: 'मेहमान ऑर्डर',
  restOrderCancelledMsg: 'मेहमान का ऑर्डर रद्द कर दिया गया।',
  restTakePreparedPhotoBtn: 'तैयार व्यंजन की फोटो लें (केवल कैमरा)',
  restRetakePhotoBtn: 'कैमरे से फिर लें',
  restPreparedPhotoReady: 'तैयार व्यंजन की फोटो ली गई',
  restCameraOnlyNote: 'केवल लाइव कैमरा उपलब्ध है — गैलरी से अपलोड बंद है',
  restCameraTitle: 'तैयार व्यंजन की फोटो लें',
  restCameraCaptureBtn: 'फोटो खींचें',
  restCameraUseBtn: 'फोटो चुनें',
  restCameraSwitchBtn: 'कैमरा बदलें',
  restCameraDeniedErr: 'व्यंजन की फोटो लेने के लिए ब्राउज़र में कैमरा अनुमति दें।',
  restCameraUnsupportedErr: 'इस डिवाइस या ब्राउज़र पर लाइव कैमरा उपलब्ध नहीं है।',
  restWaModalTitle: 'ऑर्डर पूरा — प्रबंधन को व्हाट्सऐप कार्ड भेजें',
  restWaOpenBtn: 'व्हाट्सऐप खोलें और विवरण भेजें',
  restExecPageTitle: 'आने वाले ऑर्डर निष्पादन सूची (प्रबंधन निगरानी)',
  restExecPageSubtitle: 'आने वाले ऑर्डर लॉक हैं और बदले नहीं जा सकते — तैयार व्यंजन की लाइव कैमरा फोटो लें ताकि ऑर्डर सेव होकर व्हाट्सऐप कार्ड भेजा जा सके',
  restExecNoPendingTitle: 'अभी कोई ऑर्डर निष्पादन के लिए लंबित नहीं है',
  restExecNoPendingDesc: 'मेहमान मेन्यू से ऑर्डर आते ही यहाँ लाइव कैमरा फोटो व कार्ड भेजने के लिए दिखेंगे।',
  restExecGoToMenuBtn: 'मेहमान मेन्यू पर जाएं',
  restExecCaptureAndSendBtn: 'कैमरे से फोटो लें और भेजें',
  restExecConfirmPhotoSaveBtn: 'फोटो चुनें, सेव करें और भेजें',
  restExecLockedOrderNote: 'लॉक ऑर्डर — संपादन बंद',
  restNoFreshPhotoLabel: 'लाइव कैमरा फोटो उपलब्ध नहीं',
  restFreshPhotoOnlyLabel: 'तैयार व्यंजन की लाइव फोटो (कैमरा)',
  restShareBreakfastCardBtn: 'ऑर्डर कार्ड भेजें',
  restTapCameraHint: 'कैमरे से व्यंजन की फोटो लेने के लिए यहाँ टैप करें',
  restRetentionNotice:
    'फोटो अपने आप संपीड़ित होती हैं और 7 दिनों बाद परोसे गए व्यंजन व फोटो हट जाते हैं; बिक्री का रिकॉर्ड लाभ-हानि के लिए खरीद अनुभाग में सुरक्षित रहता है।',
  restPnlTitle: 'बिक्री बनाम खरीद (लाभ और हानि)',
  restPnlSubtitle:
    '7 दिनों बाद परोसे गए व्यंजन व फोटो हटने के बाद भी लाभ-हानि की गणना के लिए बिक्री रिकॉर्ड यहाँ सुरक्षित रहते हैं।',
  restPnlPeriodAll: 'सभी',
  restPnlPeriodMonth: 'इस महीने',
  restPnlPeriod7d: 'पिछले 7 दिन',
  restPnlTotalSales: 'कुल बिक्री (व्यंजन)',
  restPnlTotalPurchases: 'कुल खरीद (इनवॉइस)',
  restPnlNetResult: 'शुद्ध लाभ / हानि',
  restPnlStatusProfit: 'लाभ',
  restPnlStatusLoss: 'हानि',
  restPnlStatusEven: 'समान',
  restPnlSalesOpsUnit: 'बिक्री',
  restPnlInvoicesUnit: 'इनवॉइस',
  restPnlSalesLedgerTab: 'सुरक्षित व्यंजन बिक्री रिकॉर्ड',
  restPnlNoSalesYet: 'इस अवधि में कोई बिक्री दर्ज नहीं है।',
  restScanInvoiceBtn: 'बिल की फोटो खींचें',
  restUploadInvoiceBtn: 'बिल की फोटो अपलोड करें',
  restScanInvoiceTitle: 'खरीद बिल की फोटो लें',
  restScanInvoiceHint:
    'सप्लायर, तारीख, बिल नंबर, आइटम और कीमतें पढ़ने और सेव करने से पहले समीक्षा के लिए बिल की फोटो खींचें',
  restScanCameraNote: 'समीक्षा के लिए डेटा पढ़ने हेतु पिछला कैमरा बिल पर साफ़ रखें',
  restScanConfirmBtn: 'समीक्षा के लिए बिल पढ़ें',
  restScanningInvoice: 'समीक्षा के लिए फोटो से बिल का डेटा पढ़ा जा रहा है...',
  restScannedSuccessMsg: 'बिल की पुष्टि और सेव हो गया; स्टॉक व लाभ-हानि अपडेट हो गए।',
  restInvoicePhotoLabel: 'बिल की फोटो',
  restViewInvoicePhoto: 'बिल की फोटो देखें',
  restNewItemOption: '+ नया आइटम (स्टॉक में अपने आप जुड़ेगा)',
  restNewItemPlaceholder: 'बिल से आइटम का नाम...',
  restNewItemAutoHint: 'नया आइटम — सेव करने पर स्टॉक में जुड़ जाएगा',
  restReviewTitle: 'सेव करने से पहले बिल की समीक्षा करें',
  restReviewSubtitle:
    'फोटो से पढ़े गए विवरण जांचें — «पुष्टि करें और सेव करें» दबाने के बाद ही स्टॉक और लाभ-हानि अपडेट होंगे।',
  restConfirmSaveBtn: 'पुष्टि करें और सेव करें',
  restSavingConfirmBtn: 'सेव हो रहा है...',
  restRetakeInvoiceBtn: 'दोबारा फोटो लें',
  restReviewReadOnlyNote:
    'कर्मचारी के लिए केवल समीक्षा मोड (बदलाव और हटाना केवल मैनेजर के लिए है) — पुष्टि करें या दोबारा फोटो लें।',
  restItemsSubtotalLabel: 'आइटम का योग',
  restTaxAmountLabel: 'टैक्स (VAT)',
  restDiscountAmountLabel: 'छूट',
  restPrintedTotalLabel: 'बिल पर छपा कुल',
  restCalculatedTotalLabel: 'गणना किया कुल',
  restTotalMismatchTitle: 'चेतावनी: आइटम का योग बिल के कुल से मेल नहीं खाता!',
  restTotalMismatchDetail:
    'गणना किए गए कुल (आइटम + टैक्स - छूट) और बिल पर छपे कुल में अंतर है:',
  restDuplicateInvoiceTitle: 'चेतावनी: यह बिल पहले से दर्ज है',
  restDuplicateInvoiceHint:
    'इसी सप्लायर और बिल नंबर के साथ एक बिल पहले से सेव है, इसे दोबारा सेव नहीं किया जा सकता।',
  restManagerEditInvoiceBtn: 'संपादित करें',
  restManagerDeleteInvoiceBtn: 'हटाएं',
  restEditInvoiceModalTitle: 'खरीद बिल संपादित करें (केवल मैनेजर)',
  restDeleteInvoiceModalTitle: 'खरीद बिल हटाएं',
  restDeleteInvoiceModalDesc:
    'यह बिल हट जाएगा और स्टॉक व लाभ-हानि से इसका प्रभाव अपने आप हट जाएगा। क्या आप निश्चित हैं?',
  restPurchaseUpdatedMsg: 'खरीद बिल अपडेट हो गया और स्टॉक व लाभ-हानि अपडेट हो गए।',
  restPurchaseDeletedMsg: 'खरीद बिल हटा दिया गया और स्टॉक व लाभ-हानि अपडेट हो गए।',
  restInvoiceNumberShort: 'बिल नंबर',
  restNotSpecified: 'निर्दिष्ट नहीं',
  restManagerEditToggle: 'डेटा बदलें (मैनेजर)',
  restFinishEditToggle: 'संपादन समाप्त',
};

const DICT: Record<AppLang, UIStrings> = { ar: AR, en: EN, hi: HI };

export function t(lang: AppLang): UIStrings {
  return DICT[lang];
}
