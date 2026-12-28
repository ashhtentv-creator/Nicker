import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface UserRecord {
  id: string;
  username: string;
  email: string | null;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  updatedAt: string;
  acceptedTermsAt: string;
  lastLoginAt: string | null;
  balance?: number;
  referralCode?: string;
  referredBy?: string | null;
  referredByCode?: string | null;
  redeemedCodes?: string[];
  lastRedeemAt?: string | null;
  role?: 'user' | 'admin';
  twoFactorEnabled?: boolean;
  telegramHandle?: string | null;
  deletionRequestedAt?: string | null;
  deletionReason?: string | null;
  deletedAt?: string | null;
}

export interface SessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  rememberMe: boolean;
  createdAt: string;
  expiresAt: string;
  userAgent: string;
}

export interface ResetTokenRecord {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  used: boolean;
}

export type CardCondition = 'Mint' | 'Near Mint' | 'Lightly Played' | 'Moderately Played' | 'Heavily Played' | 'Graded';

export type CardRarity = 'Common' | 'Uncommon' | 'Rare' | 'Holo Rare' | 'Ultra Rare' | 'Secret Rare' | 'Illustration Rare';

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

export interface RedeemCodeRecord {
  id: string;
  code: string;
  amount: number;
  label: string;
  maxUses: number; // 1 = single-use drop code (first come, first served)
  usedCount: number;
  redeemedBy: string[];
  disabled: boolean;
  expiresAt?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

export type CatalogCategory = 'singles' | 'boxes' | 'bulk';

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

export interface FavoriteRecord {
  id: string;
  userId: string;
  catalogItemId: string;
  createdAt: string;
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

export interface LogProductOption {
  id: string;
  label: string;
  price: number;
  stock: number;
  deliveryItems?: string[];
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
  deliveryItems?: string[];
  isHot: boolean;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LogCouponRecord {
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

export interface LogReviewRecord {
  id: string;
  productId: string;
  userId: string;
  username: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface LogFavoriteRecord {
  id: string;
  userId: string;
  productId: string;
  createdAt: string;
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

export function getSiteSettings(store: StoreData): SiteSettings {
  const saved = store.siteSettings;
  return {
    pages: {
      ...DEFAULT_SITE_SETTINGS.pages,
      ...(saved?.pages ?? {}),
    },
    payments: {
      cashapp: {
        ...DEFAULT_SITE_SETTINGS.payments.cashapp,
        ...(saved?.payments?.cashapp ?? {}),
      },
      chime: {
        ...DEFAULT_SITE_SETTINGS.payments.chime,
        ...(saved?.payments?.chime ?? {}),
      },
      paypal: {
        ...DEFAULT_SITE_SETTINGS.payments.paypal,
        ...(saved?.payments?.paypal ?? {}),
      },
      crypto: {
        ...DEFAULT_SITE_SETTINGS.payments.crypto,
        ...(saved?.payments?.crypto ?? {}),
      },
    },
    feesAndLimits: {
      ...DEFAULT_SITE_SETTINGS.feesAndLimits,
      ...(saved?.feesAndLimits ?? {}),
    },
    updatedAt: saved?.updatedAt,
  };
}

export interface CryptoInvoiceRecord {
  id: string;
  userId: string;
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
  transactionId?: string | null;
  creditedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
}

interface StoreData {
  users: UserRecord[];
  sessions: SessionRecord[];
  resetTokens: ResetTokenRecord[];
  cards: CardRecord[];
  notifications: NotificationRecord[];
  transactions: TransactionRecord[];
  orders: OrderRecord[];
  favorites: FavoriteRecord[];
  tickets: TicketRecord[];
  alerts: AlertRecord[];
  shares: ShareRecord[];
  referralRewards: ReferralRewardRecord[];
  redeemCodes: RedeemCodeRecord[];
  logProducts: LogProductRecord[];
  logCoupons: LogCouponRecord[];
  logReviews: LogReviewRecord[];
  logFavorites: LogFavoriteRecord[];
  cryptoInvoices: CryptoInvoiceRecord[];
  siteSettings?: SiteSettings;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path configuration');
}

export const CATALOG_ITEMS: CatalogItem[] = [
  {
    id: 'sg-charizard-199',
    category: 'singles',
    name: 'Charizard ex',
    setName: 'Scarlet & Violet — 151',
    code: '199/165',
    rarity: 'Illustration Rare',
    condition: 'Near Mint',
    price: 168.0,
    stock: 4,
    description: 'Full-art Special Illustration Rare pulled pack-fresh and sleeved.',
  },
  {
    id: 'sg-pikachu-238',
    category: 'singles',
    name: 'Pikachu ex',
    setName: 'Surging Sparks',
    code: '238/191',
    rarity: 'Illustration Rare',
    condition: 'Mint',
    price: 194.5,
    stock: 3,
    description: 'Tera Pikachu ex Special Illustration Rare with clean centering.',
  },
  {
    id: 'sg-umbreon-215',
    category: 'singles',
    name: 'Umbreon VMAX',
    setName: 'Evolving Skies',
    code: '215/203',
    rarity: 'Secret Rare',
    condition: 'Near Mint',
    price: 890.0,
    stock: 1,
    description: 'Iconic alternate art Umbreon VMAX, double-sleeved in top loader.',
  },
  {
    id: 'sg-mew-232',
    category: 'singles',
    name: 'Mew ex',
    setName: 'Paldean Fates',
    code: '232/091',
    rarity: 'Illustration Rare',
    condition: 'Mint',
    price: 112.0,
    stock: 6,
    description: 'Shiny Mew ex Special Illustration Rare with sharp corners.',
  },
  {
    id: 'sg-gengar-271',
    category: 'singles',
    name: 'Gengar VMAX',
    setName: 'Fusion Strike',
    code: '271/264',
    rarity: 'Secret Rare',
    condition: 'Lightly Played',
    price: 275.0,
    stock: 2,
    description: 'Alternate art Gengar VMAX with faint back edge whitening.',
  },
  {
    id: 'sg-lugia-186',
    category: 'singles',
    name: 'Lugia V',
    setName: 'Silver Tempest',
    code: '186/195',
    rarity: 'Ultra Rare',
    condition: 'Near Mint',
    price: 185.0,
    stock: 5,
    description: 'Alternate art Lugia V stored in magnetic one-touch case.',
  },
  {
    id: 'bx-151-etb',
    category: 'boxes',
    name: 'Scarlet & Violet 151 Elite Trainer Box',
    setName: 'Scarlet & Violet — 151',
    code: 'SV3.5-ETB',
    rarity: 'Sealed Box',
    condition: 'Factory Sealed',
    price: 94.0,
    stock: 9,
    description: '9 booster packs, Snorlax promo card, sleeves, dice, and collector guide.',
  },
  {
    id: 'bx-surging-bb',
    category: 'boxes',
    name: 'Surging Sparks Booster Box',
    setName: 'Surging Sparks',
    code: 'SV08-BB',
    rarity: 'Sealed Box',
    condition: 'Factory Sealed',
    price: 162.0,
    stock: 7,
    description: '36 factory-sealed English booster packs with original wrap.',
  },
  {
    id: 'bx-prismatic-etb',
    category: 'boxes',
    name: 'Prismatic Evolutions ETB',
    setName: 'Prismatic Evolutions',
    code: 'SV8.5-ETB',
    rarity: 'Sealed Box',
    condition: 'Factory Sealed',
    price: 88.0,
    stock: 5,
    description: 'Eevee promo card, 9 booster packs, and acrylic markers.',
  },
  {
    id: 'bk-holo-100',
    category: 'bulk',
    name: '100x Holo & Reverse Holo Lot',
    setName: 'Mixed Scarlet & Violet',
    code: 'BULK-H100',
    rarity: 'Holo Lot',
    condition: 'Near Mint',
    price: 18.0,
    stock: 22,
    description: 'No energies or duplicate commons. Pack-fresh assorted holos.',
  },
  {
    id: 'bk-ex-25',
    category: 'bulk',
    name: '25x Ultra Rare & ex Lot',
    setName: 'Modern Era Mix',
    code: 'BULK-EX25',
    rarity: 'Ultra Rare Lot',
    condition: 'Near Mint',
    price: 39.5,
    stock: 11,
    description: 'Guaranteed 25 authentic English Pokémon ex, V, or VSTAR cards.',
  },
  {
    id: 'bk-vintage-50',
    category: 'bulk',
    name: '50x WOTC Classic Common Lot',
    setName: 'Base / Jungle / Fossil',
    code: 'BULK-WOTC50',
    rarity: 'Vintage Lot',
    condition: 'Lightly Played',
    price: 34.0,
    stock: 6,
    description: 'Curated mix of vintage 1999–2000 Pokémon cards in binder-ready shape.',
  },
];

let cachedStore: StoreData | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function loadStore(): StoreData {
  if (cachedStore) {
    return cachedStore;
  }

  ensureDataDir();

  if (!fs.existsSync(STORE_PATH)) {
    cachedStore = {
      users: [],
      sessions: [],
      resetTokens: [],
      cards: [],
      notifications: [],
      transactions: [],
      orders: [],
      favorites: [],
      tickets: [],
      alerts: [],
      shares: [],
      referralRewards: [],
      redeemCodes: [],
      logProducts: [],
      logCoupons: [],
      logReviews: [],
      logFavorites: [],
      cryptoInvoices: [],
    };
    saveStore(cachedStore);
    return cachedStore;
  }

  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    cachedStore = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      resetTokens: Array.isArray(parsed.resetTokens) ? parsed.resetTokens : [],
      cards: Array.isArray(parsed.cards) ? parsed.cards : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      shares: Array.isArray(parsed.shares) ? parsed.shares : [],
      referralRewards: Array.isArray(parsed.referralRewards) ? parsed.referralRewards : [],
      redeemCodes: Array.isArray(parsed.redeemCodes) ? parsed.redeemCodes : [],
      logProducts: Array.isArray(parsed.logProducts) ? parsed.logProducts : [],
      logCoupons: Array.isArray(parsed.logCoupons) ? parsed.logCoupons : [],
      logReviews: Array.isArray(parsed.logReviews) ? parsed.logReviews : [],
      logFavorites: Array.isArray(parsed.logFavorites) ? parsed.logFavorites : [],
      cryptoInvoices: Array.isArray(parsed.cryptoInvoices) ? parsed.cryptoInvoices : [],
      siteSettings:
        parsed.siteSettings && typeof parsed.siteSettings === 'object'
          ? (parsed.siteSettings as SiteSettings)
          : undefined,
    };
  } catch {
    cachedStore = {
      users: [],
      sessions: [],
      resetTokens: [],
      cards: [],
      notifications: [],
      transactions: [],
      orders: [],
      favorites: [],
      tickets: [],
      alerts: [],
      shares: [],
      referralRewards: [],
      redeemCodes: [],
      logProducts: [],
      logCoupons: [],
      logReviews: [],
      logFavorites: [],
      cryptoInvoices: [],
    };
  }

  return cachedStore;
}

export function saveStore(store: StoreData): void {
  ensureDataDir();
  cachedStore = store;
  const tmpPath = path.resolve(DATA_DIR, `store.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temporary store path');
  }
  const serialized = JSON.stringify(store, null, 2);
  fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return { hash: derived.toString('hex'), salt };
}

export function verifyPassword(password: string, expectedHashHex: string, saltHex: string): boolean {
  try {
    const expected = Buffer.from(expectedHashHex, 'hex');
    const actual = crypto.scryptSync(password, saltHex, 64, {
      N: 16384,
      r: 8,
      p: 1,
    });
    if (expected.length !== actual.length) {
      return false;
    }
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function ensureReferralCode(user: UserRecord): string {
  if (!user.referralCode) {
    const suffix = crypto.createHash('sha256').update(user.id).digest('hex').slice(0, 6).toUpperCase();
    user.referralCode = `PCC-${suffix}`;
  }
  return user.referralCode;
}

export const REFERRAL_MIN_DEPOSIT_USD = 100;
export const REFERRAL_COMMISSION_RATE = 0.05;

export function creditReferralBonus(
  store: StoreData,
  depositor: UserRecord,
  depositTransactionId: string,
  depositAmount: number
): ReferralRewardRecord | null {
  const settings = getSiteSettings(store);
  const minDepositUsd = settings.feesAndLimits.referralMinDepositUsd;
  const commissionRate = settings.feesAndLimits.referralCommissionPercent / 100;

  if (!depositor.referredBy || depositAmount < minDepositUsd || commissionRate <= 0) {
    return null;
  }
  if (depositor.referredBy === depositor.id) {
    return null;
  }
  const alreadyCredited = store.referralRewards.some(
    (r) => r.depositTransactionId === depositTransactionId
  );
  if (alreadyCredited) {
    return null;
  }

  const referrer = store.users.find((u) => u.id === depositor.referredBy);
  if (!referrer) {
    return null;
  }

  const rewardAmount = Number((depositAmount * commissionRate).toFixed(2));
  if (rewardAmount <= 0) {
    return null;
  }

  const nowIso = new Date().toISOString();
  referrer.balance = Number(((referrer.balance ?? 0) + rewardAmount).toFixed(2));
  referrer.updatedAt = nowIso;

  const rewardRecord: ReferralRewardRecord = {
    id: crypto.randomUUID(),
    referrerId: referrer.id,
    referredUserId: depositor.id,
    referredUsername: depositor.username,
    depositTransactionId,
    depositAmount: Number(depositAmount.toFixed(2)),
    rewardAmount,
    createdAt: nowIso,
  };

  store.referralRewards.unshift(rewardRecord);

  const pctLabel = Number(settings.feesAndLimits.referralCommissionPercent.toFixed(2));
  store.transactions.unshift({
    id: crypto.randomUUID(),
    userId: referrer.id,
    type: 'referral',
    amount: rewardAmount,
    description: `Referral reward (${pctLabel}% of $${depositAmount.toFixed(2)} deposit by ${depositor.username})`,
    status: 'Completed',
    method: 'Referral Bonus',
    referenceId: rewardRecord.id.slice(0, 8).toUpperCase(),
    createdAt: nowIso,
  });

  pushNotification(
    store,
    referrer.id,
    'Referral reward credited',
    `You earned $${rewardAmount.toFixed(2)} (${pctLabel}%) from ${depositor.username}'s $${depositAmount.toFixed(2)} confirmed deposit.`,
    'account'
  );

  return rewardRecord;
}

export function pruneExpiredRecords(store: StoreData): boolean {
  const now = Date.now();
  const prevSessions = store.sessions.length;
  const prevResets = store.resetTokens.length;

  store.sessions = store.sessions.filter((session) => Date.parse(session.expiresAt) > now);
  store.resetTokens = store.resetTokens.filter(
    (token) => !token.used && Date.parse(token.expiresAt) > now
  );

  return store.sessions.length !== prevSessions || store.resetTokens.length !== prevResets;
}

export function pushNotification(
  store: StoreData,
  userId: string,
  title: string,
  body: string,
  category: NotificationRecord['category']
): void {
  store.notifications.unshift({
    id: crypto.randomUUID(),
    userId,
    title,
    body,
    category,
    read: false,
    createdAt: new Date().toISOString(),
  });
  // Keep latest 50 per user
  let count = 0;
  store.notifications = store.notifications.filter((n) => {
    if (n.userId !== userId) {
      return true;
    }
    count += 1;
    return count <= 50;
  });
}

export function toPublicUser(user: UserRecord, store: StoreData) {
  const userCards = store.cards.filter((card) => card.userId === user.id);
  const totalCopies = userCards.reduce((sum, card) => sum + card.quantity, 0);
  const totalValue = userCards.reduce((sum, card) => sum + card.quantity * card.estimatedValue, 0);
  const activeOrders = store.orders.filter((order) => order.userId === user.id).length;
  const unreadNotifications = store.notifications.filter((n) => n.userId === user.id && !n.read).length;
  const favoriteCount = store.favorites.filter((f) => f.userId === user.id).length;
  const openTickets = store.tickets.filter((t) => t.userId === user.id && t.status === 'Open').length;

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    balance: Number((user.balance ?? 0).toFixed(2)),
    referralCode: ensureReferralCode(user),
    isAdmin: user.role === 'admin',
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    telegramHandle: user.telegramHandle ?? null,
    deletionRequestedAt: user.deletionRequestedAt ?? null,
    deletionReason: user.deletionReason ?? null,
    stats: {
      uniqueCards: userCards.length,
      totalCopies,
      portfolioValue: Number(totalValue.toFixed(2)),
      activeOrders,
      unreadNotifications,
      favoriteCount,
      openTickets,
    },
  };
}
