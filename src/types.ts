export type UserRole = 'customer' | 'admin';
export type UserStatus = 'active' | 'suspended';
export type OrderStatus = 'active' | 'completed' | 'cancelled' | 'expired';
export type DepositStatus = 'pending' | 'completed' | 'expired' | 'cancelled' | 'failed';
export type TicketStatus = 'open' | 'answered' | 'closed';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  balance: number;
  bonusBalance: number;
  referralCode: string;
  referredBy: string | null;
  language: 'id' | 'en';
  createdAt: string;
  lastLoginAt: string | null;
}

export interface SupplierStatus {
  provider: string;
  envConfigured: boolean;
  connected: boolean;
  docsVerified: boolean;
  orderEndpointVerified?: boolean;
  orderLiveEnabled?: boolean;
  orderBaseUrl?: string;
  missingEnv: string[];
  message: string;
}

export interface PaymentGatewayStatus {
  provider: 'buynokos';
  baseUrl: string;
  apiKeyConfigured: boolean;
  webhookReady: boolean;
  liveEnabled: boolean;
  configured: boolean;
  missingEnv: string[];
  message: string;
}

export interface BuyNokosDepositInfo {
  method: string;
  active: boolean;
  minAmount: number | null;
  maxAmount: number | null;
  feeFlat: number | null;
  feePercent: number | null;
  feeDescription: string | null;
  expiryMinutes: number | null;
}

export interface ManualDepositConfig {
  configured: boolean;
  danaNumber: string;
  danaName: string;
  qrisImage: string;
  minAmount: number;
  maxAmount: number;
  expiryMinutes: number;
  feeType?: 'percentage' | 'fixed';
  feeValue?: number;
  instructions: string;
}

export interface PublicConfig {
  brandName: string;
  announcement: string;
  telegramSupport: string;
  maintenanceMode: boolean;
  referralEnabled: boolean;
  referralBonusType: 'percentage' | 'fixed';
  referralBonusValue: number;
  referralMinDeposit: number;
  adminInitialized: boolean;
  adminPasscodeRequired: boolean;
  catalogReady?: boolean;
  orderLiveEnabled?: boolean;
  paymentLiveEnabled?: boolean;
  depositMode?: 'manual' | 'auto';
  manualDepositReady?: boolean;
}

export interface NokosOrder {
  id: string;
  userId: string;
  supplierOrderId: string;
  provider: string;
  serviceCode: string;
  serviceName: string;
  countryCode: string;
  countryName: string;
  operatorCode: string;
  operatorName: string;
  phoneNumber: string;
  otpCode: string | null;
  basePrice: number;
  markupAmount: number;
  totalPrice: number;
  status: OrderStatus;
  canResend: boolean;
  canCancel: boolean;
  charged?: boolean;
  chargedAmount?: number;
  refunded?: boolean;
  refundedAt?: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  userName?: string;
  userEmail?: string;
}

export interface DepositRecord {
  id: string;
  userId: string;
  orderId: string;
  referenceId: string;
  amount: number;
  feeAmount: number;
  payAmount: number;
  uniqueCode?: number;
  qrImage: string | null;
  method: 'QRIS' | 'DANA';
  provider: 'buynokos' | 'manual';
  status: DepositStatus;
  expiredAt: string | null;
  credited: boolean;
  creditedAt: string | null;
  creditedSource: 'webhook' | 'status_poll' | 'admin_manual' | null;
  verifiedByWebhook: boolean;
  webhookDeliveryId: string | null;
  senderNote?: string | null;
  customerConfirmedAt?: string | null;
  adminNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
  userName?: string;
  userEmail?: string;
}

export interface WalletLedgerEntry {
  id: string;
  userId: string;
  type: 'deposit_credit' | 'referral_bonus' | 'order_debit' | 'order_refund';
  depositId: string;
  orderId: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  source: 'webhook' | 'status_poll' | 'admin_manual' | 'order_create' | 'order_refund';
  deliveryId: string | null;
  createdAt: string;
}

export interface ReferralBonus {
  id: string;
  referrerUserId: string;
  referredUserId: string;
  referredUserName: string;
  depositId: string;
  amount: number;
  status: 'credited' | 'pending';
  createdAt: string;
}

export interface TicketReply {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  subject: string;
  category: 'order' | 'deposit' | 'referral' | 'account' | 'other';
  message: string;
  status: TicketStatus;
  replies: TicketReply[];
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface ServiceRule {
  serviceCode: string;
  label: string;
  enabled: boolean;
  customMarkupValue: number | null;
  updatedAt: string;
}

export interface PlatformSettings {
  brandName: string;
  announcement: string;
  telegramSupport: string;
  maintenanceMode: boolean;
  markupType: 'percentage' | 'fixed';
  markupValue: number;
  referralEnabled: boolean;
  referralBonusType: 'percentage' | 'fixed';
  referralBonusValue: number;
  referralMinDeposit: number;
  depositMode?: 'manual' | 'auto';
  manualDanaNumber?: string;
  manualDanaName?: string;
  manualQrisImage?: string;
  manualMinDeposit?: number;
  manualMaxDeposit?: number;
  manualExpiryMinutes?: number;
  manualFeeType?: 'percentage' | 'fixed';
  manualFeeValue?: number;
  manualInstructions?: string;
  telegramAdminChatId?: string;
  telegramChannelId?: string;
  telegramNotifyAdminDeposit?: boolean;
  telegramNotifyChannelHistory?: boolean;
  serviceRules: ServiceRule[];
  updatedAt: string;
}

export interface SupplierService {
  code: string;
  platformId?: number;
  name: string;
  minPrice: number | null;
  availableStock: number | null;
}

export interface SupplierCountry {
  code: string;
  countryId?: number;
  name: string;
  isoCode: string;
  price: number;
  stock: number;
}

export interface SupplierOperator {
  code: string;
  operatorId?: number;
  name: string;
  price: number;
  stock: number;
}

export interface SupplierProduct {
  id: number;
  name: string;
  price: number;
  stock: number;
  operatorName?: string;
}

export interface DashboardSummary {
  user: User;
  stats: {
    balance: number;
    bonusBalance: number;
    activeOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    expiredOrders: number;
    totalOrders: number;
    totalDepositPaid: number;
    unreadNotifications: number;
  };
  trend: { date: string; label: string; orders: number; spend: number }[];
  recentOrders: NokosOrder[];
  notifications: NotificationItem[];
  supplierStatus: SupplierStatus;
  paymentStatus: PaymentGatewayStatus;
  settings: {
    announcement: string;
    telegramSupport: string;
    markupType: 'percentage' | 'fixed';
    markupValue: number;
  };
}
