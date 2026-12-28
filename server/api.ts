import crypto from 'crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  CATALOG_ITEMS,
  type CardCondition,
  type CardRarity,
  type CardRecord,
  type CatalogCategory,
  type CryptoInvoiceRecord,
  type LogCouponRecord,
  type LogProductOption,
  type LogProductRecord,
  type LogReviewRecord,
  type OrderRecord,
  type RedeemCodeRecord,
  type SiteSettings,
  type TicketAttachment,
  type TicketCategory,
  type TicketMessage,
  type TicketRecord,
  type TicketStatus,
  type UserRecord,
  creditReferralBonus,
  ensureReferralCode,
  generateOpaqueToken,
  getSiteSettings,
  hashPassword,
  loadStore,
  pruneExpiredRecords,
  pushNotification,
  saveStore,
  sha256Hex,
  toPublicUser,
  verifyPassword,
} from './store.ts';
import {
  NOWPAYMENTS_CURRENCY_MAP,
  type SupportedCryptoCoin,
  createNowPayment,
  getNowPaymentStatus,
  getNowPaymentsConfig,
  isConfirmedNowPaymentStatus,
  isTerminalFailedNowPaymentStatus,
  verifyNowPaymentsSignature,
} from './nowpayments.ts';

export const apiRouter = express.Router();

const SESSION_COOKIE_NAME = 'pcc_session';
const SESSION_DURATION_DEFAULT_MS = 24 * 60 * 60 * 1000; // 1 day
const SESSION_DURATION_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const CHALLENGE_TTL_MS = 3 * 60 * 1000; // 3 minutes
const VERIFICATION_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes
const CHALLENGE_DIFFICULTY = 3;
const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ALLOWED_CONDITIONS: ReadonlySet<CardCondition> = new Set([
  'Mint',
  'Near Mint',
  'Lightly Played',
  'Moderately Played',
  'Heavily Played',
  'Graded',
]);

const ALLOWED_RARITIES: ReadonlySet<CardRarity> = new Set([
  'Common',
  'Uncommon',
  'Rare',
  'Holo Rare',
  'Ultra Rare',
  'Secret Rare',
  'Illustration Rare',
]);

const ALLOWED_CATEGORIES: ReadonlySet<CatalogCategory> = new Set(['singles', 'boxes', 'bulk']);
const ALLOWED_TICKET_CATEGORIES: ReadonlySet<TicketCategory> = new Set([
  'Card order',
  'Log purchase',
  'Bulk card purchase',
  'Balance deposit / payment',
  'General',
  'Orders',
  'Account',
  'Card Grading',
]);

const TICKET_MAX_PER_24H = 5;
const TICKET_WINDOW_MS = 24 * 60 * 60 * 1000;
const TICKET_MAX_ATTACHMENTS = 6;
const TICKET_MAX_IMAGE_BYTES = 900 * 1024; // 900 KiB
const ALLOWED_IMAGE_MIME_TYPES: ReadonlySet<TicketAttachment['mimeType']> = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);
const DATA_URL_IMAGE_REGEX = /^data:(image\/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/=]+)$/;

function hasValidImageSignature(buf: Buffer, mimeType: TicketAttachment['mimeType']): boolean {
  if (buf.length < 12) {
    return false;
  }
  switch (mimeType) {
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/png':
      return (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      );
    case 'image/gif':
      return (
        buf[0] === 0x47 &&
        buf[1] === 0x49 &&
        buf[2] === 0x46 &&
        buf[3] === 0x38 &&
        (buf[4] === 0x37 || buf[4] === 0x39) &&
        buf[5] === 0x61
      );
    case 'image/webp':
      return (
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    default:
      return false;
  }
}

function parseTicketAttachments(
  rawAttachments: unknown
): { ok: true; attachments: TicketAttachment[] } | { ok: false; error: string } {
  if (rawAttachments === undefined || rawAttachments === null) {
    return { ok: true, attachments: [] };
  }
  if (!Array.isArray(rawAttachments)) {
    return { ok: false, error: 'Attachments must be an array.' };
  }
  if (rawAttachments.length > TICKET_MAX_ATTACHMENTS) {
    return { ok: false, error: `You can attach up to ${TICKET_MAX_ATTACHMENTS} images.` };
  }

  const sanitized: TicketAttachment[] = [];
  for (const item of rawAttachments) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Invalid image attachment.' };
    }
    const record = item as Record<string, unknown>;
    const rawUrl = typeof record.dataUrl === 'string' ? record.dataUrl.trim() : '';
    const match = DATA_URL_IMAGE_REGEX.exec(rawUrl);
    if (!match) {
      return {
        ok: false,
        error: 'Only JPEG, PNG, GIF, and WebP images are allowed.',
      };
    }
    const mimeType = match[1] as TicketAttachment['mimeType'];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return { ok: false, error: 'Unsupported image format.' };
    }
    const base64Payload = match[2];
    const buffer = Buffer.from(base64Payload, 'base64');
    if (buffer.length === 0 || buffer.length > TICKET_MAX_IMAGE_BYTES) {
      return {
        ok: false,
        error: 'Each image must be 900 KiB or smaller.',
      };
    }
    if (!hasValidImageSignature(buffer, mimeType)) {
      return {
        ok: false,
        error: 'One of the uploaded files is not a valid image.',
      };
    }
    const safeName =
      typeof record.name === 'string'
        ? record.name.replace(/[^\w.\- ]+/g, '').trim().slice(0, 80) || 'screenshot'
        : 'screenshot';

    sanitized.push({
      id: crypto.randomUUID(),
      name: safeName,
      mimeType,
      size: buffer.length,
      dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
    });
  }

  return { ok: true, attachments: sanitized };
}

function getTicketLimitSummary(tickets: TicketRecord[], userId: string) {
  const cutoff = Date.now() - TICKET_WINDOW_MS;
  const recent = tickets
    .filter((t) => t.userId === userId && Date.parse(t.createdAt) > cutoff)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  const usedLast24h = recent.length;
  const remaining = Math.max(0, TICKET_MAX_PER_24H - usedLast24h);
  const nextSlotAt =
    usedLast24h >= TICKET_MAX_PER_24H && recent[0]
      ? new Date(Date.parse(recent[0].createdAt) + TICKET_WINDOW_MS).toISOString()
      : null;

  return {
    maxPer24h: TICKET_MAX_PER_24H,
    usedLast24h,
    remaining,
    nextSlotAt,
  };
}

function normalizeTicketForResponse(ticket: TicketRecord): TicketRecord {
  const shortId = ticket.id.slice(0, 6).toUpperCase();
  return {
    ...ticket,
    ticketNumber: ticket.ticketNumber || `TKT-${shortId}`,
    attachments: Array.isArray(ticket.attachments) ? ticket.attachments : [],
    replies: Array.isArray(ticket.replies) ? ticket.replies : [],
    updatedAt: ticket.updatedAt || ticket.createdAt,
  };
}

const PROMO_CODES: Record<string, { amount: number; label: string }> = {
  WELCOME10: { amount: 10, label: 'Welcome Trainer Bonus' },
  POKEBALL25: { amount: 25, label: 'Pokéball Collector Credit' },
  TRAINER50: { amount: 50, label: 'Trainer Vault Bonus' },
};

