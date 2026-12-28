export type ViewRoute = 'login' | 'register' | 'forgot' | 'reset' | 'privacy' | 'terms' | 'portal';

export type DashboardSection =
  | 'home'
  | 'notifications'
  | 'favorites'
  | 'add_funds'
  | 'deposit_history'
  | 'referrals'
  | 'redeem'
  | 'binder'
  | 'singles'
  | 'boxes'
  | 'bulk'
  | 'single_orders'
  | 'bulk_orders'
  | 'box_orders'
  | 'set_lookup'
  | 'grade_estimator'
  | 'create_ticket'
  | 'my_tickets'
  | 'support'
  | 'account'
  | 'admin';

export type CardCondition =
  | 'Mint'
  | 'Near Mint'
  | 'Lightly Played'
  | 'Moderately Played'
  | 'Heavily Played'
  | 'Graded';

export type CardRarity =
  | 'Common'
  | 'Uncommon'
  | 'Rare'
  | 'Holo Rare'
  | 'Ultra Rare'
  | 'Secret Rare'
  | 'Illustration Rare';

export type CatalogCategory = 'singles' | 'boxes' | 'bulk';

export interface UserStats {
  uniqueCards: number;
  totalCopies: number;
  portfolioValue: number;
  activeOrders: number;
  unreadNotifications: number;
  favoriteCount: number;
  openTickets: number;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  balance: number;
  referralCode: string;
  isAdmin?: boolean;
  twoFactorEnabled?: boolean;
  telegramHandle?: string | null;
  deletionRequestedAt?: string | null;
  deletionReason?: string | null;
  stats: UserStats;
}

export interface CardRecord {
  id: string;
  userId: string;
  name: string;
  setName: string;
  cardNumber: string;
  condition: CardCondition;
  rarity: CardRarity;
  quantity: number;
  estimatedValue: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: 'account' | 'order' | 'restock' | 'promo';
  read: boolean;
  createdAt: string;
}

export interface TransactionRecord {
  id: string;
  userId: string;
  type: 'deposit' | 'redeem' | 'order' | 'referral';
  amount: number;
  description: string;
  status: 'Completed' | 'Pending' | 'Rejected';
  method?: string;
  senderTag?: string;
  referenceId?: string;
  createdAt: string;
}

export interface ReferralRewardRecord {
  id: string;
  referrerId: string;
  referredUserId: string;
  referredUsername: string;
  depositTransactionId: string;
  depositAmount: number;
  rewardAmount: number;
  createdAt: string;
}

export interface ReferredUserSummary {
  id: string;
  username: string;
  joinedAt: string;
  qualifyingDeposits: number;
  rewardEarned: number;
  status: 'Paid' | 'Pending';
}

export interface ReferralSummary {
  referralCode: string;
  commissionRate: number;
  minQualifyingDeposit: number;
  totalReferrals: number;
  paidReferrals: number;
  pendingReferrals: number;
  totalDeposits: number;
  totalRewards: number;
  referredUsers: ReferredUserSummary[];
  recentRewards: ReferralRewardRecord[];
  user: UserProfile;
}

export interface CatalogItem {
  id: string;
  category: CatalogCategory;
  name: string;
  setName: string;
  code: string;
  rarity: string;
  condition: string;
  price: number;
  stock: number;
  description: string;
}

