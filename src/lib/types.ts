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
  | 'account';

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