const VERIFICATION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface ChallengeEntry {
  id: string;
  nonce: string;
  difficulty: number;
  expiresAt: number;
  used: boolean;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const challenges = new Map<string, ChallengeEntry>();
const usedVerificationTokens = new Map<string, number>();
const rateLimits = new Map<string, RateBucket>();

function cleanupEphemeralMaps(): void {
  const now = Date.now();
  for (const [id, entry] of challenges.entries()) {
    if (entry.used || entry.expiresAt <= now) {
      challenges.delete(id);
    }
  }
  for (const [jti, exp] of usedVerificationTokens.entries()) {
    if (exp <= now) {
      usedVerificationTokens.delete(jti);
    }
  }
  for (const [key, bucket] of rateLimits.entries()) {
    if (bucket.resetAt <= now) {
      rateLimits.delete(key);
    }
  }
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    cleanupEphemeralMaps();
    const key = `${bucketName}:${getClientIp(req)}`;
    const now = Date.now();
    const current = rateLimits.get(key);

    if (!current || current.resetAt <= now) {
      rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (current.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSec} seconds and try again.`,
      });
      return;
    }

    current.count += 1;
    next();
  };
}

function signVerificationToken(challengeId: string): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + VERIFICATION_TOKEN_TTL_MS;
  const jti = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(
    JSON.stringify({ cid: challengeId, jti, exp: expiresAt }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', VERIFICATION_SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function consumeVerificationToken(token: unknown): boolean {
  if (typeof token !== 'string' || !token.includes('.')) {
    return false;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', VERIFICATION_SECRET)
    .update(payloadB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return false;
  }
  if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      jti?: string;
      exp?: number;
    };
    if (typeof parsed.jti !== 'string' || typeof parsed.exp !== 'number') {
      return false;
    }
    if (parsed.exp <= Date.now()) {
      return false;
    }
    if (usedVerificationTokens.has(parsed.jti)) {
      return false;
    }
    usedVerificationTokens.set(parsed.jti, parsed.exp);
    return true;
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) {
    return cookies;
  }
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

function emitSessionCookie(res: Response, token: string, maxAgeMs: number): void {
  const maxAgeSec = Math.floor(maxAgeMs / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function extractRequestToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) {
      return { token: bearer, viaCookie: false };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function isSameOriginMutationAllowed(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  if (typeof origin === 'string' && typeof hostHeader === 'string') {
    try {
      const originHost = new URL(origin).host;
      const expectedHost = hostHeader.split(',')[0].trim();
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}

interface AuthenticatedRequest extends Request {
  authUser?: UserRecord;
  authTokenHash?: string;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  if (viaCookie && !isSameOriginMutationAllowed(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }

  const store = loadStore();
  if (pruneExpiredRecords(store)) {
    saveStore(store);
  }

  const tokenHash = sha256Hex(token);
  const session = store.sessions.find((s) => s.tokenHash === tokenHash);
  if (!session) {
    if (viaCookie) {
      clearSessionCookie(res);
    }
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }

  const user = store.users.find((u) => u.id === session.userId);
  if (!user || user.deletedAt) {
    if (viaCookie) {
      clearSessionCookie(res);
    }
    res.status(401).json({ error: 'Account not found or deactivated. Please sign in again.' });
    return;
  }

  req.authUser = user;
  req.authTokenHash = tokenHash;
  next();
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

// Health check
apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'PokemonCC.xyz API' });
});

// Legal documents API
apiRouter.get('/legal/privacy', (_req, res) => {
  res.json({
    title: 'Privacy Policy',
    brand: 'PokemonCC.xyz',
    lastUpdated: '2026-12-27',
    sections: [
      {
        number: 1,
        heading: 'Information We Collect',
        body: 'We collect information that you provide directly to us, such as when you create an account, add cards to your binder, configure a recovery email, or contact us for support.',
      },
      {
        number: 2,
        heading: 'How We Use Your Information',
        body: 'We use the information we collect to provide, maintain, and improve PokemonCC.xyz, authenticate your account sessions, protect against automated abuse, and communicate with you about account recovery.',
      },
      {
        number: 3,
        heading: 'Information Sharing',
        body: 'We do not sell, trade, or rent your personal information to third parties. We may share your information only in certain limited circumstances as described in this policy or required by law.',
      },
      {
        number: 4,
        heading: 'Data Security',
        body: 'We implement appropriate technical and organizational measures to protect your account data, including salted scrypt password hashing, hashed session tokens, and human verification checks on authentication endpoints.',
      },
      {
        number: 5,
        heading: 'Your Rights',
        body: 'You have the right to access, update, or remove your saved card collection and optional recovery email at any time from your PokemonCC.xyz account settings.',
      },
      {
        number: 6,
        heading: 'Cookies and Tracking',
        body: 'We use strictly necessary HttpOnly session cookies when you sign in to maintain your authenticated session across page refreshes and protect your account against unauthorized access.',
      },
      {
        number: 7,
        heading: 'Changes to This Policy',
        body: 'We may update our Privacy Policy from time to time. We will notify you of any changes by posting the updated Privacy Policy on this page with a revised date.',
      },
    ],
  });
});

apiRouter.get('/legal/terms', (_req, res) => {
  res.json({
    title: 'Terms of Service',
    brand: 'PokemonCC.xyz',
    lastUpdated: '2026-12-27',
    sections: [
      {
        number: 1,
        heading: 'Acceptance of Terms',
        body: 'By accessing and using PokemonCC.xyz, you accept and agree to be bound by the terms and provisions of this agreement.',
      },
      {
        number: 2,
        heading: 'Use License',
        body: 'Permission is granted to temporarily access and use the materials and collection tracking features on PokemonCC.xyz for personal, non-commercial use only.',
      },
      {
        number: 3,
        heading: 'User Account',
        body: 'You are responsible for maintaining the confidentiality of your account and password. You agree to accept responsibility for all activities that occur under your account.',
      },
      {
        number: 4,
        heading: 'Prohibited Uses',
        body: 'You may not use our service in any way that causes, or may cause, damage to the service, automated abuse, credential stuffing, or impairment of the availability or accessibility of PokemonCC.xyz.',
      },
      {
        number: 5,
        heading: 'Limitation of Liability',
        body: 'In no event shall PokemonCC.xyz or its contributors be liable for any damages arising out of the use or inability to use the materials or estimated valuation data on our service.',
      },
      {
        number: 6,
        heading: 'Changes to Terms',
        body: 'We reserve the right to revise these terms of service at any time without notice. By using this service you are agreeing to be bound by the then current version of these terms of service.',
      },
    ],
  });
});

// Security verification challenge
apiRouter.get('/auth/challenge', createRateLimiter('challenge', 45, 60_000), (_req, res) => {
  cleanupEphemeralMaps();
  const id = crypto.randomBytes(12).toString('hex');
  const nonce = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;

  challenges.set(id, {
    id,
    nonce,
    difficulty: CHALLENGE_DIFFICULTY,
    expiresAt,
    used: false,
  });

  res.json({
    challengeId: id,
    nonce,
    difficulty: CHALLENGE_DIFFICULTY,
    expiresAt,
  });
});

apiRouter.post('/auth/verify-challenge', createRateLimiter('verify', 45, 60_000), (req, res) => {
  cleanupEphemeralMaps();
  const { challengeId, solution } = (req.body ?? {}) as { challengeId?: unknown; solution?: unknown };

  if (typeof challengeId !== 'string' || typeof solution !== 'string' || solution.length > 32) {
    res.status(400).json({ error: 'Invalid verification challenge payload.' });
    return;
  }

  const entry = challenges.get(challengeId);
  if (!entry || entry.used || entry.expiresAt <= Date.now()) {
    res.status(400).json({ error: 'Verification challenge expired. Please retry.' });
    return;
  }

  const digest = sha256Hex(`${entry.nonce}:${solution}`);
  const prefix = '0'.repeat(entry.difficulty);
  if (!digest.startsWith(prefix)) {
    res.status(400).json({ error: 'Verification failed. Please retry.' });
    return;
  }

  entry.used = true;
  challenges.delete(challengeId);

  const { token, expiresAt } = signVerificationToken(challengeId);
  res.json({
    verified: true,
    verificationToken: token,
    expiresAt,
  });
});

// Check username availability
apiRouter.get('/auth/check-username', createRateLimiter('check-user', 60, 60_000), (req, res) => {
  const raw = req.query.username;
  if (typeof raw !== 'string') {
    res.status(400).json({ available: false, error: 'Username is required.' });
    return;
  }
  const username = raw.trim().toLowerCase();
  if (!USERNAME_REGEX.test(username)) {
    res.json({
      available: false,
      valid: false,
      error: '3–24 characters · lowercase letters, numbers, underscore',
    });
    return;
  }

  const store = loadStore();
  const exists = store.users.some((u) => u.username === username);
  res.json({
    available: !exists,
    valid: true,
    username,
  });
});

// Register account
apiRouter.post('/auth/register', createRateLimiter('register', 12, 15 * 60_000), (req, res) => {
  const { username, password, confirmPassword, acceptedTerms, verificationToken, referralCode } = (req.body ?? {}) as {
    username?: unknown;
    password?: unknown;
    confirmPassword?: unknown;
    acceptedTerms?: unknown;
    verificationToken?: unknown;
    referralCode?: unknown;
  };

  if (!consumeVerificationToken(verificationToken)) {
    res.status(400).json({ error: 'Human verification expired or invalid. Please verify again.' });
    return;
  }

  if (typeof username !== 'string' || typeof password !== 'string' || typeof confirmPassword !== 'string') {
    res.status(400).json({ error: 'All required fields must be filled out.' });
    return;
  }

  const normalizedUsername = username.trim().toLowerCase();
  if (!USERNAME_REGEX.test(normalizedUsername)) {
    res.status(400).json({
      error: 'Username must be 3–24 characters using only lowercase letters, numbers, and underscores.',
    });
    return;
  }

  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  if (password !== confirmPassword) {
    res.status(400).json({ error: 'Passwords do not match.' });
    return;
  }

  if (acceptedTerms !== true) {
    res.status(400).json({ error: 'You must accept the Terms of Service and Privacy Policy.' });
    return;
  }

  const store = loadStore();
  pruneExpiredRecords(store);

  if (store.users.some((u) => u.username === normalizedUsername)) {
    res.status(409).json({ error: 'That username is already taken. Try another one.' });
    return;
  }

  const normalizedRefCode =
    typeof referralCode === 'string' ? referralCode.trim().toUpperCase().slice(0, 32) : '';
  const referrer = normalizedRefCode
    ? store.users.find((u) => ensureReferralCode(u).toUpperCase() === normalizedRefCode)
    : undefined;

  const nowIso = new Date().toISOString();
  const { hash, salt } = hashPassword(password);
  const newUser: UserRecord = {
    id: crypto.randomUUID(),
    username: normalizedUsername,
    email: null,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: nowIso,
    updatedAt: nowIso,
    acceptedTermsAt: nowIso,
    lastLoginAt: nowIso,
    balance: 0,
    referredBy: referrer ? referrer.id : null,
    referredByCode: referrer ? ensureReferralCode(referrer) : null,
    redeemedCodes: [],
  };
  ensureReferralCode(newUser);
  store.users.push(newUser);

  if (referrer) {
    pushNotification(
      store,
      referrer.id,
      'New referral joined',
      `${newUser.username} registered with your referral code. You will earn 5% automatically on confirmed deposits of $100 or more.`,
      'account'
    );
  }

  pushNotification(
    store,
    newUser.id,
    'Welcome to PokemonCC.xyz',
    'Try redeeming WELCOME10 in Redeem Code for $10.00 in collector sandbox credit.',
    'promo'
  );

  const sessionToken = generateOpaqueToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_REMEMBER_MS).toISOString();
  store.sessions.push({
    id: crypto.randomUUID(),
    tokenHash: sha256Hex(sessionToken),
    userId: newUser.id,
    rememberMe: true,
    createdAt: nowIso,
    expiresAt,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
  });

  saveStore(store);
  emitSessionCookie(res, sessionToken, SESSION_DURATION_REMEMBER_MS);

  res.status(201).json({
    token: sessionToken,
    user: toPublicUser(newUser, store),
  });
});

// Login
apiRouter.post('/auth/login', createRateLimiter('login', 20, 15 * 60_000), (req, res) => {
  const { identifier, password, rememberMe, verificationToken } = (req.body ?? {}) as {
    identifier?: unknown;
    password?: unknown;
    rememberMe?: unknown;
    verificationToken?: unknown;
  };

  if (!consumeVerificationToken(verificationToken)) {
    res.status(400).json({ error: 'Human verification expired or invalid. Please verify again.' });
    return;
  }

  if (typeof identifier !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Please enter your username or email and password.' });
    return;
  }

  const normalized = identifier.trim().toLowerCase();
  if (normalized.length === 0 || password.length === 0) {
    res.status(400).json({ error: 'Please enter your username or email and password.' });
    return;
  }

  const store = loadStore();
  pruneExpiredRecords(store);

  const user = store.users.find(
    (u) => u.username === normalized || (u.email !== null && u.email.toLowerCase() === normalized)
  );

  if (!user || user.deletedAt || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
    res.status(401).json({ error: user?.deletedAt ? 'This account has been deactivated.' : 'Invalid username/email or password.' });
    return;
  }

  const keepSignedIn = rememberMe === true;
  const maxAgeMs = keepSignedIn ? SESSION_DURATION_REMEMBER_MS : SESSION_DURATION_DEFAULT_MS;
  const sessionToken = generateOpaqueToken(32);
  const nowIso = new Date().toISOString();

  user.lastLoginAt = nowIso;
  store.sessions.push({
    id: crypto.randomUUID(),
    tokenHash: sha256Hex(sessionToken),
    userId: user.id,
    rememberMe: keepSignedIn,
    createdAt: nowIso,
    expiresAt: new Date(Date.now() + maxAgeMs).toISOString(),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
  });

  saveStore(store);
  emitSessionCookie(res, sessionToken, maxAgeMs);

  res.json({
    token: sessionToken,
    user: toPublicUser(user, store),
  });
});

// Current session user
apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  res.json({
    user: toPublicUser(req.authUser!, store),
  });
});

// Logout
apiRouter.post('/auth/logout', (req, res) => {
  const { token, viaCookie } = extractRequestToken(req);
  if (token && (!viaCookie || isSameOriginMutationAllowed(req))) {
    const store = loadStore();
    const tokenHash = sha256Hex(token);
    const prev = store.sessions.length;
    store.sessions = store.sessions.filter((s) => s.tokenHash !== tokenHash);
    if (store.sessions.length !== prev) {
      saveStore(store);
    }
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Set recovery email (locked permanently once saved)
apiRouter.patch('/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const { email } = (req.body ?? {}) as { email?: unknown };
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (user.email) {
    res.status(409).json({ error: 'Your recovery email is already set and locked permanently.' });
    return;
  }

  if (typeof email !== 'string' || email.trim().length === 0) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalizedEmail) || normalizedEmail.length > 160) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const conflict = store.users.some(
    (u) => u.id !== user.id && u.email !== null && u.email.toLowerCase() === normalizedEmail
  );
  if (conflict) {
    res.status(409).json({ error: 'That email address is already linked to another account.' });
    return;
  }

  user.email = normalizedEmail;
  user.updatedAt = new Date().toISOString();
  pushNotification(
    store,
    user.id,
    'Recovery email saved',
    `Linked ${normalizedEmail} to your account.`,
    'account'
  );
  saveStore(store);

  res.json({ user: toPublicUser(user, store) });
});

// Toggle email-based two-factor authentication
apiRouter.post('/auth/two-factor', requireAuth, (req: AuthenticatedRequest, res) => {
  const { enabled } = (req.body ?? {}) as { enabled?: unknown };
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ error: 'Invalid two-factor setting.' });
    return;
  }

  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (enabled && !user.email) {
    res.status(400).json({ error: 'Add a recovery email before enabling two-factor authentication.' });
    return;
  }

  user.twoFactorEnabled = enabled;
  user.updatedAt = new Date().toISOString();
  pushNotification(
    store,
    user.id,
    enabled ? 'Two-factor authentication enabled' : 'Two-factor authentication disabled',
    enabled
      ? `Email verification codes are now enabled for ${user.email}.`
      : 'Email verification codes have been turned off for your account.',
    'account'
  );
  saveStore(store);

  res.json({ user: toPublicUser(user, store) });
});

// Link or unlink Telegram handle
apiRouter.post('/auth/telegram', requireAuth, (req: AuthenticatedRequest, res) => {
  const { handle } = (req.body ?? {}) as { handle?: unknown };
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (handle === null || (typeof handle === 'string' && handle.trim() === '')) {
    user.telegramHandle = null;
    user.updatedAt = new Date().toISOString();
    pushNotification(store, user.id, 'Telegram unlinked', 'Your Telegram handle was removed.', 'account');
    saveStore(store);
    res.json({ user: toPublicUser(user, store) });
    return;
  }

  if (typeof handle !== 'string') {
    res.status(400).json({ error: 'Enter a valid Telegram username.' });
    return;
  }

  const cleaned = handle.trim().replace(/^@+/, '');
  if (!/^[a-zA-Z0-9_]{5,32}$/.test(cleaned)) {
    res.status(400).json({
      error: 'Telegram username must be 5–32 characters using letters, numbers, or underscores.',
    });
    return;
  }

  user.telegramHandle = `@${cleaned}`;
  user.updatedAt = new Date().toISOString();
  pushNotification(
    store,
    user.id,
    'Telegram linked',
    `Linked @${cleaned} to your account.`,
    'account'
  );
  saveStore(store);

  res.json({ user: toPublicUser(user, store) });
});

// Submit account deletion request
apiRouter.post('/auth/delete-request', requireAuth, (req: AuthenticatedRequest, res) => {
  const { reason } = (req.body ?? {}) as { reason?: unknown };
  const safeReason = sanitizeText(reason, 300);
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (user.deletionRequestedAt) {
    res.status(409).json({ error: 'An account deletion request is already pending review.' });
    return;
  }

  user.deletionRequestedAt = new Date().toISOString();
  user.deletionReason = safeReason || null;
  user.updatedAt = user.deletionRequestedAt;
  pushNotification(
    store,
    user.id,
    'Account deletion requested',
    'Your account deletion request is pending admin review.',
    'account'
  );
  saveStore(store);

  res.status(201).json({ user: toPublicUser(user, store) });
});

// Cancel pending account deletion request
apiRouter.delete('/auth/delete-request', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  user.deletionRequestedAt = null;
  user.deletionReason = null;
  user.updatedAt = new Date().toISOString();
  pushNotification(
    store,
    user.id,
    'Account deletion cancelled',
    'Your pending deletion request has been withdrawn.',
    'account'
  );
  saveStore(store);

  res.json({ user: toPublicUser(user, store) });
});

// Change password
apiRouter.post('/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword, confirmPassword } = (req.body ?? {}) as {
    currentPassword?: unknown;
    newPassword?: unknown;
    confirmPassword?: unknown;
  };

  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    typeof confirmPassword !== 'string'
  ) {
    res.status(400).json({ error: 'All password fields are required.' });
    return;
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
    return;
  }

  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'New passwords do not match.' });
    return;
  }

  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (!verifyPassword(currentPassword, user.passwordHash, user.passwordSalt)) {
    res.status(401).json({ error: 'Your current password is incorrect.' });
    return;
  }

  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  user.updatedAt = new Date().toISOString();

  store.sessions = store.sessions.filter(
    (s) => s.userId !== user.id || s.tokenHash === req.authTokenHash
  );
  pushNotification(store, user.id, 'Password changed', 'Other active sessions were signed out.', 'account');
  saveStore(store);

  res.json({ ok: true, message: 'Password updated successfully.' });
});

// Forgot password
apiRouter.post('/auth/forgot-password', createRateLimiter('forgot', 10, 15 * 60_000), (req, res) => {
  const { email, verificationToken } = (req.body ?? {}) as {
    email?: unknown;
    verificationToken?: unknown;
  };

  if (!consumeVerificationToken(verificationToken)) {
    res.status(400).json({ error: 'Human verification expired or invalid. Please verify again.' });
    return;
  }

  if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const store = loadStore();
  pruneExpiredRecords(store);

  const user = store.users.find((u) => u.email !== null && u.email.toLowerCase() === normalizedEmail);
  if (user) {
    store.resetTokens = store.resetTokens.filter((t) => t.userId !== user.id);
    const rawResetToken = generateOpaqueToken(32);
    store.resetTokens.push({
      tokenHash: sha256Hex(rawResetToken),
      userId: user.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      used: false,
    });
    saveStore(store);
  }

  res.json({
    ok: true,
    message:
      'If an account is linked to that email address, a password reset link has been queued. Add or verify a recovery email inside Account Settings if you signed up without one.',
  });
});

// Reset password
apiRouter.post('/auth/reset-password', createRateLimiter('reset', 10, 15 * 60_000), (req, res) => {
  const { token, newPassword, confirmPassword } = (req.body ?? {}) as {
    token?: unknown;
    newPassword?: unknown;
    confirmPassword?: unknown;
  };

  if (typeof token !== 'string' || typeof newPassword !== 'string' || typeof confirmPassword !== 'string') {
    res.status(400).json({ error: 'Invalid reset request.' });
    return;
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'Passwords do not match.' });
    return;
  }

  const store = loadStore();
  pruneExpiredRecords(store);
  const tokenHash = sha256Hex(token);
  const record = store.resetTokens.find((t) => t.tokenHash === tokenHash && !t.used);

  if (!record) {
    res.status(400).json({ error: 'Reset link is invalid or has expired.' });
    return;
  }

  const user = store.users.find((u) => u.id === record.userId);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  user.updatedAt = new Date().toISOString();
  record.used = true;
  store.sessions = store.sessions.filter((s) => s.userId !== user.id);
  saveStore(store);

  res.json({ ok: true, message: 'Your password has been reset. You can now sign in.' });
});

// Consolidated dashboard summary
apiRouter.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const userId = req.authUser!.id;
  const recentTransactions = store.transactions
    .filter((t) => t.userId === userId)
    .slice(0, 6);
  const recentOrders = store.orders
    .filter((o) => o.userId === userId)
    .slice(0, 5);
  const favoriteIds = store.favorites
    .filter((f) => f.userId === userId)
    .map((f) => f.catalogItemId);

  res.json({
    user: toPublicUser(req.authUser!, store),
    recentTransactions,
    recentOrders,
    favoriteIds,
    featuredItems: CATALOG_ITEMS.slice(0, 4),
  });
});

// Notifications
apiRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const items = store.notifications.filter((n) => n.userId === req.authUser!.id);
  res.json({ notifications: items, user: toPublicUser(req.authUser!, store) });
});

apiRouter.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  for (const n of store.notifications) {
    if (n.userId === req.authUser!.id) {
      n.read = true;
    }
  }
  saveStore(store);
  res.json({ ok: true, user: toPublicUser(req.authUser!, store) });
});

// Catalog & Favorites
apiRouter.get('/catalog', requireAuth, (req: AuthenticatedRequest, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const store = loadStore();

  let items = CATALOG_ITEMS;
  if (ALLOWED_CATEGORIES.has(category as CatalogCategory)) {
    items = items.filter((i) => i.category === category);
  }
  if (query.length > 0) {
    items = items.filter(
      (i) =>
        i.name.toLowerCase().includes(query) ||
        i.setName.toLowerCase().includes(query) ||
        i.code.toLowerCase().includes(query) ||
        i.rarity.toLowerCase().includes(query)
    );
  }

  const favoriteIds = store.favorites
    .filter((f) => f.userId === req.authUser!.id)
    .map((f) => f.catalogItemId);

  res.json({ items, favoriteIds });
});

apiRouter.get('/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const favIds = new Set(
    store.favorites.filter((f) => f.userId === req.authUser!.id).map((f) => f.catalogItemId)
  );
  const items = CATALOG_ITEMS.filter((item) => favIds.has(item.id));
  res.json({ items, favoriteIds: Array.from(favIds) });
});

apiRouter.post('/favorites/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
  const { catalogItemId } = (req.body ?? {}) as { catalogItemId?: unknown };
  if (typeof catalogItemId !== 'string' || !CATALOG_ITEMS.some((i) => i.id === catalogItemId)) {
    res.status(400).json({ error: 'Invalid catalog item.' });
    return;
  }

  const store = loadStore();
  const idx = store.favorites.findIndex(
    (f) => f.userId === req.authUser!.id && f.catalogItemId === catalogItemId
  );

  let favorited = false;
  if (idx >= 0) {
    store.favorites.splice(idx, 1);
  } else {
    store.favorites.unshift({
      id: crypto.randomUUID(),
      userId: req.authUser!.id,
      catalogItemId,
      createdAt: new Date().toISOString(),
    });
    favorited = true;
  }

  saveStore(store);
  res.json({
    favorited,
    favoriteIds: store.favorites.filter((f) => f.userId === req.authUser!.id).map((f) => f.catalogItemId),
    user: toPublicUser(req.authUser!, store),
  });
});

// Finance: Store credit top-up (sandbox ledger), history & promo code redeem
apiRouter.get('/finance/transactions', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const transactions = store.transactions.filter((t) => t.userId === req.authUser!.id);
  res.json({ transactions, user: toPublicUser(req.authUser!, store) });
});

apiRouter.post('/finance/add-funds', requireAuth, (req: AuthenticatedRequest, res) => {
  const amountRaw = Number((req.body as { amount?: unknown })?.amount);
  const method = sanitizeText((req.body as { method?: unknown })?.method, 40) || 'Sandbox Credit';

  const store = loadStore();
  const settings = getSiteSettings(store);
  const isBtc = method.toLowerCase().includes('btc') || method.toLowerCase().includes('bitcoin');
  const isCrypto =
    isBtc ||
    method.toLowerCase().includes('ltc') ||
    method.toLowerCase().includes('eth') ||
    method.toLowerCase().includes('usdt') ||
    method.toLowerCase().includes('crypto');
  if (isCrypto) {
    res.status(403).json({
      error: settings.payments.crypto.enabled
        ? 'Crypto deposits must be verified automatically through NOWPayments.'
        : 'Crypto deposits are currently disabled.',
    });
    return;
  }

  const effectiveMin = isBtc
    ? Math.max(settings.feesAndLimits.minDepositUsd, settings.feesAndLimits.btcMinDepositUsd)
    : settings.feesAndLimits.minDepositUsd;
  const maxDeposit = settings.feesAndLimits.maxDepositUsd;

  if (!Number.isFinite(amountRaw) || amountRaw < effectiveMin || amountRaw > maxDeposit) {
    res.status(400).json({
      error: `Enter an amount between $${effectiveMin.toFixed(2)} and $${maxDeposit.toFixed(2)}.`,
    });
    return;
  }

  const amount = Number(amountRaw.toFixed(2));
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  user.balance = Number(((user.balance ?? 0) + amount).toFixed(2));
  user.updatedAt = new Date().toISOString();

  const depositId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  store.transactions.unshift({
    id: depositId,
    userId: user.id,
    type: 'deposit',
    amount,
    description: `Store credit added (${method})`,
    status: 'Completed',
    method,
    createdAt: nowIso,
  });

  pushNotification(
    store,
    user.id,
    'Funds added to balance',
    `$${amount.toFixed(2)} collector credit is now available.`,
    'account'
  );

  // Automatically credit 5% referral bonus when a referred user makes a confirmed deposit of $100+
  creditReferralBonus(store, user, depositId, amount);

  saveStore(store);
  res.status(201).json({ user: toPublicUser(user, store) });
});

// Automated Crypto Payments via NOWPayments (env-configured)
type StoreSnapshot = ReturnType<typeof loadStore>;

const SUPPORTED_CRYPTO_COINS = new Set<SupportedCryptoCoin>(['BTC', 'LTC', 'ETH', 'USDT']);
const NOWPAYMENTS_POLL_COOLDOWN_MS = 4000;

function toPublicCryptoInvoice(inv: CryptoInvoiceRecord) {
  return {
    id: inv.id,
    orderId: inv.orderId,
    paymentId: inv.paymentId,
    coin: inv.coin,
    payCurrency: inv.payCurrency,
    network: inv.network,
    creditUsd: inv.creditUsd,
    feePercent: inv.feePercent,
    grossUsd: inv.grossUsd,
    payAmount: inv.payAmount,
    payAddress: inv.payAddress,
    status: inv.status,
    actuallyPaid: inv.actuallyPaid,
    creditedAt: inv.creditedAt ?? null,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
    expiresAt: inv.expiresAt ?? null,
  };
}

function applyCryptoInvoiceStatus(
  store: StoreSnapshot,
  invoice: CryptoInvoiceRecord,
  nextStatusRaw: string,
  actuallyPaid?: number
): boolean {
  const nextStatus = sanitizeText(nextStatusRaw, 40).toLowerCase() || invoice.status;
  const nowIso = new Date().toISOString();
  let changed = false;

  if (invoice.status !== nextStatus) {
    invoice.status = nextStatus;
    changed = true;
  }
  if (
    typeof actuallyPaid === 'number' &&
    Number.isFinite(actuallyPaid) &&
    invoice.actuallyPaid !== actuallyPaid
  ) {
    invoice.actuallyPaid = actuallyPaid;
    changed = true;
  }
  invoice.updatedAt = nowIso;

  const tx = invoice.transactionId
    ? store.transactions.find((t) => t.id === invoice.transactionId)
    : store.transactions.find(
        (t) => t.userId === invoice.userId && t.referenceId === invoice.orderId
      );

  if (isConfirmedNowPaymentStatus(nextStatus) && !invoice.creditedAt) {
    const user = store.users.find((u) => u.id === invoice.userId);
    if (user) {
      const creditAmount = Number(invoice.creditUsd.toFixed(2));
      user.balance = Number(((user.balance ?? 0) + creditAmount).toFixed(2));
      user.updatedAt = nowIso;
      invoice.creditedAt = nowIso;
      changed = true;

      let txId = tx?.id ?? '';
      if (tx) {
        tx.status = 'Completed';
        tx.description = `Crypto deposit confirmed (${invoice.coin} via NOWPayments)`;
      } else {
        txId = crypto.randomUUID();
        invoice.transactionId = txId;
        store.transactions.unshift({
          id: txId,
          userId: user.id,
          type: 'deposit',
          amount: creditAmount,
          description: `Crypto deposit confirmed (${invoice.coin} via NOWPayments)`,
          status: 'Completed',
          method: `${NOWPAYMENTS_CURRENCY_MAP[invoice.coin].name} (${invoice.coin})`,
          referenceId: invoice.orderId,
          createdAt: nowIso,
        });
      }

      pushNotification(
        store,
        user.id,
        'Crypto deposit confirmed',
        `$${creditAmount.toFixed(2)} from your ${invoice.coin} deposit has been added to your balance.`,
        'account'
      );

      creditReferralBonus(store, user, txId, creditAmount);
    }
  } else if (isTerminalFailedNowPaymentStatus(nextStatus) && !invoice.creditedAt) {
    if (tx && tx.status === 'Pending') {
      tx.status = 'Rejected';
      tx.description = `Crypto deposit ${nextStatus} (${invoice.coin} via NOWPayments)`;
      changed = true;
    }
  }

  return changed;
}

apiRouter.get('/payments/nowpayments/config', requireAuth, (_req, res) => {
  const cfg = getNowPaymentsConfig();
  res.json({
    configured: cfg.configured,
    ipnConfigured: cfg.ipnConfigured,
    sandbox: cfg.sandbox,
  });
});

apiRouter.post('/payments/nowpayments/create', requireAuth, async (req: AuthenticatedRequest, res) => {
  const cfg = getNowPaymentsConfig();
  if (!cfg.configured) {
    res.status(503).json({
      error: 'Automated crypto payments are not configured. Set NOWPAYMENTS_API_KEY in the server environment.',
    });
    return;
  }

  const body = (req.body ?? {}) as { coin?: unknown; amount?: unknown };
  const coinRaw = sanitizeText(body.coin, 10).toUpperCase() as SupportedCryptoCoin;
  if (!SUPPORTED_CRYPTO_COINS.has(coinRaw)) {
    res.status(400).json({ error: 'Select a supported coin (BTC, LTC, ETH, or USDT).' });
    return;
  }

  const spec = NOWPAYMENTS_CURRENCY_MAP[coinRaw];
  const amountRaw = Number(body.amount);

  const initialStore = loadStore();
  const settings = getSiteSettings(initialStore);
  if (!settings.payments.crypto.enabled) {
    res.status(403).json({ error: 'Crypto deposits are currently disabled.' });
    return;
  }

  const minDeposit =
    coinRaw === 'BTC'
      ? Math.max(settings.feesAndLimits.minDepositUsd, settings.feesAndLimits.btcMinDepositUsd)
      : settings.feesAndLimits.minDepositUsd;
  const maxDeposit = settings.feesAndLimits.maxDepositUsd;

  if (!Number.isFinite(amountRaw) || amountRaw < minDeposit || amountRaw > maxDeposit) {
    res.status(400).json({
      error: `Enter an amount between $${minDeposit.toFixed(2)} and $${maxDeposit.toFixed(2)}.`,
    });
    return;
  }

  const creditUsd = Number(amountRaw.toFixed(2));
  const feePercent = Math.max(0, Number(settings.feesAndLimits.cryptoFeePercent) || 0);
  const grossUsd = Number((creditUsd * (1 + feePercent / 100)).toFixed(2));
  const orderId = `PCC-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

  let npPayment;
  try {
    npPayment = await createNowPayment({
      priceAmountUsd: grossUsd,
      payCurrency: spec.payCurrency,
      orderId,
      orderDescription: `PokemonCC.xyz deposit (${orderId})`,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to create NOWPayments invoice.',
    });
    return;
  }

  // Re-read store after upstream await so concurrent updates are never overwritten
  const store = loadStore();
  const nowIso = new Date().toISOString();
  const txId = crypto.randomUUID();
  const defaultExpiryIso = new Date(Date.now() + 20 * 60 * 1000).toISOString();
  const expiresAt =
    typeof npPayment.expiration_estimate_date === 'string' &&
    !Number.isNaN(Date.parse(npPayment.expiration_estimate_date))
      ? npPayment.expiration_estimate_date
      : defaultExpiryIso;

  const invoice: CryptoInvoiceRecord = {
    id: crypto.randomUUID(),
    userId: req.authUser!.id,
    orderId,
    paymentId: String(npPayment.payment_id),
    coin: coinRaw,
    payCurrency: spec.payCurrency,
    network: npPayment.network || spec.network,
    creditUsd,
    feePercent,
    grossUsd,
    payAmount: npPayment.pay_amount,
    payAddress: npPayment.pay_address,
    status: sanitizeText(npPayment.payment_status, 40).toLowerCase() || 'waiting',
    actuallyPaid:
      typeof npPayment.actually_paid === 'number' ? npPayment.actually_paid : undefined,
    transactionId: txId,
    creditedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt,
  };

  store.cryptoInvoices.unshift(invoice);
  store.transactions.unshift({
    id: txId,
    userId: req.authUser!.id,
    type: 'deposit',
    amount: creditUsd,
    description: `Crypto deposit awaiting payment (${coinRaw} via NOWPayments)`,
    status: 'Pending',
    method: `${spec.name} (${coinRaw})`,
    referenceId: orderId,
    createdAt: nowIso,
  });

  saveStore(store);
  res.status(201).json({ invoice: toPublicCryptoInvoice(invoice) });
});

apiRouter.get('/payments/nowpayments/status/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const invoiceId = sanitizeText(req.params.id, 80);
  if (!invoiceId) {
    res.status(400).json({ error: 'Invalid invoice ID.' });
    return;
  }

  const initialStore = loadStore();
  const existing = initialStore.cryptoInvoices.find(
    (inv) => inv.id === invoiceId && inv.userId === req.authUser!.id
  );
  if (!existing) {
    res.status(404).json({ error: 'Crypto invoice not found.' });
    return;
  }

  const cfg = getNowPaymentsConfig();
  const isTerminal =
    Boolean(existing.creditedAt) || isTerminalFailedNowPaymentStatus(existing.status);
  const lastUpdatedMs = Date.parse(existing.updatedAt);
  const shouldPoll =
    cfg.configured &&
    !isTerminal &&
    (Number.isNaN(lastUpdatedMs) || Date.now() - lastUpdatedMs >= NOWPAYMENTS_POLL_COOLDOWN_MS);

  if (shouldPoll) {
    try {
      const upstream = await getNowPaymentStatus(existing.paymentId);
      const freshStore = loadStore();
      const target = freshStore.cryptoInvoices.find(
        (inv) => inv.id === invoiceId && inv.userId === req.authUser!.id
      );
      if (target) {
        applyCryptoInvoiceStatus(
          freshStore,
          target,
          upstream.payment_status,
          upstream.actually_paid
        );
        saveStore(freshStore);
        const freshUser = freshStore.users.find((u) => u.id === req.authUser!.id);
        res.json({
          invoice: toPublicCryptoInvoice(target),
          user: freshUser ? toPublicUser(freshUser, freshStore) : toPublicUser(req.authUser!, freshStore),
        });
        return;
      }
    } catch {
      // Return current stored snapshot on transient upstream failures
    }
  }

  const currentUser = initialStore.users.find((u) => u.id === req.authUser!.id);
  res.json({
    invoice: toPublicCryptoInvoice(existing),
    user: currentUser
      ? toPublicUser(currentUser, initialStore)
      : toPublicUser(req.authUser!, initialStore),
  });
});

