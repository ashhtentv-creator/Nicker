import crypto from 'crypto';

export type SupportedCryptoCoin = 'BTC' | 'LTC' | 'ETH' | 'USDT';

export const NOWPAYMENTS_CURRENCY_MAP: Record<
  SupportedCryptoCoin,
  { payCurrency: string; name: string; network: string; decimals: number; uriScheme: string }
> = {
  BTC: {
    payCurrency: 'btc',
    name: 'Bitcoin',
    network: 'btc',
    decimals: 8,
    uriScheme: 'bitcoin',
  },
  LTC: {
    payCurrency: 'ltc',
    name: 'Litecoin',
    network: 'ltc',
    decimals: 6,
    uriScheme: 'litecoin',
  },
  ETH: {
    payCurrency: 'eth',
    name: 'Ethereum',
    network: 'erc20',
    decimals: 6,
    uriScheme: 'ethereum',
  },
  USDT: {
    payCurrency: 'usdttrc20',
    name: 'Tether',
    network: 'trc20',
    decimals: 2,
    uriScheme: 'tether',
  },
};

export interface NowPaymentsConfig {
  configured: boolean;
  ipnConfigured: boolean;
  sandbox: boolean;
  baseUrl: string;
  apiKey: string;
  ipnSecret: string;
  callbackUrl: string | null;
}

export function getNowPaymentsConfig(): NowPaymentsConfig {
  const apiKey = (process.env.NOWPAYMENTS_API_KEY ?? '').trim();
  const ipnSecret = (process.env.NOWPAYMENTS_IPN_SECRET ?? '').trim();
  const sandbox = String(process.env.NOWPAYMENTS_SANDBOX ?? '').trim().toLowerCase() === 'true';
  const baseUrl = sandbox
    ? 'https://api-sandbox.nowpayments.io/v1'
    : 'https://api.nowpayments.io/v1';

  const rawAppUrl = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '');
  const isValidPublicUrl =
    rawAppUrl.startsWith('https://') || rawAppUrl.startsWith('http://');
  const callbackUrl = isValidPublicUrl ? `${rawAppUrl}/api/payments/nowpayments/ipn` : null;

  return {
    configured: apiKey.length > 0,
    ipnConfigured: ipnSecret.length > 0,
    sandbox,
    baseUrl,
    apiKey,
    ipnSecret,
    callbackUrl,
  };
}

export interface NowPaymentsCreateResponse {
  payment_id: string | number;
  payment_status: string;
  pay_address: string;
  price_amount: number;
  price_currency: string;
  pay_amount: number;
  pay_currency: string;
  order_id?: string;
  expiration_estimate_date?: string;
  network?: string;
  actually_paid?: number;
}

export interface NowPaymentsStatusResponse {
  payment_id: string | number;
  payment_status: string;
  pay_address?: string;
  price_amount?: number;
  price_currency?: string;
  pay_amount?: number;
  actually_paid?: number;
  pay_currency?: string;
  order_id?: string;
  updated_at?: string;
}

function extractApiError(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
    if (typeof obj.error === 'string' && obj.error.trim()) {
      return obj.error.trim();
    }
  }
  return fallback;
}

export async function createNowPayment(params: {
  priceAmountUsd: number;
  payCurrency: string;
  orderId: string;
  orderDescription: string;
}): Promise<NowPaymentsCreateResponse> {
  const cfg = getNowPaymentsConfig();
  if (!cfg.configured) {
    throw new Error('NOWPayments API key is not configured.');
  }

  const body: Record<string, unknown> = {
    price_amount: params.priceAmountUsd,
    price_currency: 'usd',
    pay_currency: params.payCurrency,
    order_id: params.orderId,
    order_description: params.orderDescription,
    is_fee_paid_by_user: false,
  };
  if (cfg.callbackUrl && cfg.ipnConfigured) {
    body.ipn_callback_url = cfg.callbackUrl;
  }

  const response = await fetch(`${cfg.baseUrl}/payment`, {
    method: 'POST',
    headers: {
      'x-api-key': cfg.apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => null)) as unknown;
  if (!response.ok || !data || typeof data !== 'object') {
    throw new Error(extractApiError(data, `NOWPayments request failed (${response.status}).`));
  }

  const result = data as Partial<NowPaymentsCreateResponse>;
  if (
    result.payment_id === undefined ||
    !result.pay_address ||
    typeof result.pay_amount !== 'number'
  ) {
    throw new Error('NOWPayments returned an incomplete payment response.');
  }

  return result as NowPaymentsCreateResponse;
}

export async function getNowPaymentStatus(
  paymentId: string
): Promise<NowPaymentsStatusResponse> {
  const cfg = getNowPaymentsConfig();
  if (!cfg.configured) {
    throw new Error('NOWPayments API key is not configured.');
  }

  const response = await fetch(
    `${cfg.baseUrl}/payment/${encodeURIComponent(paymentId)}`,
    {
      method: 'GET',
      headers: {
        'x-api-key': cfg.apiKey,
      },
    }
  );

  const data = (await response.json().catch(() => null)) as unknown;
  if (!response.ok || !data || typeof data !== 'object') {
    throw new Error(extractApiError(data, `NOWPayments status check failed (${response.status}).`));
  }

  return data as NowPaymentsStatusResponse;
}

function sortKeysRecursively(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysRecursively);
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = sortKeysRecursively(obj[key]);
    }
    return sorted;
  }
  return value;
}

export function verifyNowPaymentsSignature(
  payload: unknown,
  signatureHeader: string | undefined,
  ipnSecret: string
): boolean {
  if (!ipnSecret || !signatureHeader) {
    return false;
  }
  const normalizedSig = signatureHeader.trim().toLowerCase();
  if (!/^[a-f0-9]{128}$/.test(normalizedSig)) {
    return false;
  }
  try {
    const sortedJson = JSON.stringify(sortKeysRecursively(payload));
    const expectedHex = crypto
      .createHmac('sha512', ipnSecret)
      .update(sortedJson)
      .digest('hex');
    const actualBuf = Buffer.from(normalizedSig, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function isConfirmedNowPaymentStatus(status: string): boolean {
  const s = status.toLowerCase();
  return s === 'confirmed' || s === 'sending' || s === 'finished';
}

export function isTerminalFailedNowPaymentStatus(status: string): boolean {
  const s = status.toLowerCase();
  return s === 'failed' || s === 'refunded' || s === 'expired';
}
