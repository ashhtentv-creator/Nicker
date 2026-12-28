import type {
  AlertRecord,
  AuthResponse,
  CardCondition,
  CardRarity,
  CardRecord,
  CatalogCategory,
  CatalogItem,
  ChallengeResponse,
  CouponValidationResult,
  LegalDocument,
  LogCategorySummary,
  LogProductRecord,
  LogReviewRecord,
  NotificationRecord,
  OrderRecord,
  ReferralSummary,
  SessionInfo,
  ShareRecord,
  TicketCategory,
  TicketLimitSummary,
  TicketRecord,
  TicketStatus,
  TransactionRecord,
  UserProfile,
  VerifyChallengeResponse,
} from './types';

// Keep auth token strictly in memory (never in localStorage or sessionStorage)
let inMemoryToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemoryToken = token;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hashBuffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function solveHumanVerification(): Promise<VerifyChallengeResponse> {
  const challenge = await apiRequest<ChallengeResponse>('/api/auth/challenge', {
    method: 'GET',
  });

  const prefix = '0'.repeat(challenge.difficulty);
  let counter = 0;
  let solution = '';

  while (counter < 250_000) {
    const candidate = counter.toString(36);
    const digest = await sha256Hex(`${challenge.nonce}:${candidate}`);
    if (digest.startsWith(prefix)) {
      solution = candidate;
      break;
    }
    counter += 1;
    if (counter % 250 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  if (!solution) {
    throw new ApiError('Verification timed out. Please retry.', 408);
  }

  return apiRequest<VerifyChallengeResponse>('/api/auth/verify-challenge', {
    method: 'POST',
    body: JSON.stringify({
      challengeId: challenge.challengeId,
      solution,
    }),
  });
}

export async function checkUsernameAvailability(
  username: string
): Promise<{ available: boolean; valid?: boolean; error?: string }> {
  return apiRequest(`/api/auth/check-username?username=${encodeURIComponent(username)}`, {
    method: 'GET',
  });
}

export async function registerAccount(input: {
  username: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
  verificationToken: string;
  referralCode?: string;
}): Promise<AuthResponse> {
  const res = await apiRequest<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setSessionToken(res.token);
  return res;
}

export async function loginAccount(input: {
  identifier: string;
  password: string;
  rememberMe: boolean;
  verificationToken: string;
}): Promise<AuthResponse> {
  const res = await apiRequest<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setSessionToken(res.token);
  return res;
}

export async function fetchCurrentUser(): Promise<{ user: UserProfile }> {
  return apiRequest<{ user: UserProfile }>('/api/auth/me', { method: 'GET' });
}

export async function logoutAccount(): Promise<void> {
  try {
    await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  } finally {
    setSessionToken(null);
  }
}

export async function updateRecoveryEmail(email: string | null): Promise<{ user: UserProfile }> {
  return apiRequest<{ user: UserProfile }>('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify({ email }),
  });
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  return apiRequest<{ ok: boolean; message: string }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function requestPasswordReset(input: {
  email: string;
  verificationToken: string;
}): Promise<{ ok: boolean; message: string }> {
  return apiRequest<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function confirmPasswordReset(input: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  return apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchLegalDocument(kind: 'privacy' | 'terms'): Promise<LegalDocument> {
  return apiRequest<LegalDocument>(`/api/legal/${kind}`, { method: 'GET' });
}

// Dashboard API methods
export async function fetchDashboard(): Promise<{
  user: UserProfile;
  recentTransactions: TransactionRecord[];
  recentOrders: OrderRecord[];
  favoriteIds: string[];
  featuredItems: CatalogItem[];
}> {
  return apiRequest('/api/dashboard', { method: 'GET' });
}

export async function fetchNotifications(): Promise<{
  notifications: NotificationRecord[];
  user: UserProfile;
}> {
  return apiRequest('/api/notifications', { method: 'GET' });
}

export async function markAllNotificationsRead(): Promise<{ ok: boolean; user: UserProfile }> {
  return apiRequest('/api/notifications/read-all', { method: 'POST' });
}

export async function fetchCatalog(params?: {
  category?: CatalogCategory;
  q?: string;
}): Promise<{ items: CatalogItem[]; favoriteIds: string[] }> {
  const search = new URLSearchParams();
  if (params?.category) {
    search.set('category', params.category);
  }
  if (params?.q) {
    search.set('q', params.q);
  }
  const suffix = search.toString() ? `?${search.toString()}` : '';
  return apiRequest(`/api/catalog${suffix}`, { method: 'GET' });
}

export async function fetchFavorites(): Promise<{ items: CatalogItem[]; favoriteIds: string[] }> {
  return apiRequest('/api/favorites', { method: 'GET' });
}

export async function toggleFavorite(catalogItemId: string): Promise<{
  favorited: boolean;
  favoriteIds: string[];
  user: UserProfile;
}> {
  return apiRequest('/api/favorites/toggle', {
    method: 'POST',
    body: JSON.stringify({ catalogItemId }),
  });
}

export async function fetchTransactions(): Promise<{
  transactions: TransactionRecord[];
  user: UserProfile;
}> {
  return apiRequest('/api/finance/transactions', { method: 'GET' });
}

export async function addFunds(amount: number, method: string): Promise<{ user: UserProfile }> {
  return apiRequest('/api/finance/add-funds', {
    method: 'POST',
    body: JSON.stringify({ amount, method }),
  });
}

export async function requestPendingDeposit(input: {
  amount: number;
  method: string;
  senderTag: string;
  referenceId: string;
}): Promise<{ transaction: TransactionRecord; user: UserProfile }> {
  return apiRequest('/api/finance/request-deposit', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchReferrals(): Promise<ReferralSummary> {
  return apiRequest<ReferralSummary>('/api/referrals', { method: 'GET' });
}

export async function fetchRedeemHistory(): Promise<{
  redemptions: TransactionRecord[];
  cooldownEndsAt: string | null;
  user: UserProfile;
}> {
  return apiRequest('/api/codes/history', { method: 'GET' });
}

export async function redeemPromoCode(code: string): Promise<{
  ok: boolean;
  message: string;
  transaction: TransactionRecord;
  cooldownEndsAt: string | null;
  user: UserProfile;
}> {
  return apiRequest('/api/codes/redeem', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function fetchOrders(category?: CatalogCategory): Promise<{
  orders: OrderRecord[];
  user: UserProfile;
}> {
  const suffix = category ? `?category=${encodeURIComponent(category)}` : '';
  return apiRequest(`/api/orders${suffix}`, { method: 'GET' });
}

export async function placeOrder(catalogItemId: string, quantity = 1): Promise<{
  order: OrderRecord;
  user: UserProfile;
}> {
  return apiRequest('/api/orders', {
    method: 'POST',
    body: JSON.stringify({ catalogItemId, quantity }),
  });
}

export async function fetchSessions(): Promise<{ sessions: SessionInfo[] }> {
  return apiRequest('/api/sessions', { method: 'GET' });
}

export async function revokeSession(sessionId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
}

export async function revokeAllSessions(): Promise<{ ok: boolean }> {
  return apiRequest('/api/sessions', { method: 'DELETE' });
}

export async function updateTwoFactor(enabled: boolean): Promise<{ user: UserProfile }> {
  return apiRequest('/api/auth/two-factor', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
}

export async function updateTelegramHandle(handle: string | null): Promise<{ user: UserProfile }> {
  return apiRequest('/api/auth/telegram', {
    method: 'POST',
    body: JSON.stringify({ handle }),
  });
}

export async function requestAccountDeletion(reason: string): Promise<{ user: UserProfile }> {
  return apiRequest('/api/auth/delete-request', {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function cancelAccountDeletion(): Promise<{ user: UserProfile }> {
  return apiRequest('/api/auth/delete-request', {
    method: 'DELETE',
  });
}

export interface TicketAttachmentUpload {
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  size: number;
  dataUrl: string;
}

export async function fetchTickets(): Promise<{
  tickets: TicketRecord[];
  limit: TicketLimitSummary;
}> {
  return apiRequest('/api/tickets', { method: 'GET' });
}

export async function createTicket(input: {
  subject: string;
  category: TicketCategory;
  message: string;
  relatedOrderId?: string | null;
  relatedDepositId?: string | null;
  attachments?: TicketAttachmentUpload[];
}): Promise<{ ticket: TicketRecord; limit: TicketLimitSummary; user: UserProfile }> {
  return apiRequest('/api/tickets', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function replyToTicket(
  ticketId: string,
  input: { message: string; attachments?: TicketAttachmentUpload[] }
): Promise<{ ticket: TicketRecord; user: UserProfile }> {
  return apiRequest(`/api/tickets/${encodeURIComponent(ticketId)}/replies`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateTicketStatus(
  ticketId: string,
  status: TicketStatus
): Promise<{ ticket: TicketRecord; user: UserProfile }> {
  return apiRequest(`/api/tickets/${encodeURIComponent(ticketId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function fetchAlerts(): Promise<{ alerts: AlertRecord[] }> {
  return apiRequest('/api/alerts', { method: 'GET' });
}

export async function createAlert(input: {
  query: string;
  category: CatalogCategory;
}): Promise<{ alert: AlertRecord; user: UserProfile }> {
  return apiRequest('/api/alerts', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteAlert(id: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/alerts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchShares(): Promise<{ shares: ShareRecord[] }> {
  return apiRequest('/api/shares', { method: 'GET' });
}

export async function createShare(input: {
  label: string;
  scope: 'binder' | 'orders';
}): Promise<{ share: ShareRecord }> {
  return apiRequest('/api/shares', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteShare(id: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/shares/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Card Binder CRUD
export async function fetchCards(params?: {
  q?: string;
  condition?: string;
}): Promise<{ cards: CardRecord[]; user: UserProfile }> {
  const search = new URLSearchParams();
  if (params?.q) {
    search.set('q', params.q);
  }
  if (params?.condition && params.condition !== 'All') {
    search.set('condition', params.condition);
  }
  const suffix = search.toString() ? `?${search.toString()}` : '';
  return apiRequest(`/api/cards${suffix}`, { method: 'GET' });
}

export async function createCard(input: {
  name: string;
  setName: string;
  cardNumber: string;
  condition: CardCondition;
  rarity: CardRarity;
  quantity: number;
  estimatedValue: number;
  notes: string;
}): Promise<{ card: CardRecord; user: UserProfile }> {
  return apiRequest('/api/cards', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateCard(
  id: string,
  input: Partial<{
    name: string;
    setName: string;
    cardNumber: string;
    condition: CardCondition;
    rarity: CardRarity;
    quantity: number;
    estimatedValue: number;
    notes: string;
  }>
): Promise<{ card: CardRecord; user: UserProfile }> {
  return apiRequest(`/api/cards/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function deleteCard(id: string): Promise<{ ok: boolean; user: UserProfile }> {
  return apiRequest(`/api/cards/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function generateStrongPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_';
  const all = upper + lower + digits + symbols;

  const getIndex = (max: number): number => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
  };

  const chars = [
    upper[getIndex(upper.length)],
    lower[getIndex(lower.length)],
    digits[getIndex(digits.length)],
    symbols[getIndex(symbols.length)],
  ];

  while (chars.length < length) {
    chars.push(all[getIndex(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = getIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

// Buy Logs Storefront API
export async function fetchLogProducts(params?: {
  q?: string;
  groupId?: string;
  category?: string;
}): Promise<{
  products: LogProductRecord[];
  categories: LogCategorySummary[];
  favoriteIds: string[];
  reviewCounts: Record<string, number>;
  totalCatalogCount: number;
}> {
  const search = new URLSearchParams();
  if (params?.q) search.set('q', params.q);
  if (params?.groupId) search.set('groupId', params.groupId);
  if (params?.category && params.category !== 'ALL') search.set('category', params.category);
  const suffix = search.toString() ? `?${search.toString()}` : '';
  return apiRequest(`/api/logs/products${suffix}`, { method: 'GET' });
}

export async function toggleLogFavorite(productId: string): Promise<{
  favorited: boolean;
  favoriteIds: string[];
}> {
  return apiRequest('/api/logs/favorites/toggle', {
    method: 'POST',
    body: JSON.stringify({ productId }),
  });
}

export async function fetchLogProductReviews(productId: string): Promise<{
  reviews: LogReviewRecord[];
  canReview: boolean;
}> {
  return apiRequest(`/api/logs/products/${encodeURIComponent(productId)}/reviews`, {
    method: 'GET',
  });
}

export async function submitLogProductReview(
  productId: string,
  input: { rating: number; comment: string }
): Promise<{ review: LogReviewRecord }> {
  return apiRequest(`/api/logs/products/${encodeURIComponent(productId)}/reviews`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function validateLogCoupon(
  code: string,
  subtotal: number
): Promise<CouponValidationResult> {
  return apiRequest<CouponValidationResult>('/api/logs/coupons/validate', {
    method: 'POST',
    body: JSON.stringify({ code, subtotal }),
  });
}

export async function purchaseLogProduct(input: {
  productId: string;
  optionId?: string;
  quantity: number;
  couponCode?: string;
}): Promise<{
  order: OrderRecord;
  discountAmount: number;
  user: UserProfile;
}> {
  return apiRequest('/api/logs/purchase', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