// Intentionally unauthenticated webhook endpoint; strictly verified via HMAC-SHA512 signature
apiRouter.post('/payments/nowpayments/ipn', (req, res) => {
  const cfg = getNowPaymentsConfig();
  if (!cfg.ipnConfigured) {
    res.status(503).json({ error: 'NOWPayments IPN secret is not configured.' });
    return;
  }

  const signature = req.header('x-nowpayments-sig');
  if (!verifyNowPaymentsSignature(req.body, signature, cfg.ipnSecret)) {
    res.status(401).json({ error: 'Invalid IPN signature.' });
    return;
  }

  const payload = (req.body ?? {}) as {
    payment_id?: string | number;
    order_id?: string;
    payment_status?: string;
    actually_paid?: number;
  };
  const paymentId =
    payload.payment_id !== undefined ? sanitizeText(String(payload.payment_id), 80) : '';
  const orderId = payload.order_id ? sanitizeText(payload.order_id, 80) : '';
  const paymentStatus = payload.payment_status ? sanitizeText(payload.payment_status, 40) : '';

  if ((!paymentId && !orderId) || !paymentStatus) {
    res.status(400).json({ error: 'Incomplete IPN payload.' });
    return;
  }

  const store = loadStore();
  const invoice = store.cryptoInvoices.find(
    (inv) =>
      (paymentId && inv.paymentId === paymentId) || (orderId && inv.orderId === orderId)
  );
  if (!invoice) {
    // Acknowledge unknown invoices cleanly after verifying signature so retries stop
    res.status(200).json({ ok: true, ignored: true });
    return;
  }

  const actuallyPaid =
    typeof payload.actually_paid === 'number' && Number.isFinite(payload.actually_paid)
      ? payload.actually_paid
      : undefined;
  const changed = applyCryptoInvoiceStatus(store, invoice, paymentStatus, actuallyPaid);
  if (changed) {
    saveStore(store);
  }

  res.status(200).json({ ok: true });
});