export interface OrderRecord {
  id: string;
  userId: string;
  catalogItemId: string;
  category: CatalogCategory;
  itemName: string;
  setName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  status: 'Confirmed' | 'Packed' | 'Shipped';
  deliveredItems?: string[];
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  userAgent: string;
  rememberMe: boolean;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

export type TicketCategory =
  | 'Card order'
  | 'Log purchase'
  | 'Bulk card purchase'
  | 'Balance deposit / payment'
  | 'General'
  | 'Orders'
  | 'Account'
  | 'Card Grading';

export type TicketStatus = 'Open' | 'Resolved' | 'Closed';

export interface TicketAttachment {
  id: string;
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  size: number;
  dataUrl: string;
}

export interface TicketMessage {
  id: string;
  sender: 'user' | 'staff';
  senderName: string;
  body: string;
  attachments: TicketAttachment[];
  createdAt: string;
}

export interface TicketLimitSummary {
  maxPer24h: number;
  usedLast24h: number;
  remaining: number;
  nextSlotAt: string | null;
}

export interface TicketRecord {
  id: string;
  ticketNumber?: string;
  userId: string;
  subject: string;
  category: TicketCategory;
  message: string;
  relatedOrderId?: string | null;
  relatedOrderLabel?: string | null;
  relatedDepositId?: string | null;
  relatedDepositLabel?: string | null;
  attachments?: TicketAttachment[];
  replies?: TicketMessage[];
  status: TicketStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface AlertRecord {
  id: string;
  userId: string;
  query: string;
  category: CatalogCategory;
  createdAt: string;
}

export interface ShareRecord {
  id: string;
  userId: string;
  label: string;
  shareCode: string;
  scope: 'binder' | 'orders';
  createdAt: string;
}

export interface LegalSection {
  number: number;
  heading: string;
  body: string;
}

export interface LegalDocument {
  title: string;
  brand: string;
  lastUpdated: string;
  sections: LegalSection[];
}

export interface ChallengeResponse {
  challengeId: string;
  nonce: string;
  difficulty: number;
  expiresAt: number;
}

export interface VerifyChallengeResponse {
  verified: boolean;
  verificationToken: string;
  expiresAt: number;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface RegisterDraft {
  username: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
  referralCode?: string;
}

export interface LogProductOption {
  id: string;
  label: string;
  price: number;
  stock: number;
  deliveryCount?: number;
}

export interface LogProductRecord {
  id: string;
  name: string;
  subtitle: string;
  groupId: string;
  groupName: string;
  category: string;
  description: string;
  imageUrl: string | null;
  tags: string[];
  price: number;
  stock: number;
  options: LogProductOption[];
  deliveryCount?: number;
  isHot: boolean;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LogCategorySummary {
  name: string;
  imageUrl: string | null;
}

export interface LogReviewRecord {
  id: string;
  productId: string;
  userId: string;
  username: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface CouponValidationResult {
  valid: boolean;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  discountAmount: number;
  finalTotal: number;
}

export interface AdminStatusResponse {
  hasAdmin: boolean;
  setupCodeRequired: boolean;
  canClaim: boolean;
  isAdmin: boolean;
}

export interface AdminOverview {
  pendingDepositsCount: number;
  pendingDepositsVolume: number;
  approvedDepositsVolume: number;
  openTicketsCount: number;
  deletionRequestsCount: number;
  totalUsersCount: number;
  activeProductsCount: number;
  totalProductsCount: number;
  activeCouponsCount: number;
  activeRedeemCodesCount: number;
  totalOrdersCount: number;
}

export interface AdminDepositRow extends TransactionRecord {
  username: string;
  userEmail: string | null;
}

export interface AdminRedeemCodeRow {
  id: string;
  code: string;
  amount: number;
  label: string;
  maxUses: number;
  usedCount: number;
  redeemedBy: string[];
  disabled: boolean;
  expiresAt?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

export interface AdminLogCouponRow {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minSubtotal: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface AdminTicketRow extends TicketRecord {
  username: string;
  userEmail: string | null;
}

export interface AdminUserRow {
  id: string;
  username: string;
  email: string | null;
  role: 'user' | 'admin';
  balance: number;
  twoFactorEnabled: boolean;
  telegramHandle: string | null;
  deletionRequestedAt: string | null;
  deletionReason: string | null;
  deletedAt: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  ordersCount: number;
  openTicketsCount: number;
}

export interface PageVisibilitySettings {
  add_funds: boolean;
  deposit_history: boolean;
  referrals: boolean;
  redeem: boolean;
  binder: boolean;
  singles: boolean;
  bulk: boolean;
  single_orders: boolean;
  bulk_orders: boolean;
  box_orders: boolean;
  create_ticket: boolean;
  my_tickets: boolean;
}

export interface SiteSettings {
  pages: PageVisibilitySettings;
  payments: {
    cashapp: { enabled: boolean; tag: string };
    chime: { enabled: boolean; tag: string };
    paypal: { enabled: boolean; tag: string };
    crypto: {
      enabled: boolean;
      btcAddress: string;
      ltcAddress: string;
      ethAddress: string;
      usdtAddress: string;
    };
  };
  feesAndLimits: {
    minDepositUsd: number;
    maxDepositUsd: number;
    btcMinDepositUsd: number;
    cryptoFeePercent: number;
    manualDepositFeePercent: number;
    referralMinDepositUsd: number;
    referralCommissionPercent: number;
  };
  updatedAt?: string;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  pages: {
    add_funds: true,
    deposit_history: true,
    referrals: true,
    redeem: true,
    binder: true,
    singles: true,
    bulk: true,
    single_orders: true,
    bulk_orders: true,
    box_orders: true,
    create_ticket: true,
    my_tickets: true,
  },
  payments: {
    cashapp: { enabled: true, tag: '$PokemonCC' },
    chime: { enabled: true, tag: '$PokemonCC' },
    paypal: { enabled: true, tag: 'payments@pokemoncc.xyz' },
    crypto: {
      enabled: true,
      btcAddress: '32HhkhP6vgT5Ymgdihfu4wAftFTiy34vj6',
      ltcAddress: 'ltc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
      ethAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      usdtAddress: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    },
  },
  feesAndLimits: {
    minDepositUsd: 1,
    maxDepositUsd: 5000,
    btcMinDepositUsd: 15,
    cryptoFeePercent: 0.4,
    manualDepositFeePercent: 0,
    referralMinDepositUsd: 100,
    referralCommissionPercent: 5,
  },
};

export interface NowPaymentsConfigStatus {
  configured: boolean;
  ipnConfigured: boolean;
  sandbox: boolean;
}

export interface CryptoInvoiceDTO {
  id: string;
  orderId: string;
  paymentId: string;
  coin: 'BTC' | 'LTC' | 'ETH' | 'USDT';
  payCurrency: string;
  network: string;
  creditUsd: number;
  feePercent: number;
  grossUsd: number;
  payAmount: number;
  payAddress: string;
  status: string;
  actuallyPaid?: number;
  creditedAt: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
}