// Referrals: summary stats, referred users, and payout history
apiRouter.get('/referrals', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const referralCode = ensureReferralCode(user);
  const referredMembers = store.users
    .filter((u) => u.referredBy === user.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const myRewards = store.referralRewards
    .filter((r) => r.referrerId === user.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const rewardsByUser = new Map<string, { deposits: number; reward: number }>();
  for (const reward of myRewards) {
    const existing = rewardsByUser.get(reward.referredUserId) ?? { deposits: 0, reward: 0 };
    existing.deposits += reward.depositAmount;
    existing.reward += reward.rewardAmount;
    rewardsByUser.set(reward.referredUserId, existing);
  }

  const referredUsers = referredMembers.map((member) => {
    const stats = rewardsByUser.get(member.id);
    const qualifyingDeposits = Number((stats?.deposits ?? 0).toFixed(2));
    const rewardEarned = Number((stats?.reward ?? 0).toFixed(2));
    return {
      id: member.id,
      username: member.username,
      joinedAt: member.createdAt,
      qualifyingDeposits,
      rewardEarned,
      status: rewardEarned > 0 ? ('Paid' as const) : ('Pending' as const),
    };
  });

  const paidReferrals = referredUsers.filter((u) => u.status === 'Paid').length;
  const totalReferrals = referredUsers.length;
  const pendingReferrals = totalReferrals - paidReferrals;
  const totalDeposits = Number(
    myRewards.reduce((sum, r) => sum + r.depositAmount, 0).toFixed(2)
  );
  const totalRewards = Number(
    myRewards.reduce((sum, r) => sum + r.rewardAmount, 0).toFixed(2)
  );

  const settings = getSiteSettings(store);
  saveStore(store);
  res.json({
    referralCode,
    commissionRate: Number((settings.feesAndLimits.referralCommissionPercent / 100).toFixed(4)),
    minQualifyingDeposit: settings.feesAndLimits.referralMinDepositUsd,
    totalReferrals,
    paidReferrals,
    pendingReferrals,
    totalDeposits,
    totalRewards,
    referredUsers,
    recentRewards: myRewards.slice(0, 25),
    user: toPublicUser(user, store),
  });
});

// Pending deposit submission (manual verification — balance credited once admin approves)
apiRouter.post('/finance/request-deposit', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as {
    amount?: unknown;
    method?: unknown;
    senderTag?: unknown;
    referenceId?: unknown;
  };
  const amountRaw = Number(body.amount);
  const method = sanitizeText(body.method, 40) || 'Cash App';
  const senderTag = sanitizeText(body.senderTag, 64);
  const referenceId = sanitizeText(body.referenceId, 48);

  const store = loadStore();
  const settings = getSiteSettings(store);
  const minDeposit = settings.feesAndLimits.minDepositUsd;
  const maxDeposit = settings.feesAndLimits.maxDepositUsd;

  if (!Number.isFinite(amountRaw) || amountRaw < minDeposit || amountRaw > maxDeposit) {
    res.status(400).json({
      error: `Enter an amount between $${minDeposit.toFixed(2)} and $${maxDeposit.toFixed(2)}.`,
    });
    return;
  }

  const lowerMethod = method.toLowerCase();
  if (lowerMethod.includes('cash app')) {
    if (!settings.payments.cashapp.enabled) {
      res.status(403).json({ error: 'Cash App deposits are currently disabled.' });
      return;
    }
    if (!senderTag || senderTag.length < 2) {
      res.status(400).json({ error: 'Enter the Cashtag you sent payment from.' });
      return;
    }
  }
  if (lowerMethod.includes('chime')) {
    if (!settings.payments.chime.enabled) {
      res.status(403).json({ error: 'Chime deposits are currently disabled.' });
      return;
    }
    if (!senderTag || senderTag.length < 2) {
      res.status(400).json({ error: 'Enter the Chime Sign you sent payment from.' });
      return;
    }
  }
  if (lowerMethod.includes('paypal')) {
    if (!settings.payments.paypal.enabled) {
      res.status(403).json({ error: 'PayPal deposits are currently disabled.' });
      return;
    }
    if (!senderTag || senderTag.length < 3) {
      res.status(400).json({ error: 'Enter the PayPal email or username you sent payment from.' });
      return;
    }
  }

  const amount = Number(amountRaw.toFixed(2));
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const transaction = {
    id: crypto.randomUUID(),
    userId: user.id,
    type: 'deposit' as const,
    amount,
    description: `${method} deposit (awaiting admin approval)${senderTag ? ` · from ${senderTag}` : ''}`,
    status: 'Pending' as const,
    method,
    senderTag: senderTag || undefined,
    referenceId: referenceId || undefined,
    createdAt: new Date().toISOString(),
  };

  store.transactions.unshift(transaction);

  pushNotification(
    store,
    user.id,
    `${method} deposit submitted`,
    `$${amount.toFixed(2)} deposit (${referenceId || 'manual review'}) is pending admin approval.`,
    'account'
  );

  saveStore(store);
  res.status(201).json({ transaction, user: toPublicUser(user, store) });
});

const REDEEM_COOLDOWN_MS = 5 * 60_000;

function getRedeemCooldownEndsAt(user: UserRecord): string | null {
  if (!user.lastRedeemAt) {
    return null;
  }
  const endsAtMs = Date.parse(user.lastRedeemAt) + REDEEM_COOLDOWN_MS;
  if (!Number.isFinite(endsAtMs) || endsAtMs <= Date.now()) {
    return null;
  }
  return new Date(endsAtMs).toISOString();
}

apiRouter.get('/codes/history', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const redemptions = store.transactions
    .filter((t) => t.userId === user.id && t.type === 'redeem')
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  res.json({
    redemptions,
    cooldownEndsAt: getRedeemCooldownEndsAt(user),
    user: toPublicUser(user, store),
  });
});

apiRouter.post('/codes/redeem', requireAuth, createRateLimiter('redeem', 20, 10 * 60_000), (req: AuthenticatedRequest, res) => {
  const rawCode = (req.body as { code?: unknown })?.code;
  if (typeof rawCode !== 'string' || rawCode.trim().length === 0) {
    res.status(400).json({ error: 'Please enter a code to redeem.' });
    return;
  }

  const normalized = rawCode.trim().toUpperCase().slice(0, 64);
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const cooldownEndsAt = getRedeemCooldownEndsAt(user);
  if (cooldownEndsAt) {
    const remainingSecs = Math.max(1, Math.ceil((Date.parse(cooldownEndsAt) - Date.now()) / 1000));
    const mins = Math.floor(remainingSecs / 60);
    const secs = remainingSecs % 60;
    res.status(429).json({
      error: `Please wait ${mins > 0 ? `${mins}m ` : ''}${secs}s before redeeming another code.`,
      cooldownEndsAt,
    });
    return;
  }

  const adminCode = store.redeemCodes.find((entry) => entry.code.toUpperCase() === normalized);
  const legacyPromo = !adminCode ? PROMO_CODES[normalized] : undefined;

  if (!adminCode && !legacyPromo) {
    res.status(404).json({ error: 'That code is invalid or expired.' });
    return;
  }

  const redeemed = Array.isArray(user.redeemedCodes) ? user.redeemedCodes : [];

  let rewardAmount = 0;
  let rewardLabel = '';

  if (adminCode) {
    if (adminCode.disabled) {
      res.status(410).json({ error: 'This code is no longer active.' });
      return;
    }
    if (adminCode.expiresAt && Date.parse(adminCode.expiresAt) <= Date.now()) {
      res.status(410).json({ error: 'This code has expired.' });
      return;
    }
    if (adminCode.usedCount >= adminCode.maxUses) {
      res.status(409).json({ error: 'This code has already been claimed.' });
      return;
    }
    if (adminCode.redeemedBy.includes(user.id) || redeemed.includes(normalized)) {
      res.status(409).json({ error: 'You have already redeemed this code.' });
      return;
    }

    adminCode.usedCount += 1;
    adminCode.redeemedBy.push(user.id);
    rewardAmount = Number(adminCode.amount.toFixed(2));
    rewardLabel = adminCode.label || 'Promo Code';
  } else if (legacyPromo) {
    if (redeemed.includes(normalized)) {
      res.status(409).json({ error: 'You have already redeemed this code.' });
      return;
    }
    rewardAmount = Number(legacyPromo.amount.toFixed(2));
    rewardLabel = legacyPromo.label;
  }

  const nowIso = new Date().toISOString();
  user.redeemedCodes = [...redeemed, normalized];
  user.lastRedeemAt = nowIso;
  user.balance = Number(((user.balance ?? 0) + rewardAmount).toFixed(2));
  user.updatedAt = nowIso;

  const transaction = {
    id: crypto.randomUUID(),
    userId: user.id,
    type: 'redeem' as const,
    amount: rewardAmount,
    description: `Redeemed ${normalized} — ${rewardLabel}`,
    status: 'Completed' as const,
    method: 'Redeem Code',
    referenceId: normalized,
    createdAt: nowIso,
  };

  store.transactions.unshift(transaction);

  pushNotification(
    store,
    user.id,
    `Code ${normalized} redeemed`,
    `Added $${rewardAmount.toFixed(2)} to your balance.`,
    'promo'
  );

  saveStore(store);
  res.json({
    ok: true,
    message: `Redeemed ${normalized} for $${rewardAmount.toFixed(2)} credit.`,
    transaction,
    cooldownEndsAt: new Date(Date.now() + REDEEM_COOLDOWN_MS).toISOString(),
    user: toPublicUser(user, store),
  });
});

// Orders API
apiRouter.get('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const store = loadStore();
  let orders = store.orders.filter((o) => o.userId === req.authUser!.id);
  if (ALLOWED_CATEGORIES.has(category as CatalogCategory)) {
    orders = orders.filter((o) => o.category === category);
  }
  res.json({ orders, user: toPublicUser(req.authUser!, store) });
});

apiRouter.post('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const { catalogItemId, quantity } = (req.body ?? {}) as { catalogItemId?: unknown; quantity?: unknown };
  const item = typeof catalogItemId === 'string' ? CATALOG_ITEMS.find((c) => c.id === catalogItemId) : undefined;
  if (!item) {
    res.status(404).json({ error: 'Selected item not found.' });
    return;
  }

  const qty = Number(quantity ?? 1);
  if (!Number.isInteger(qty) || qty < 1 || qty > 25) {
    res.status(400).json({ error: 'Quantity must be between 1 and 25.' });
    return;
  }

  const totalPrice = Number((item.price * qty).toFixed(2));
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const currentBalance = user.balance ?? 0;
  if (currentBalance < totalPrice) {
    res.status(400).json({
      error: `Insufficient balance ($${currentBalance.toFixed(2)}). Add funds or redeem a code first.`,
    });
    return;
  }

  user.balance = Number((currentBalance - totalPrice).toFixed(2));
  user.updatedAt = new Date().toISOString();

  const nowIso = new Date().toISOString();
  const order: OrderRecord = {
    id: crypto.randomUUID(),
    userId: user.id,
    catalogItemId: item.id,
    category: item.category,
    itemName: item.name,
    setName: item.setName,
    quantity: qty,
    unitPrice: item.price,
    totalPrice,
    status: 'Confirmed',
    createdAt: nowIso,
  };

  store.orders.unshift(order);
  store.transactions.unshift({
    id: crypto.randomUUID(),
    userId: user.id,
    type: 'order',
    amount: -totalPrice,
    description: `Order: ${qty}× ${item.name}`,
    status: 'Completed',
    createdAt: nowIso,
  });

  pushNotification(
    store,
    user.id,
    'Order confirmed',
    `${qty}× ${item.name} ($${totalPrice.toFixed(2)}) has been added to your orders.`,
    'order'
  );

  saveStore(store);
  res.status(201).json({ order, user: toPublicUser(user, store) });
});

// Active Sessions (Devices)
apiRouter.get('/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const sessions = store.sessions
    .filter((s) => s.userId === req.authUser!.id)
    .map((s) => ({
      id: s.id,
      userAgent: s.userAgent || 'Unknown browser',
      rememberMe: s.rememberMe,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      current: s.tokenHash === req.authTokenHash,
    }));
  res.json({ sessions });
});

apiRouter.delete('/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const prev = store.sessions.length;
  store.sessions = store.sessions.filter((s) => s.userId !== req.authUser!.id);
  if (store.sessions.length !== prev) {
    saveStore(store);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

apiRouter.delete('/sessions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = String(req.params.id || '');
  const store = loadStore();
  const target = store.sessions.find((s) => s.id === sessionId && s.userId === req.authUser!.id);
  if (!target) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  if (target.tokenHash === req.authTokenHash) {
    res.status(400).json({ error: 'Use Sign Out to end your current session.' });
    return;
  }
  store.sessions = store.sessions.filter((s) => s.id !== sessionId);
  saveStore(store);
  res.json({ ok: true });
});

// Support Tickets
apiRouter.get('/tickets', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const userTickets = store.tickets
    .filter((t) => t.userId === req.authUser!.id)
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt))
    .map(normalizeTicketForResponse);
  const limit = getTicketLimitSummary(store.tickets, req.authUser!.id);
  res.json({ tickets: userTickets, limit });
});

apiRouter.post('/tickets', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const subject = sanitizeText(body.subject, 200);
  const message = sanitizeText(body.message, 2000);
  const category =
    typeof body.category === 'string' ? (body.category as TicketCategory) : 'General';

  if (!subject || !message) {
    res.status(400).json({ error: 'Subject and message are required.' });
    return;
  }
  if (!ALLOWED_TICKET_CATEGORIES.has(category)) {
    res.status(400).json({ error: 'Invalid ticket type.' });
    return;
  }

  const parsedAttachments = parseTicketAttachments(body.attachments);
  if (!parsedAttachments.ok) {
    res.status(400).json({ error: parsedAttachments.error });
    return;
  }

  const store = loadStore();
  const limit = getTicketLimitSummary(store.tickets, req.authUser!.id);
  if (limit.remaining <= 0) {
    res.status(429).json({
      error: `Daily ticket limit reached (${TICKET_MAX_PER_24H} per 24 hours). Please try again later.`,
      limit,
    });
    return;
  }

  let relatedOrderId: string | null = null;
  let relatedOrderLabel: string | null = null;
  let relatedDepositId: string | null = null;
  let relatedDepositLabel: string | null = null;

  if (typeof body.relatedOrderId === 'string' && body.relatedOrderId.trim()) {
    const orderId = body.relatedOrderId.trim();
    const order = store.orders.find(
      (o) => o.id === orderId && o.userId === req.authUser!.id
    );
    if (!order) {
      res.status(404).json({ error: 'Selected order was not found.' });
      return;
    }
    relatedOrderId = order.id;
    relatedOrderLabel = `${order.itemName} · $${order.totalPrice.toFixed(2)}`;
  }

  if (typeof body.relatedDepositId === 'string' && body.relatedDepositId.trim()) {
    const depositId = body.relatedDepositId.trim();
    const tx = store.transactions.find(
      (t) => t.id === depositId && t.userId === req.authUser!.id && t.type === 'deposit'
    );
    if (!tx) {
      res.status(404).json({ error: 'Selected deposit was not found.' });
      return;
    }
    relatedDepositId = tx.id;
    relatedDepositLabel = `${tx.referenceId || tx.id.slice(0, 8)} · $${tx.amount.toFixed(2)}`;
  }

  const nowIso = new Date().toISOString();
  const ticketId = crypto.randomUUID();
  const ticketNumber = `TKT-${ticketId.slice(0, 6).toUpperCase()}`;

  const ticket: TicketRecord = {
    id: ticketId,
    ticketNumber,
    userId: req.authUser!.id,
    subject,
    category,
    message,
    relatedOrderId,
    relatedOrderLabel,
    relatedDepositId,
    relatedDepositLabel,
    attachments: parsedAttachments.attachments,
    replies: [],
    status: 'Open',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.tickets.unshift(ticket);
  pushNotification(
    store,
    req.authUser!.id,
    'Ticket submitted',
    `Support ticket ${ticketNumber} ("${subject}") is open.`,
    'account'
  );
  saveStore(store);

  const nextLimit = getTicketLimitSummary(store.tickets, req.authUser!.id);
  res.status(201).json({
    ticket: normalizeTicketForResponse(ticket),
    limit: nextLimit,
    user: toPublicUser(req.authUser!, store),
  });
});

apiRouter.post('/tickets/:id/replies', requireAuth, (req: AuthenticatedRequest, res) => {
  const ticketId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  const body = (req.body ?? {}) as Record<string, unknown>;
  const replyText = sanitizeText(body.message, 2000);

  const parsedAttachments = parseTicketAttachments(body.attachments);
  if (!parsedAttachments.ok) {
    res.status(400).json({ error: parsedAttachments.error });
    return;
  }

  if (!replyText && parsedAttachments.attachments.length === 0) {
    res.status(400).json({ error: 'Enter a message or attach an image.' });
    return;
  }

  const store = loadStore();
  const ticket = store.tickets.find((t) => t.id === ticketId);
  if (!ticket || (ticket.userId !== req.authUser!.id && req.authUser!.role !== 'admin')) {
    res.status(404).json({ error: 'Support ticket not found.' });
    return;
  }
  if (ticket.status === 'Closed' && req.authUser!.role !== 'admin') {
    res.status(400).json({ error: 'Reopen this ticket before posting a reply.' });
    return;
  }

  const isStaff = req.authUser!.role === 'admin' && ticket.userId !== req.authUser!.id;
  const nowIso = new Date().toISOString();
  const reply: TicketMessage = {
    id: crypto.randomUUID(),
    sender: isStaff ? 'staff' : 'user',
    senderName: isStaff ? 'Support Staff' : req.authUser!.username,
    body: replyText,
    attachments: parsedAttachments.attachments,
    createdAt: nowIso,
  };

  if (!Array.isArray(ticket.replies)) {
    ticket.replies = [];
  }
  ticket.replies.push(reply);
  ticket.updatedAt = nowIso;
  if (!isStaff && ticket.status === 'Resolved') {
    ticket.status = 'Open';
  }

  saveStore(store);
  res.status(201).json({
    ticket: normalizeTicketForResponse(ticket),
    user: toPublicUser(req.authUser!, store),
  });
});

apiRouter.patch('/tickets/:id/status', requireAuth, (req: AuthenticatedRequest, res) => {
  const ticketId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  const body = (req.body ?? {}) as Record<string, unknown>;
  const nextStatus = typeof body.status === 'string' ? (body.status as TicketStatus) : null;

  const allowedUserStatuses: ReadonlySet<TicketStatus> = new Set(['Open', 'Closed']);
  const allowedAdminStatuses: ReadonlySet<TicketStatus> = new Set(['Open', 'Resolved', 'Closed']);

  const store = loadStore();
  const ticket = store.tickets.find((t) => t.id === ticketId);
  if (!ticket || (ticket.userId !== req.authUser!.id && req.authUser!.role !== 'admin')) {
    res.status(404).json({ error: 'Support ticket not found.' });
    return;
  }

  const isAdmin = req.authUser!.role === 'admin';
  const validSet = isAdmin ? allowedAdminStatuses : allowedUserStatuses;
  if (!nextStatus || !validSet.has(nextStatus)) {
    res.status(400).json({ error: 'Invalid ticket status update.' });
    return;
  }

  ticket.status = nextStatus;
  ticket.updatedAt = new Date().toISOString();
  saveStore(store);

  res.json({
    ticket: normalizeTicketForResponse(ticket),
    user: toPublicUser(req.authUser!, store),
  });
});

// Restock Alerts
apiRouter.get('/alerts', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const alerts = store.alerts.filter((a) => a.userId === req.authUser!.id);
  res.json({ alerts });
});

apiRouter.post('/alerts', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const query = sanitizeText(body.query, 80);
  const category = typeof body.category === 'string' ? (body.category as CatalogCategory) : 'singles';
  if (!query) {
    res.status(400).json({ error: 'Enter a card or set name to watch.' });
    return;
  }
  if (!ALLOWED_CATEGORIES.has(category)) {
    res.status(400).json({ error: 'Invalid alert category.' });
    return;
  }

  const store = loadStore();
  const alert = {
    id: crypto.randomUUID(),
    userId: req.authUser!.id,
    query,
    category,
    createdAt: new Date().toISOString(),
  };
  store.alerts.unshift(alert);
  pushNotification(store, req.authUser!.id, 'Restock alert created', `Watching "${query}" in ${category}.`, 'restock');
  saveStore(store);
  res.status(201).json({ alert, user: toPublicUser(req.authUser!, store) });
});

apiRouter.delete('/alerts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const alertId = String(req.params.id || '');
  const store = loadStore();
  const prev = store.alerts.length;
  store.alerts = store.alerts.filter((a) => !(a.id === alertId && a.userId === req.authUser!.id));
  if (store.alerts.length === prev) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }
  saveStore(store);
  res.json({ ok: true });
});

// Shared Collection / Order Links
apiRouter.get('/shares', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const shares = store.shares.filter((s) => s.userId === req.authUser!.id);
  res.json({ shares });
});

apiRouter.post('/shares', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const label = sanitizeText(body.label, 80);
  const scope = body.scope === 'orders' ? 'orders' : 'binder';
  if (!label) {
    res.status(400).json({ error: 'Enter a label for the share link.' });
    return;
  }

  const store = loadStore();
  const share = {
    id: crypto.randomUUID(),
    userId: req.authUser!.id,
    label,
    scope: scope as 'binder' | 'orders',
    shareCode: crypto.randomBytes(6).toString('hex').toUpperCase(),
    createdAt: new Date().toISOString(),
  };
  store.shares.unshift(share);
  saveStore(store);
  res.status(201).json({ share });
});

apiRouter.delete('/shares/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const shareId = String(req.params.id || '');
  const store = loadStore();
  const prev = store.shares.length;
  store.shares = store.shares.filter((s) => !(s.id === shareId && s.userId === req.authUser!.id));
  if (store.shares.length === prev) {
    res.status(404).json({ error: 'Share link not found.' });
    return;
  }
  saveStore(store);
  res.json({ ok: true });
});

// Authenticated Pokémon Card Binder CRUD API
apiRouter.get('/cards', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const conditionFilter = typeof req.query.condition === 'string' ? req.query.condition.trim() : '';

  let cards = store.cards
    .filter((card) => card.userId === req.authUser!.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  if (conditionFilter && conditionFilter !== 'All') {
    cards = cards.filter((card) => card.condition === conditionFilter);
  }

  if (query.length > 0) {
    cards = cards.filter(
      (card) =>
        card.name.toLowerCase().includes(query) ||
        card.setName.toLowerCase().includes(query) ||
        card.cardNumber.toLowerCase().includes(query) ||
        card.rarity.toLowerCase().includes(query)
    );
  }

  res.json({
    cards,
    user: toPublicUser(req.authUser!, store),
  });
});

apiRouter.post('/cards', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = sanitizeText(body.name, 80);
  const setName = sanitizeText(body.setName, 80);
  const cardNumber = sanitizeText(body.cardNumber, 24);
  const notes = sanitizeText(body.notes, 240);
  const condition = typeof body.condition === 'string' ? (body.condition as CardCondition) : 'Near Mint';
  const rarity = typeof body.rarity === 'string' ? (body.rarity as CardRarity) : 'Rare';
  const quantityRaw = Number(body.quantity ?? 1);
  const valueRaw = Number(body.estimatedValue ?? 0);

  if (!name) {
    res.status(400).json({ error: 'Card name is required.' });
    return;
  }

  if (!setName) {
    res.status(400).json({ error: 'Set name is required.' });
    return;
  }

  if (!ALLOWED_CONDITIONS.has(condition)) {
    res.status(400).json({ error: 'Invalid card condition.' });
    return;
  }

  if (!ALLOWED_RARITIES.has(rarity)) {
    res.status(400).json({ error: 'Invalid card rarity.' });
    return;
  }

  if (!Number.isInteger(quantityRaw) || quantityRaw < 1 || quantityRaw > 9999) {
    res.status(400).json({ error: 'Quantity must be a whole number between 1 and 9999.' });
    return;
  }

  if (!Number.isFinite(valueRaw) || valueRaw < 0 || valueRaw > 10_000_000) {
    res.status(400).json({ error: 'Estimated value must be a valid non-negative amount.' });
    return;
  }

  const store = loadStore();
  const nowIso = new Date().toISOString();
  const card: CardRecord = {
    id: crypto.randomUUID(),
    userId: req.authUser!.id,
    name,
    setName,
    cardNumber,
    condition,
    rarity,
    quantity: quantityRaw,
    estimatedValue: Number(valueRaw.toFixed(2)),
    notes,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.cards.push(card);
  saveStore(store);

  res.status(201).json({
    card,
    user: toPublicUser(req.authUser!, store),
  });
});

apiRouter.patch('/cards/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const cardId = String(req.params.id || '');
  const store = loadStore();
  const card = store.cards.find((c) => c.id === cardId && c.userId === req.authUser!.id);

  if (!card) {
    res.status(404).json({ error: 'Card not found in your binder.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.name !== undefined) {
    const name = sanitizeText(body.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Card name cannot be empty.' });
      return;
    }
    card.name = name;
  }
  if (body.setName !== undefined) {
    const setName = sanitizeText(body.setName, 80);
    if (!setName) {
      res.status(400).json({ error: 'Set name cannot be empty.' });
      return;
    }
    card.setName = setName;
  }
  if (body.cardNumber !== undefined) {
    card.cardNumber = sanitizeText(body.cardNumber, 24);
  }
  if (body.notes !== undefined) {
    card.notes = sanitizeText(body.notes, 240);
  }
  if (body.condition !== undefined) {
    if (typeof body.condition !== 'string' || !ALLOWED_CONDITIONS.has(body.condition as CardCondition)) {
      res.status(400).json({ error: 'Invalid card condition.' });
      return;
    }
    card.condition = body.condition as CardCondition;
  }
  if (body.rarity !== undefined) {
    if (typeof body.rarity !== 'string' || !ALLOWED_RARITIES.has(body.rarity as CardRarity)) {
      res.status(400).json({ error: 'Invalid card rarity.' });
      return;
    }
    card.rarity = body.rarity as CardRarity;
  }
  if (body.quantity !== undefined) {
    const quantity = Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
      res.status(400).json({ error: 'Quantity must be a whole number between 1 and 9999.' });
      return;
    }
    card.quantity = quantity;
  }
  if (body.estimatedValue !== undefined) {
    const value = Number(body.estimatedValue);
    if (!Number.isFinite(value) || value < 0 || value > 10_000_000) {
      res.status(400).json({ error: 'Estimated value must be a valid non-negative amount.' });
      return;
    }
    card.estimatedValue = Number(value.toFixed(2));
  }

  card.updatedAt = new Date().toISOString();
  saveStore(store);

  res.json({
    card,
    user: toPublicUser(req.authUser!, store),
  });
});

apiRouter.delete('/cards/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const cardId = String(req.params.id || '');
  const store = loadStore();
  const idx = store.cards.findIndex((c) => c.id === cardId && c.userId === req.authUser!.id);

  if (idx === -1) {
    res.status(404).json({ error: 'Card not found in your binder.' });
    return;
  }

  store.cards.splice(idx, 1);
  saveStore(store);

  res.json({
    ok: true,
    user: toPublicUser(req.authUser!, store),
  });
});

// Buy Logs Storefront & Admin-Ready Product API
function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}

function sanitizeImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) {
    return null;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function computeCouponDiscount(
  coupon: LogCouponRecord,
  subtotal: number
): { valid: boolean; discount: number; error?: string } {
  if (!coupon.active) {
    return { valid: false, discount: 0, error: 'This coupon code is inactive.' };
  }
  if (coupon.expiresAt && Date.parse(coupon.expiresAt) <= Date.now()) {
    return { valid: false, discount: 0, error: 'This coupon code has expired.' };
  }
  if (coupon.maxUses > 0 && coupon.usedCount >= coupon.maxUses) {
    return { valid: false, discount: 0, error: 'This coupon code has reached its usage limit.' };
  }
  if (subtotal < coupon.minSubtotal) {
    return {
      valid: false,
      discount: 0,
      error: `Minimum order of $${coupon.minSubtotal.toFixed(2)} required for this coupon.`,
    };
  }
  const rawDiscount =
    coupon.discountType === 'percent'
      ? subtotal * (Math.min(100, Math.max(0, coupon.discountValue)) / 100)
      : coupon.discountValue;
  const discount = Number(Math.min(subtotal, Math.max(0, rawDiscount)).toFixed(2));
  return { valid: true, discount };
}

function getEffectiveOptions(product: LogProductRecord): LogProductOption[] {
  if (Array.isArray(product.options) && product.options.length > 0) {
    return product.options;
  }
  return [
    {
      id: `${product.id}-default`,
      label: product.name,
      price: product.price,
      stock: product.stock,
    },
  ];
}

const MAX_DELIVERY_BATCH_ITEMS = 10_000;
const MAX_DELIVERY_TOTAL_ITEMS = 1_000_000;
const MAX_DELIVERY_ITEM_LENGTH = 4_000;

function toPublicLogProduct(product: LogProductRecord) {
  const { deliveryItems: _hidden, ...rest } = product;
  return {
    ...rest,
    options: (product.options ?? []).map(({ deliveryItems: _optHidden, ...optRest }) => optRest),
  };
}

function toAdminLogProduct(product: LogProductRecord) {
  const { deliveryItems, ...rest } = product;
  const options = (product.options ?? []).map(({ deliveryItems: optItems, ...optRest }) => ({
    ...optRest,
    deliveryCount: Array.isArray(optItems) ? optItems.length : 0,
  }));
  const deliveryCount =
    options.length > 0
      ? options.reduce((sum, o) => sum + o.deliveryCount, 0)
      : Array.isArray(deliveryItems)
        ? deliveryItems.length
        : 0;
  return {
    ...rest,
    options,
    deliveryCount,
  };
}

function parseDeliveryLines(input: { content?: unknown; items?: unknown }): {
  items: string[];
  error?: string;
} {
  let rawLines: string[] = [];
  if (typeof input.content === 'string') {
    rawLines = input.content.split(/\r?\n/);
  } else if (Array.isArray(input.items)) {
    for (const entry of input.items) {
      if (typeof entry !== 'string') {
        return { items: [], error: 'Each delivery item must be text.' };
      }
      rawLines.push(entry);
    }
  } else {
    return { items: [], error: 'Provide delivery content as text or a list of lines.' };
  }

  const cleaned: string[] = [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_DELIVERY_ITEM_LENGTH) {
      return {
        items: [],
        error: `Each delivery line must be ${MAX_DELIVERY_ITEM_LENGTH} characters or fewer.`,
      };
    }
    cleaned.push(trimmed);
    if (cleaned.length > MAX_DELIVERY_BATCH_ITEMS) {
      return {
        items: [],
        error: `Upload at most ${MAX_DELIVERY_BATCH_ITEMS.toLocaleString()} items per batch.`,
      };
    }
  }

  return { items: cleaned };
}

apiRouter.get('/logs/products', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const groupIdFilter = typeof req.query.groupId === 'string' ? req.query.groupId.trim().toLowerCase() : '';
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';

  const activeProducts = store.logProducts.filter((p) => p.active);

  // Derive category filter list strictly from real admin-added products
  const categoryMap = new Map<string, { name: string; imageUrl: string | null }>();
  for (const product of activeProducts) {
    const cat = product.category.trim().toUpperCase();
    if (cat && !categoryMap.has(cat)) {
      categoryMap.set(cat, { name: cat, imageUrl: product.imageUrl });
    }
  }
  const categories = Array.from(categoryMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  let products = activeProducts;

  if (categoryFilter && categoryFilter !== 'ALL') {
    products = products.filter(
      (p) =>
        p.category.trim().toUpperCase() === categoryFilter ||
        p.tags.some((t) => t.trim().toUpperCase() === categoryFilter)
    );
  }

  if (groupIdFilter.length > 0) {
    products = products.filter((p) => p.groupId.trim().toLowerCase() === groupIdFilter);
  }

  if (query.length > 0) {
    products = products.filter(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        p.subtitle.toLowerCase().includes(query) ||
        p.groupName.toLowerCase().includes(query) ||
        p.groupId.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query) ||
        p.tags.some((t) => t.toLowerCase().includes(query))
    );
  }

  const favoriteIds = store.logFavorites
    .filter((f) => f.userId === req.authUser!.id)
    .map((f) => f.productId);

  const reviewCounts: Record<string, number> = {};
  for (const review of store.logReviews) {
    reviewCounts[review.productId] = (reviewCounts[review.productId] ?? 0) + 1;
  }

  res.json({
    products: products.map(toPublicLogProduct),
    categories,
    favoriteIds,
    reviewCounts,
    totalCatalogCount: activeProducts.length,
  });
});

apiRouter.post('/logs/favorites/toggle', requireAuth, (req: AuthenticatedRequest, res) => {
  const { productId } = (req.body ?? {}) as { productId?: unknown };
  if (typeof productId !== 'string' || productId.trim().length === 0) {
    res.status(400).json({ error: 'Invalid product.' });
    return;
  }

  const store = loadStore();
  if (!store.logProducts.some((p) => p.id === productId && p.active)) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const existingIdx = store.logFavorites.findIndex(
    (f) => f.userId === req.authUser!.id && f.productId === productId
  );

  let favorited = false;
  if (existingIdx >= 0) {
    store.logFavorites.splice(existingIdx, 1);
  } else {
    store.logFavorites.unshift({
      id: crypto.randomUUID(),
      userId: req.authUser!.id,
      productId,
      createdAt: new Date().toISOString(),
    });
    favorited = true;
  }

  saveStore(store);
  res.json({
    favorited,
    favoriteIds: store.logFavorites
      .filter((f) => f.userId === req.authUser!.id)
      .map((f) => f.productId),
  });
});

apiRouter.get('/logs/products/:id/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = String(req.params.id || '');
  const store = loadStore();
  const product = store.logProducts.find((p) => p.id === productId && p.active);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const reviews = store.logReviews
    .filter((r) => r.productId === productId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const hasPurchased = store.orders.some(
    (o) =>
      o.userId === req.authUser!.id &&
      (o.catalogItemId === productId || o.catalogItemId.startsWith(`${productId}:`))
  );
  const alreadyReviewed = reviews.some((r) => r.userId === req.authUser!.id);

  res.json({
    reviews,
    canReview: hasPurchased && !alreadyReviewed,
  });
});

apiRouter.post('/logs/products/:id/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const productId = String(req.params.id || '');
  const body = (req.body ?? {}) as { rating?: unknown; comment?: unknown };
  const rating = Number(body.rating);
  const comment = sanitizeText(body.comment, 500);

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ error: 'Select a rating between 1 and 5 stars.' });
    return;
  }
  if (comment.length < 3) {
    res.status(400).json({ error: 'Please write a brief review.' });
    return;
  }

  const store = loadStore();
  const product = store.logProducts.find((p) => p.id === productId && p.active);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const hasPurchased = store.orders.some(
    (o) =>
      o.userId === req.authUser!.id &&
      (o.catalogItemId === productId || o.catalogItemId.startsWith(`${productId}:`))
  );
  if (!hasPurchased) {
    res.status(403).json({ error: 'Only buyers who purchased this product can leave a review.' });
    return;
  }

  const existing = store.logReviews.find(
    (r) => r.productId === productId && r.userId === req.authUser!.id
  );
  if (existing) {
    res.status(409).json({ error: 'You have already reviewed this product.' });
    return;
  }

  const review: LogReviewRecord = {
    id: crypto.randomUUID(),
    productId,
    userId: req.authUser!.id,
    username: req.authUser!.username,
    rating,
    comment,
    createdAt: new Date().toISOString(),
  };

  store.logReviews.unshift(review);
  saveStore(store);

  res.status(201).json({ review });
});

apiRouter.post('/logs/coupons/validate', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as { code?: unknown; subtotal?: unknown };
  const rawCode = typeof body.code === 'string' ? body.code.trim().toUpperCase().slice(0, 64) : '';
  const subtotal = Number(body.subtotal);

  if (!rawCode) {
    res.status(400).json({ error: 'Enter a coupon code.' });
    return;
  }
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    res.status(400).json({ error: 'Invalid subtotal amount.' });
    return;
  }

  const store = loadStore();
  const coupon = store.logCoupons.find((c) => c.code.toUpperCase() === rawCode);
  if (!coupon) {
    res.status(404).json({ error: 'Coupon code is invalid or expired.' });
    return;
  }

  const check = computeCouponDiscount(coupon, subtotal);
  if (!check.valid) {
    res.status(400).json({ error: check.error || 'Coupon code cannot be applied.' });
    return;
  }

  res.json({
    valid: true,
    code: coupon.code.toUpperCase(),
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    discountAmount: check.discount,
    finalTotal: Number((subtotal - check.discount).toFixed(2)),
  });
});

apiRouter.post('/logs/purchase', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as {
    productId?: unknown;
    optionId?: unknown;
    quantity?: unknown;
    couponCode?: unknown;
  };

  const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
  const optionId = typeof body.optionId === 'string' ? body.optionId.trim() : '';
  const qty = Number(body.quantity ?? 1);
  const rawCoupon =
    typeof body.couponCode === 'string' ? body.couponCode.trim().toUpperCase().slice(0, 64) : '';

  if (!productId) {
    res.status(400).json({ error: 'Product selection is required.' });
    return;
  }
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
    res.status(400).json({ error: 'Quantity must be a whole number of at least 1.' });
    return;
  }

  const store = loadStore();
  const product = store.logProducts.find((p) => p.id === productId && p.active);
  if (!product) {
    res.status(404).json({ error: 'Product not found or unavailable.' });
    return;
  }

  const hasVariants = Array.isArray(product.options) && product.options.length > 0;
  const effectiveOptions = getEffectiveOptions(product);
  const selectedOption = optionId
    ? effectiveOptions.find((o) => o.id === optionId)
    : effectiveOptions[0];

  if (!selectedOption) {
    res.status(400).json({ error: 'Selected product option is invalid.' });
    return;
  }

  if (selectedOption.stock < qty) {
    res.status(409).json({
      error:
        selectedOption.stock <= 0
          ? 'This product is currently out of stock.'
          : `Only ${selectedOption.stock} available in stock.`,
    });
  return;
  }

  const subtotal = Number((selectedOption.price * qty).toFixed(2));
  let discountAmount = 0;
  let matchedCoupon: LogCouponRecord | undefined;

  if (rawCoupon) {
    matchedCoupon = store.logCoupons.find((c) => c.code.toUpperCase() === rawCoupon);
    if (!matchedCoupon) {
      res.status(404).json({ error: 'Coupon code is invalid or expired.' });
      return;
    }
    const check = computeCouponDiscount(matchedCoupon, subtotal);
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'Coupon code cannot be applied.' });
      return;
    }
    discountAmount = check.discount;
  }

  const totalPrice = Number(Math.max(0, subtotal - discountAmount).toFixed(2));
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const currentBalance = user.balance ?? 0;
  if (currentBalance < totalPrice) {
    res.status(400).json({
      error: `Insufficient balance ($${currentBalance.toFixed(2)}). Add funds first to complete this purchase.`,
    });
    return;
  }

  // Ensure delivery queue (if populated) has enough items before charging balance
  let deliveryQueueRef: string[] | null = null;
  if (hasVariants) {
    const opt = product.options.find((o) => o.id === selectedOption.id);
    if (opt && Array.isArray(opt.deliveryItems) && opt.deliveryItems.length > 0) {
      if (opt.deliveryItems.length < qty) {
        res.status(409).json({
          error: `Only ${opt.deliveryItems.length} deliverable item(s) available right now.`,
        });
        return;
      }
      deliveryQueueRef = opt.deliveryItems;
    }
  } else if (Array.isArray(product.deliveryItems) && product.deliveryItems.length > 0) {
    if (product.deliveryItems.length < qty) {
      res.status(409).json({
        error: `Only ${product.deliveryItems.length} deliverable item(s) available right now.`,
      });
      return;
    }
    deliveryQueueRef = product.deliveryItems;
  }

  // Deduct balance, pop delivery items (if queued), sync stock, and increment coupon usage
  user.balance = Number((currentBalance - totalPrice).toFixed(2));
  user.updatedAt = new Date().toISOString();

  let deliveredItems: string[] = [];
  if (hasVariants) {
    const opt = product.options.find((o) => o.id === selectedOption.id);
    if (opt) {
      if (deliveryQueueRef) {
        deliveredItems = deliveryQueueRef.splice(0, qty);
        opt.stock = deliveryQueueRef.length;
      } else {
        opt.stock = Math.max(0, opt.stock - qty);
      }
    }
    product.stock = product.options.reduce((sum, o) => sum + o.stock, 0);
  } else {
    if (deliveryQueueRef) {
      deliveredItems = deliveryQueueRef.splice(0, qty);
      product.stock = deliveryQueueRef.length;
    } else {
      product.stock = Math.max(0, product.stock - qty);
    }
  }
  product.updatedAt = new Date().toISOString();

  if (matchedCoupon) {
    matchedCoupon.usedCount += 1;
  }

  const nowIso = new Date().toISOString();
  const displayName =
    hasVariants && product.options.length > 1
      ? `${product.name} — ${selectedOption.label}`
      : product.name;

  const order: OrderRecord = {
    id: crypto.randomUUID(),
    userId: user.id,
    catalogItemId: hasVariants ? `${product.id}:${selectedOption.id}` : product.id,
    category: 'boxes',
    itemName: displayName,
    setName: product.groupName || product.category || 'Logs',
    quantity: qty,
    unitPrice: selectedOption.price,
    totalPrice,
    status: 'Confirmed',
    ...(deliveredItems.length > 0 ? { deliveredItems } : {}),
    createdAt: nowIso,
  };

  store.orders.unshift(order);
  store.transactions.unshift({
    id: crypto.randomUUID(),
    userId: user.id,
    type: 'order',
    amount: -totalPrice,
    description: `Log purchase: ${qty}× ${displayName}${
      matchedCoupon ? ` (coupon ${matchedCoupon.code})` : ''
    }`,
    status: 'Completed',
    referenceId: order.id.slice(0, 8).toUpperCase(),
    createdAt: nowIso,
  });

  pushNotification(
    store,
    user.id,
    'Purchase confirmed',
    `${qty}× ${displayName} ($${totalPrice.toFixed(2)}) has been added to Log Orders.`,
    'order'
  );

  saveStore(store);
  res.status(201).json({
    order,
    discountAmount,
    user: toPublicUser(user, store),
  });
});

// Admin-protected endpoints for managing Buy Logs products (ready for the Admin Panel)
apiRouter.post('/admin/log-products', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = sanitizeText(body.name, 120);
  const subtitle = sanitizeText(body.subtitle, 160);
  const groupId = sanitizeText(body.groupId, 64);
  const groupName = sanitizeText(body.groupName, 80);
  const category = sanitizeText(body.category, 40).toUpperCase() || 'GENERAL';
  const description = sanitizeText(body.description, 1500);
  const imageUrl = sanitizeImageUrl(body.imageUrl);
  const isHot = body.isHot === true;
  const active = body.active !== false;

  if (!name) {
    res.status(400).json({ error: 'Product name is required.' });
    return;
  }

  const tags = Array.isArray(body.tags)
    ? body.tags
        .map((t) => sanitizeText(t, 28).toUpperCase())
        .filter((t) => t.length > 0)
        .slice(0, 8)
    : [];

  let options: LogProductOption[] = [];
  if (Array.isArray(body.options) && body.options.length > 0) {
    for (const rawOpt of body.options) {
      if (!rawOpt || typeof rawOpt !== 'object') continue;
      const optObj = rawOpt as Record<string, unknown>;
      const label = sanitizeText(optObj.label, 80);
      const optPrice = Number(optObj.price);
      const optStock = Number(optObj.stock);
      if (!label || !Number.isFinite(optPrice) || optPrice < 0 || !Number.isInteger(optStock) || optStock < 0) {
        res.status(400).json({ error: 'Each product option requires a valid label, price, and stock.' });
        return;
      }
      options.push({
        id: crypto.randomUUID(),
        label,
        price: Number(optPrice.toFixed(2)),
        stock: optStock,
      });
    }
  }

  let initialDeliveryItems: string[] = [];
  if (
    options.length === 0 &&
    (typeof body.deliveryContent === 'string' || Array.isArray(body.deliveryItems))
  ) {
    const parsed = parseDeliveryLines({
      content: body.deliveryContent,
      items: body.deliveryItems,
    });
    if (parsed.error) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    initialDeliveryItems = parsed.items;
  }

  const priceRaw = options.length > 0 ? Math.min(...options.map((o) => o.price)) : Number(body.price);
  const stockRaw =
    options.length > 0
      ? options.reduce((sum, o) => sum + o.stock, 0)
      : initialDeliveryItems.length > 0
        ? initialDeliveryItems.length
        : Number(body.stock ?? 0);

  if (!Number.isFinite(priceRaw) || priceRaw < 0 || priceRaw > 1_000_000) {
    res.status(400).json({ error: 'Enter a valid product price.' });
    return;
  }
  if (!Number.isInteger(stockRaw) || stockRaw < 0 || stockRaw > 1_000_000) {
    res.status(400).json({ error: 'Stock must be a non-negative whole number.' });
    return;
  }

  const store = loadStore();
  const nowIso = new Date().toISOString();
  const product: LogProductRecord = {
    id: crypto.randomUUID(),
    name,
    subtitle,
    groupId,
    groupName,
    category,
    description,
    imageUrl,
    tags,
    price: Number(priceRaw.toFixed(2)),
    stock: stockRaw,
    options,
    ...(initialDeliveryItems.length > 0 ? { deliveryItems: initialDeliveryItems } : {}),
    isHot,
    active,
    createdBy: req.authUser!.id,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  store.logProducts.unshift(product);
  saveStore(store);

  res.status(201).json({ product: toAdminLogProduct(product) });
});

apiRouter.patch('/admin/log-products/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const productId = String(req.params.id || '');
  const store = loadStore();
  const product = store.logProducts.find((p) => p.id === productId);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.name !== undefined) {
    const name = sanitizeText(body.name, 120);
    if (!name) {
      res.status(400).json({ error: 'Product name cannot be empty.' });
      return;
    }
    product.name = name;
  }
  if (body.subtitle !== undefined) product.subtitle = sanitizeText(body.subtitle, 160);
  if (body.groupId !== undefined) product.groupId = sanitizeText(body.groupId, 64);
  if (body.groupName !== undefined) product.groupName = sanitizeText(body.groupName, 80);
  if (body.category !== undefined) {
    product.category = sanitizeText(body.category, 40).toUpperCase() || 'GENERAL';
  }
  if (body.description !== undefined) product.description = sanitizeText(body.description, 1500);
  if (body.imageUrl !== undefined) product.imageUrl = sanitizeImageUrl(body.imageUrl);
  if (body.isHot !== undefined) product.isHot = body.isHot === true;
  if (body.active !== undefined) product.active = body.active !== false;
  if (Array.isArray(body.tags)) {
    product.tags = body.tags
      .map((t) => sanitizeText(t, 28).toUpperCase())
      .filter((t) => t.length > 0)
      .slice(0, 8);
  }
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0 || price > 1_000_000) {
      res.status(400).json({ error: 'Invalid product price.' });
      return;
    }
    product.price = Number(price.toFixed(2));
  }
  if (body.stock !== undefined) {
    const stock = Number(body.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1_000_000) {
      res.status(400).json({ error: 'Invalid product stock.' });
      return;
    }
    product.stock = stock;
  }

  product.updatedAt = new Date().toISOString();
  saveStore(store);

  res.json({ product: toAdminLogProduct(product) });
});

apiRouter.post('/admin/log-products/:id/stock', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const productId = String(req.params.id || '');
  const store = loadStore();
  const product = store.logProducts.find((p) => p.id === productId);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const mode = body.mode === 'set' ? 'set' : body.mode === undefined || body.mode === 'add' ? 'add' : null;
  if (!mode) {
    res.status(400).json({ error: 'Invalid stock update mode.' });
    return;
  }

  const amount = Number(body.amount);
  const minAmount = mode === 'add' ? 1 : 0;
  if (!Number.isInteger(amount) || amount < minAmount || amount > 1_000_000) {
    res.status(400).json({
      error:
        mode === 'add'
          ? 'Enter a whole number of units to add (1 to 1,000,000).'
          : 'Enter a valid whole stock count (0 to 1,000,000).',
    });
    return;
  }

  const previousStock = product.stock;

  if (product.options.length > 0) {
    const rawOptionId = typeof body.optionId === 'string' ? body.optionId.trim() : '';
    const targetOption = rawOptionId
      ? product.options.find((o) => o.id === rawOptionId)
      : product.options.length === 1
        ? product.options[0]
        : undefined;

    if (!targetOption) {
      res.status(400).json({ error: 'Select a valid product option to update stock.' });
      return;
    }

    if (Array.isArray(targetOption.deliveryItems) && targetOption.deliveryItems.length > 0) {
      res.status(409).json({
        error: 'This option uses uploaded delivery content. Upload or remove delivery items to adjust its stock.',
      });
      return;
    }

    const nextOptionStock = mode === 'set' ? amount : targetOption.stock + amount;
    if (nextOptionStock < 0 || nextOptionStock > 1_000_000) {
      res.status(400).json({ error: 'Resulting option stock cannot exceed 1,000,000.' });
      return;
    }

    targetOption.stock = nextOptionStock;
    product.stock = product.options.reduce((sum, o) => sum + o.stock, 0);
  } else {
    if (Array.isArray(product.deliveryItems) && product.deliveryItems.length > 0) {
      res.status(409).json({
        error: 'This product uses uploaded delivery content. Upload or remove delivery items to adjust its stock.',
      });
      return;
    }

    const nextStock = mode === 'set' ? amount : product.stock + amount;
    if (nextStock < 0 || nextStock > 1_000_000) {
      res.status(400).json({ error: 'Resulting stock cannot exceed 1,000,000.' });
      return;
    }
    product.stock = nextStock;
  }

  product.updatedAt = new Date().toISOString();
  saveStore(store);

  res.json({ product: toAdminLogProduct(product), previousStock, newStock: product.stock });
});

apiRouter.get('/admin/log-products/:id/delivery', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const productId = String(req.params.id || '');
  const store = loadStore();
  const product = store.logProducts.find((p) => p.id === productId);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  if (product.options.length > 0) {
    const rawOptionId = typeof req.query.optionId === 'string' ? req.query.optionId.trim() : '';
    const targetOption = rawOptionId
      ? product.options.find((o) => o.id === rawOptionId)
      : product.options.length === 1
        ? product.options[0]
        : undefined;
    if (!targetOption) {
      res.status(400).json({ error: 'Select a valid product option.' });
      return;
    }
    const items = Array.isArray(targetOption.deliveryItems) ? targetOption.deliveryItems : [];
    res.json({ items, count: items.length, optionId: targetOption.id });
    return;
  }

  const items = Array.isArray(product.deliveryItems) ? product.deliveryItems : [];
  res.json({ items, count: items.length, optionId: null });
});

apiRouter.post('/admin/log-products/:id/delivery', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const productId = String(req.params.id || '');
  const store = loadStore();
  const product = store.logProducts.find((p) => p.id === productId);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const mode =
    body.mode === 'replace'
      ? 'replace'
      : body.mode === undefined || body.mode === 'append'
        ? 'append'
        : null;
  if (!mode) {
    res.status(400).json({ error: 'Invalid upload mode.' });
    return;
  }

  const parsed = parseDeliveryLines({ content: body.content, items: body.items });
  if (parsed.error) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  if (mode === 'append' && parsed.items.length === 0) {
    res.status(400).json({ error: 'Paste or upload at least one non-empty delivery line.' });
    return;
  }

  const previousStock = product.stock;
  let queueCount = 0;

  if (product.options.length > 0) {
    const rawOptionId = typeof body.optionId === 'string' ? body.optionId.trim() : '';
    const targetOption = rawOptionId
      ? product.options.find((o) => o.id === rawOptionId)
      : product.options.length === 1
        ? product.options[0]
        : undefined;
    if (!targetOption) {
      res.status(400).json({ error: 'Select a valid product option.' });
      return;
    }

    const existing = Array.isArray(targetOption.deliveryItems) ? targetOption.deliveryItems : [];
    const nextQueue = mode === 'replace' ? parsed.items : [...existing, ...parsed.items];
    if (nextQueue.length > MAX_DELIVERY_TOTAL_ITEMS) {
      res.status(400).json({ error: `Delivery queue cannot exceed ${MAX_DELIVERY_TOTAL_ITEMS.toLocaleString()} items.` });
      return;
    }
    targetOption.deliveryItems = nextQueue;
    targetOption.stock = nextQueue.length;
    queueCount = nextQueue.length;
    product.stock = product.options.reduce((sum, o) => sum + o.stock, 0);
  } else {
    const existing = Array.isArray(product.deliveryItems) ? product.deliveryItems : [];
    const nextQueue = mode === 'replace' ? parsed.items : [...existing, ...parsed.items];
    if (nextQueue.length > MAX_DELIVERY_TOTAL_ITEMS) {
      res.status(400).json({ error: `Delivery queue cannot exceed ${MAX_DELIVERY_TOTAL_ITEMS.toLocaleString()} items.` });
      return;
    }
    product.deliveryItems = nextQueue;
    product.stock = nextQueue.length;
    queueCount = nextQueue.length;
  }

  product.updatedAt = new Date().toISOString();
  saveStore(store);

  res.json({
    product: toAdminLogProduct(product),
    addedCount: parsed.items.length,
    queueCount,
    previousStock,
    newStock: product.stock,
  });
});

apiRouter.delete('/admin/log-products/:id/delivery', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const productId = String(req.params.id || '');
  const store = loadStore();
  const product = store.logProducts.find((p) => p.id === productId);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const rawIndex = req.query.index;
  const hasIndex = typeof rawIndex === 'string' && rawIndex.trim() !== '';
  const idx = hasIndex ? Number(rawIndex) : -1;
  if (hasIndex && (!Number.isInteger(idx) || idx < 0)) {
    res.status(400).json({ error: 'Invalid delivery item index.' });
    return;
  }

  let count = 0;
  if (product.options.length > 0) {
    const rawOptionId = typeof req.query.optionId === 'string' ? req.query.optionId.trim() : '';
    const targetOption = rawOptionId
      ? product.options.find((o) => o.id === rawOptionId)
      : product.options.length === 1
        ? product.options[0]
        : undefined;
    if (!targetOption) {
      res.status(400).json({ error: 'Select a valid product option.' });
      return;
    }
    const existing = Array.isArray(targetOption.deliveryItems) ? targetOption.deliveryItems : [];
    if (hasIndex) {
      if (idx >= existing.length) {
        res.status(404).json({ error: 'Delivery item not found.' });
        return;
      }
      existing.splice(idx, 1);
      targetOption.deliveryItems = existing;
    } else {
      targetOption.deliveryItems = [];
    }
    targetOption.stock = targetOption.deliveryItems.length;
    count = targetOption.deliveryItems.length;
    product.stock = product.options.reduce((sum, o) => sum + o.stock, 0);
  } else {
    const existing = Array.isArray(product.deliveryItems) ? product.deliveryItems : [];
    if (hasIndex) {
      if (idx >= existing.length) {
        res.status(404).json({ error: 'Delivery item not found.' });
        return;
      }
      existing.splice(idx, 1);
      product.deliveryItems = existing;
    } else {
      product.deliveryItems = [];
    }
    product.stock = product.deliveryItems.length;
    count = product.deliveryItems.length;
  }

  product.updatedAt = new Date().toISOString();
  saveStore(store);

  res.json({ product: toAdminLogProduct(product), count });
});

apiRouter.delete('/admin/log-products/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const productId = String(req.params.id || '');
  const store = loadStore();
  const idx = store.logProducts.findIndex((p) => p.id === productId);
  if (idx === -1) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  store.logProducts.splice(idx, 1);
  store.logFavorites = store.logFavorites.filter((f) => f.productId !== productId);
  store.logReviews = store.logReviews.filter((r) => r.productId !== productId);
  saveStore(store);
  res.json({ ok: true });
});

apiRouter.post('/admin/log-coupons', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const code = sanitizeText(body.code, 40).toUpperCase();
  const discountType = body.discountType === 'fixed' ? 'fixed' : 'percent';
  const discountValue = Number(body.discountValue);
  const minSubtotal = Math.max(0, Number(body.minSubtotal ?? 0) || 0);
  const maxUses = Math.max(0, Math.floor(Number(body.maxUses ?? 0) || 0));
  const expiresAt = typeof body.expiresAt === 'string' && body.expiresAt.trim() ? body.expiresAt.trim() : null;

  if (!code || !/^[A-Z0-9_-]{2,40}$/.test(code)) {
    res.status(400).json({ error: 'Enter a valid alphanumeric coupon code.' });
    return;
  }
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    res.status(400).json({ error: 'Discount value must be greater than zero.' });
    return;
  }
  if (discountType === 'percent' && discountValue > 100) {
    res.status(400).json({ error: 'Percent discount cannot exceed 100%.' });
    return;
  }

  const store = loadStore();
  if (store.logCoupons.some((c) => c.code.toUpperCase() === code)) {
    res.status(409).json({ error: 'A coupon with that code already exists.' });
    return;
  }

  const coupon: LogCouponRecord = {
    id: crypto.randomUUID(),
    code,
    discountType,
    discountValue: Number(discountValue.toFixed(2)),
    minSubtotal: Number(minSubtotal.toFixed(2)),
    maxUses,
    usedCount: 0,
    active: true,
    expiresAt,
    createdAt: new Date().toISOString(),
  };

  store.logCoupons.unshift(coupon);
  saveStore(store);

  res.status(201).json({ coupon });
});

// Admin bootstrap & management endpoints
function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

apiRouter.get('/admin/status', requireAuth, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const hasAdmin = store.users.some((u) => !u.deletedAt && u.role === 'admin');
  const setupCode = (process.env.ADMIN_SETUP_CODE ?? '').trim();
  const setupCodeRequired = setupCode.length > 0;
  const canClaim = !hasAdmin || setupCodeRequired;
  res.json({
    hasAdmin,
    setupCodeRequired,
    canClaim: req.authUser!.role === 'admin' ? false : canClaim,
    isAdmin: req.authUser!.role === 'admin',
  });
});

apiRouter.post('/admin/claim', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as { setupCode?: unknown };
  const provided = typeof body.setupCode === 'string' ? body.setupCode.trim() : '';
  const envSetupCode = (process.env.ADMIN_SETUP_CODE ?? '').trim();

  const store = loadStore();
  const hasAdmin = store.users.some((u) => !u.deletedAt && u.role === 'admin');
  const user = store.users.find((u) => u.id === req.authUser!.id);
  if (!user || user.deletedAt) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  if (user.role === 'admin') {
    res.json({ user: toPublicUser(user, store) });
    return;
  }

  if (envSetupCode.length > 0) {
    if (!provided || !timingSafeEqualString(provided, envSetupCode)) {
      res.status(403).json({ error: 'Invalid admin setup code.' });
      return;
    }
  } else if (hasAdmin) {
    res.status(403).json({
      error: 'An admin account has already been set up. Ask an existing admin to promote you.',
    });
    return;
  }

  user.role = 'admin';
  user.updatedAt = new Date().toISOString();
  pushNotification(
    store,
    user.id,
    'Admin access granted',
    'Your account now has access to the Admin Panel.',
    'account'
  );
  saveStore(store);

  res.json({ user: toPublicUser(user, store) });
});

apiRouter.get('/admin/overview', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const activeUsers = store.users.filter((u) => !u.deletedAt);
  const pendingDeposits = store.transactions.filter(
    (t) => t.type === 'deposit' && t.status === 'Pending'
  );
  const approvedDeposits = store.transactions.filter(
    (t) => t.type === 'deposit' && t.status === 'Completed'
  );
  const approvedVolume = approvedDeposits.reduce((sum, t) => sum + t.amount, 0);
  const openTickets = store.tickets.filter((t) => t.status === 'Open').length;
  const deletionRequests = activeUsers.filter((u) => Boolean(u.deletionRequestedAt)).length;
  const activeProducts = store.logProducts.filter((p) => p.active).length;
  const activeRedeemCodes = store.redeemCodes.filter(
    (c) => !c.disabled && c.usedCount < c.maxUses && (!c.expiresAt || Date.parse(c.expiresAt) > Date.now())
  ).length;
  const totalOrders = store.orders.length;

  res.json({
    pendingDepositsCount: pendingDeposits.length,
    pendingDepositsVolume: Number(pendingDeposits.reduce((sum, t) => sum + t.amount, 0).toFixed(2)),
    approvedDepositsVolume: Number(approvedVolume.toFixed(2)),
    openTicketsCount: openTickets,
    deletionRequestsCount: deletionRequests,
    totalUsersCount: activeUsers.length,
    activeProductsCount: activeProducts,
    totalProductsCount: store.logProducts.length,
    activeCouponsCount: store.logCoupons.filter((c) => c.active).length,
    activeRedeemCodesCount: activeRedeemCodes,
    totalOrdersCount: totalOrders,
  });
});

// Admin: Deposits review
apiRouter.get('/admin/deposits', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const userMap = new Map(store.users.map((u) => [u.id, u]));
  const deposits = store.transactions
    .filter((t) => t.type === 'deposit')
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((tx) => {
      const owner = userMap.get(tx.userId);
      return {
        ...tx,
        username: owner?.username ?? 'unknown',
        userEmail: owner?.email ?? null,
      };
    });
  res.json({ deposits });
});

apiRouter.post('/admin/deposits/:id/review', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const txId = String(req.params.id || '').trim();
  const body = (req.body ?? {}) as { action?: unknown; note?: unknown };
  const action = body.action === 'approve' ? 'approve' : body.action === 'reject' ? 'reject' : null;
  const note = sanitizeText(body.note, 200);

  if (!action) {
    res.status(400).json({ error: 'Specify approve or reject.' });
    return;
  }

  const store = loadStore();
  const tx = store.transactions.find((t) => t.id === txId && t.type === 'deposit');
  if (!tx) {
    res.status(404).json({ error: 'Deposit not found.' });
    return;
  }
  if (tx.status !== 'Pending') {
    res.status(409).json({ error: `Deposit is already marked as ${tx.status}.` });
    return;
  }

  const owner = store.users.find((u) => u.id === tx.userId);
  if (!owner) {
    res.status(404).json({ error: 'Deposit account not found.' });
    return;
  }

  let referralReward = null;
  if (action === 'approve') {
    tx.status = 'Completed';
    tx.description = `${tx.method || 'Deposit'} deposit approved${tx.senderTag ? ` · from ${tx.senderTag}` : ''}${note ? ` · ${note}` : ''}`;
    owner.balance = Number(((owner.balance ?? 0) + tx.amount).toFixed(2));
    owner.updatedAt = new Date().toISOString();
    referralReward = creditReferralBonus(store, owner, tx.id, tx.amount);
    pushNotification(
      store,
      owner.id,
      'Deposit approved',
      `$${tx.amount.toFixed(2)} has been credited to your balance.`,
      'account'
    );
  } else {
    tx.status = 'Rejected';
    tx.description = `${tx.method || 'Deposit'} deposit rejected${note ? ` · ${note}` : ''}`;
    pushNotification(
      store,
      owner.id,
      'Deposit rejected',
      `$${tx.amount.toFixed(2)} deposit was rejected${note ? `: ${note}` : '.'}`,
      'account'
    );
  }

  saveStore(store);
  res.json({
    deposit: {
      ...tx,
      username: owner.username,
      userEmail: owner.email,
    },
    referralRewardCredited: Boolean(referralReward),
  });
});

// Admin: Redeem Codes CRUD
apiRouter.get('/admin/redeem-codes', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const codes = [...store.redeemCodes].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  res.json({ codes });
});

apiRouter.post('/admin/redeem-codes', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const code = sanitizeText(body.code, 40).toUpperCase();
  const label = sanitizeText(body.label, 80) || 'Promo Credit';
  const amountRaw = Number(body.amount);
  const maxUsesRaw = Math.floor(Number(body.maxUses ?? 1));
  const expiresAt =
    typeof body.expiresAt === 'string' && body.expiresAt.trim()
      ? new Date(body.expiresAt.trim()).toISOString()
      : null;

  if (!code || !/^[A-Z0-9_-]{3,40}$/.test(code)) {
    res.status(400).json({ error: 'Code must be 3–40 letters, numbers, dashes, or underscores.' });
    return;
  }
  if (!Number.isFinite(amountRaw) || amountRaw <= 0 || amountRaw > 10_000) {
    res.status(400).json({ error: 'Enter a credit amount between $0.01 and $10,000.00.' });
    return;
  }
  if (!Number.isInteger(maxUsesRaw) || maxUsesRaw < 1 || maxUsesRaw > 100_000) {
    res.status(400).json({ error: 'Max uses must be a whole number of at least 1.' });
    return;
  }
  if (expiresAt && Number.isNaN(Date.parse(expiresAt))) {
    res.status(400).json({ error: 'Invalid expiration date.' });
    return;
  }

  const store = loadStore();
  if (store.redeemCodes.some((entry) => entry.code.toUpperCase() === code)) {
    res.status(409).json({ error: 'A redeem code with that name already exists.' });
    return;
  }

  const record: RedeemCodeRecord = {
    id: crypto.randomUUID(),
    code,
    amount: Number(amountRaw.toFixed(2)),
    label,
    maxUses: maxUsesRaw,
    usedCount: 0,
    redeemedBy: [],
    disabled: false,
    expiresAt,
    createdBy: req.authUser!.id,
    createdAt: new Date().toISOString(),
  };

  store.redeemCodes.unshift(record);
  saveStore(store);
  res.status(201).json({ code: record });
});

apiRouter.patch('/admin/redeem-codes/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const codeId = String(req.params.id || '').trim();
  const body = (req.body ?? {}) as { disabled?: unknown };
  const store = loadStore();
  const record = store.redeemCodes.find((c) => c.id === codeId);
  if (!record) {
    res.status(404).json({ error: 'Redeem code not found.' });
    return;
  }
  if (typeof body.disabled === 'boolean') {
    record.disabled = body.disabled;
  }
  saveStore(store);
  res.json({ code: record });
});

apiRouter.delete('/admin/redeem-codes/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const codeId = String(req.params.id || '').trim();
  const store = loadStore();
  const prev = store.redeemCodes.length;
  store.redeemCodes = store.redeemCodes.filter((c) => c.id !== codeId);
  if (store.redeemCodes.length === prev) {
    res.status(404).json({ error: 'Redeem code not found.' });
    return;
  }
  saveStore(store);
  res.json({ ok: true });
});

// Admin: Log products & coupons listings and coupon management
apiRouter.get('/admin/log-products', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const products = [...store.logProducts]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map(toAdminLogProduct);
  res.json({ products });
});

apiRouter.get('/admin/log-coupons', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const coupons = [...store.logCoupons].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  res.json({ coupons });
});

apiRouter.patch('/admin/log-coupons/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const couponId = String(req.params.id || '').trim();
  const body = (req.body ?? {}) as { active?: unknown };
  const store = loadStore();
  const coupon = store.logCoupons.find((c) => c.id === couponId);
  if (!coupon) {
    res.status(404).json({ error: 'Coupon not found.' });
    return;
  }
  if (typeof body.active === 'boolean') {
    coupon.active = body.active;
  }
  saveStore(store);
  res.json({ coupon });
});

apiRouter.delete('/admin/log-coupons/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const couponId = String(req.params.id || '').trim();
  const store = loadStore();
  const prev = store.logCoupons.length;
  store.logCoupons = store.logCoupons.filter((c) => c.id !== couponId);
  if (store.logCoupons.length === prev) {
    res.status(404).json({ error: 'Coupon not found.' });
    return;
  }
  saveStore(store);
  res.json({ ok: true });
});

// Admin: All Support Tickets
apiRouter.get('/admin/tickets', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const userMap = new Map(store.users.map((u) => [u.id, u]));
  const tickets = [...store.tickets]
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt))
    .map((ticket) => {
      const owner = userMap.get(ticket.userId);
      return {
        ...normalizeTicketForResponse(ticket),
        username: owner?.username ?? 'unknown',
        userEmail: owner?.email ?? null,
      };
    });
  res.json({ tickets });
});

// Admin: Users & Deletion Requests
apiRouter.get('/admin/users', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const users = [...store.users]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      role: u.role === 'admin' ? 'admin' : 'user',
      balance: Number((u.balance ?? 0).toFixed(2)),
      twoFactorEnabled: Boolean(u.twoFactorEnabled),
      telegramHandle: u.telegramHandle ?? null,
      deletionRequestedAt: u.deletionRequestedAt ?? null,
      deletionReason: u.deletionReason ?? null,
      deletedAt: u.deletedAt ?? null,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      ordersCount: store.orders.filter((o) => o.userId === u.id).length,
      openTicketsCount: store.tickets.filter((t) => t.userId === u.id && t.status === 'Open').length,
    }));
  res.json({ users });
});

apiRouter.post('/admin/users/:id/balance', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const targetUserId = String(req.params.id || '').trim();
  const body = (req.body ?? {}) as { delta?: unknown; reason?: unknown };
  const deltaRaw = Number(body.delta);
  const reason = sanitizeText(body.reason, 120) || 'Admin balance adjustment';

  if (!Number.isFinite(deltaRaw) || deltaRaw === 0 || Math.abs(deltaRaw) > 100_000) {
    res.status(400).json({ error: 'Enter a non-zero adjustment between -$100,000 and $100,000.' });
    return;
  }

  const store = loadStore();
  const target = store.users.find((u) => u.id === targetUserId);
  if (!target || target.deletedAt) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const delta = Number(deltaRaw.toFixed(2));
  const nextBalance = Number(((target.balance ?? 0) + delta).toFixed(2));
  if (nextBalance < 0) {
    res.status(400).json({ error: 'Adjustment would result in a negative balance.' });
    return;
  }

  target.balance = nextBalance;
  target.updatedAt = new Date().toISOString();

  store.transactions.unshift({
    id: crypto.randomUUID(),
    userId: target.id,
    type: 'deposit',
    amount: delta,
    description: reason,
    status: 'Completed',
    method: 'Admin adjustment',
    referenceId: `ADJ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    createdAt: target.updatedAt,
  });

  pushNotification(
    store,
    target.id,
    'Balance updated',
    `${delta >= 0 ? '+' : '-'}$${Math.abs(delta).toFixed(2)} (${reason}).`,
    'account'
  );
  saveStore(store);

  res.json({
    balance: target.balance,
    user: toPublicUser(target, store),
  });
});

apiRouter.patch('/admin/users/:id/role', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const targetUserId = String(req.params.id || '').trim();
  const body = (req.body ?? {}) as { role?: unknown };
  const nextRole = body.role === 'admin' ? 'admin' : body.role === 'user' ? 'user' : null;
  if (!nextRole) {
    res.status(400).json({ error: 'Role must be user or admin.' });
    return;
  }

  const store = loadStore();
  const target = store.users.find((u) => u.id === targetUserId);
  if (!target || target.deletedAt) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (target.id === req.authUser!.id && nextRole !== 'admin') {
    res.status(400).json({ error: 'You cannot remove your own admin access.' });
    return;
  }

  if (target.role === 'admin' && nextRole !== 'admin') {
    const activeAdmins = store.users.filter((u) => !u.deletedAt && u.role === 'admin').length;
    if (activeAdmins <= 1) {
      res.status(400).json({ error: 'At least one active admin account is required.' });
      return;
    }
  }

  target.role = nextRole;
  target.updatedAt = new Date().toISOString();
  saveStore(store);
  res.json({ ok: true, role: nextRole });
});

// Site settings (readable by signed-in users for nav visibility, payment tags, fees & minimums)
apiRouter.get('/site-settings', requireAuth, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  res.json({ settings: getSiteSettings(store) });
});

apiRouter.get('/admin/settings', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res) => {
  const store = loadStore();
  res.json({ settings: getSiteSettings(store) });
});

apiRouter.patch('/admin/settings', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const store = loadStore();
  const current = getSiteSettings(store);
  const body = (req.body ?? {}) as Record<string, unknown>;

  const next: SiteSettings = {
    pages: { ...current.pages },
    payments: {
      cashapp: { ...current.payments.cashapp },
      chime: { ...current.payments.chime },
      paypal: { ...current.payments.paypal },
      crypto: { ...current.payments.crypto },
    },
    feesAndLimits: { ...current.feesAndLimits },
    updatedAt: new Date().toISOString(),
  };

  if (body.pages && typeof body.pages === 'object') {
    const p = body.pages as Record<string, unknown>;
    const pageKeys: Array<keyof SiteSettings['pages']> = [
      'add_funds',
      'deposit_history',
      'referrals',
      'redeem',
      'binder',
      'singles',
      'bulk',
      'single_orders',
      'bulk_orders',
      'box_orders',
      'create_ticket',
      'my_tickets',
    ];
    for (const key of pageKeys) {
      if (typeof p[key] === 'boolean') {
        next.pages[key] = p[key] as boolean;
      }
    }
  }

  if (body.payments && typeof body.payments === 'object') {
    const pay = body.payments as Record<string, unknown>;
    for (const manualKey of ['cashapp', 'chime', 'paypal'] as const) {
      const entry = pay[manualKey];
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      if (typeof obj.enabled === 'boolean') {
        next.payments[manualKey].enabled = obj.enabled;
      }
      if (typeof obj.tag === 'string') {
        const cleaned = sanitizeText(obj.tag, 120);
        if (!cleaned) {
          res.status(400).json({ error: `Payment tag for ${manualKey} cannot be empty.` });
          return;
        }
        next.payments[manualKey].tag = cleaned;
      }
    }

    if (pay.crypto && typeof pay.crypto === 'object') {
      const c = pay.crypto as Record<string, unknown>;
      if (typeof c.enabled === 'boolean') {
        next.payments.crypto.enabled = c.enabled;
      }
      for (const addrKey of ['btcAddress', 'ltcAddress', 'ethAddress', 'usdtAddress'] as const) {
        if (typeof c[addrKey] === 'string') {
          const cleaned = sanitizeText(c[addrKey], 140);
          if (!cleaned) {
            res.status(400).json({ error: 'Crypto deposit addresses cannot be empty.' });
            return;
          }
          next.payments.crypto[addrKey] = cleaned;
        }
      }
    }
  }

  if (body.feesAndLimits && typeof body.feesAndLimits === 'object') {
    const f = body.feesAndLimits as Record<string, unknown>;
    const readBounded = (val: unknown, label: string, min: number, max: number): number | null => {
      const n = Number(val);
      if (!Number.isFinite(n) || n < min || n > max) {
        res.status(400).json({ error: `${label} must be between ${min} and ${max}.` });
        return null;
      }
      return Number(n.toFixed(2));
    };

    if (f.minDepositUsd !== undefined) {
      const v = readBounded(f.minDepositUsd, 'Minimum deposit', 0.01, 100_000);
      if (v === null) return;
      next.feesAndLimits.minDepositUsd = v;
    }
    if (f.maxDepositUsd !== undefined) {
      const v = readBounded(f.maxDepositUsd, 'Maximum deposit', 1, 1_000_000);
      if (v === null) return;
      next.feesAndLimits.maxDepositUsd = v;
    }
    if (next.feesAndLimits.minDepositUsd > next.feesAndLimits.maxDepositUsd) {
      res.status(400).json({ error: 'Minimum deposit cannot exceed maximum deposit.' });
      return;
    }
    if (f.btcMinDepositUsd !== undefined) {
      const v = readBounded(
        f.btcMinDepositUsd,
        'BTC minimum deposit',
        0,
        next.feesAndLimits.maxDepositUsd
      );
      if (v === null) return;
      next.feesAndLimits.btcMinDepositUsd = v;
    }
    if (f.cryptoFeePercent !== undefined) {
      const v = readBounded(f.cryptoFeePercent, 'Crypto fee %', 0, 50);
      if (v === null) return;
      next.feesAndLimits.cryptoFeePercent = v;
    }
    if (f.manualDepositFeePercent !== undefined) {
      const v = readBounded(f.manualDepositFeePercent, 'Manual deposit fee %', 0, 50);
      if (v === null) return;
      next.feesAndLimits.manualDepositFeePercent = v;
    }
    if (f.referralMinDepositUsd !== undefined) {
      const v = readBounded(f.referralMinDepositUsd, 'Referral qualifying deposit', 0, 1_000_000);
      if (v === null) return;
      next.feesAndLimits.referralMinDepositUsd = v;
    }
    if (f.referralCommissionPercent !== undefined) {
      const v = readBounded(f.referralCommissionPercent, 'Referral commission %', 0, 50);
      if (v === null) return;
      next.feesAndLimits.referralCommissionPercent = v;
    }
  }

  store.siteSettings = next;
  saveStore(store);
  res.json({ settings: next });
});

apiRouter.post(
  '/admin/users/:id/deletion-review',
  requireAuth,
  requireAdmin,
  (req: AuthenticatedRequest, res) => {
    const targetUserId = String(req.params.id || '').trim();
    const body = (req.body ?? {}) as { action?: unknown };
    const action = body.action === 'approve' ? 'approve' : body.action === 'dismiss' ? 'dismiss' : null;
    if (!action) {
      res.status(400).json({ error: 'Specify approve or dismiss.' });
      return;
    }

    const store = loadStore();
    const target = store.users.find((u) => u.id === targetUserId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (action === 'approve' && target.id === req.authUser!.id) {
      res.status(400).json({ error: 'You cannot approve deletion of your own active admin account.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (action === 'approve') {
      target.deletedAt = nowIso;
      target.deletionRequestedAt = null;
      target.updatedAt = nowIso;
      target.role = 'user';
      // Revoke every active session for this account
      store.sessions = store.sessions.filter((s) => s.userId !== target.id);
    } else {
      target.deletionRequestedAt = null;
      target.deletionReason = null;
      target.updatedAt = nowIso;
      pushNotification(
        store,
        target.id,
        'Deletion request dismissed',
        'Your account deletion request was dismissed and your account remains active.',
        'account'
      );
    }

    saveStore(store);
    res.json({ ok: true, deletedAt: target.deletedAt ?? null });
  }
);


