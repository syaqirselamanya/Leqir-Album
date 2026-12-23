import type { PaymentGatewayId, PaymentGatewayStatus } from '../src/types/commerce';
import {
  buildToyyibPayCreateBillForm,
  verifyBillplzXSignature,
  verifyToyyibPayServerTransactions,
  type ToyyibPayTransactionRow,
} from '../src/features/commerce/paymentSignatures';

function getAppBaseUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  return `http://localhost:${process.env.PORT || 3000}`;
}

export function getToyyibPayConfig() {
  const secretKey = process.env.TOYYIBPAY_SECRET_KEY?.trim() || '';
  const categoryCode = process.env.TOYYIBPAY_CATEGORY_CODE?.trim() || '';
  const env: 'sandbox' | 'production' =
    process.env.TOYYIBPAY_ENV?.trim().toLowerCase() === 'production' ? 'production' : 'sandbox';
  const baseUrl = env === 'production' ? 'https://toyyibpay.com' : 'https://dev.toyyibpay.com';
  const missing: string[] = [];
  if (!secretKey || secretKey === 'MY_TOYYIBPAY_SECRET_KEY') missing.push('TOYYIBPAY_SECRET_KEY');
  if (!categoryCode || categoryCode === 'MY_TOYYIBPAY_CATEGORY_CODE') missing.push('TOYYIBPAY_CATEGORY_CODE');
  return {
    configured: missing.length === 0,
    secretKey,
    categoryCode,
    env,
    baseUrl,
    missing,
  };
}

export function getBillplzConfig() {
  const apiKey = process.env.BILLPLZ_API_KEY?.trim() || '';
  const collectionId = process.env.BILLPLZ_COLLECTION_ID?.trim() || '';
  const xSignatureKey = process.env.BILLPLZ_X_SIGNATURE_KEY?.trim() || '';
  const env: 'sandbox' | 'production' =
    process.env.BILLPLZ_ENV?.trim().toLowerCase() === 'production' ? 'production' : 'sandbox';
  const baseUrl =
    env === 'production'
      ? 'https://www.billplz.com/api/v3'
      : 'https://www.billplz-sandbox.com/api/v3';
  const missing: string[] = [];
  if (!apiKey || apiKey === 'MY_BILLPLZ_API_KEY') missing.push('BILLPLZ_API_KEY');
  if (!collectionId || collectionId === 'MY_BILLPLZ_COLLECTION_ID') missing.push('BILLPLZ_COLLECTION_ID');
  if (!xSignatureKey || xSignatureKey === 'MY_BILLPLZ_X_SIGNATURE_KEY') missing.push('BILLPLZ_X_SIGNATURE_KEY');
  return {
    configured: missing.length === 0,
    apiKey,
    collectionId,
    xSignatureKey,
    env,
    baseUrl,
    missing,
  };
}

/**
 * Returns honest live gateway readiness statuses.
 * When Payment Gateway HOLD mode is active, gateways cleanly report `on_hold`
 * and do NOT require ToyyibPay or Billplz credentials.
 */
export function getPaymentGatewayStatuses(mode: 'hold' | 'live' = 'hold'): PaymentGatewayStatus[] {
  if (mode === 'hold') {
    return [
      {
        id: 'toyyibpay',
        label: 'ToyyibPay (Malaysia FPX & Cards)',
        region: 'Malaysia (MYR)',
        supportedMethods: ['FPX Online Banking', 'Visa / Mastercard'],
        configured: false,
        environment: 'on_hold',
        status: 'on_hold',
        missingEnvVars: [],
        setupInstructions:
          'Payment gateway integration is currently ON HOLD by Owner System Settings. No credentials are required while on hold.',
      },
      {
        id: 'billplz',
        label: 'Billplz (Malaysia FPX)',
        region: 'Malaysia (MYR)',
        supportedMethods: ['FPX Online Banking', 'DuitNow / E-Wallet'],
        configured: false,
        environment: 'on_hold',
        status: 'on_hold',
        missingEnvVars: [],
        setupInstructions:
          'Payment gateway integration is currently ON HOLD by Owner System Settings. No credentials are required while on hold.',
      },
    ];
  }

  const toyyib = getToyyibPayConfig();
  const billplz = getBillplzConfig();
  return [
    {
      id: 'toyyibpay',
      label: 'ToyyibPay (Malaysia FPX & Cards)',
      region: 'Malaysia (MYR)',
      supportedMethods: ['FPX Online Banking', 'Visa / Mastercard'],
      configured: toyyib.configured,
      environment: toyyib.configured ? toyyib.env : 'unconfigured',
      status: toyyib.configured ? 'ready' : 'awaiting_credentials',
      missingEnvVars: toyyib.missing,
      setupInstructions:
        'Add TOYYIBPAY_SECRET_KEY, TOYYIBPAY_CATEGORY_CODE, and TOYYIBPAY_ENV (sandbox or production) in server Secrets to enable live ToyyibPay FPX & Card checkout.',
    },
    {
      id: 'billplz',
      label: 'Billplz (Malaysia FPX)',
      region: 'Malaysia (MYR)',
      supportedMethods: ['FPX Online Banking', 'DuitNow / E-Wallet'],
      configured: billplz.configured,
      environment: billplz.configured ? billplz.env : 'unconfigured',
      status: billplz.configured ? 'ready' : 'awaiting_credentials',
      missingEnvVars: billplz.missing,
      setupInstructions:
        'Add BILLPLZ_API_KEY, BILLPLZ_COLLECTION_ID, BILLPLZ_X_SIGNATURE_KEY, and BILLPLZ_ENV (sandbox or production) in server Secrets to enable live Billplz checkout with HMAC-SHA256 webhook verification.',
    },
  ];
}

export class PaymentGatewayError extends Error {
  code: string;
  httpStatus: number;

  constructor(code: string, httpStatus: number, message: string) {
    super(message);
    this.name = 'PaymentGatewayError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface CreatedGatewayBill {
  gateway: PaymentGatewayId;
  billCode: string;
  paymentUrl: string;
}

/**
 * Creates a real server-side bill on ToyyibPay or Billplz.
 * Never simulates a payment when credentials are missing.
 */
export async function createRealGatewayCheckoutBill(params: {
  gateway: PaymentGatewayId;
  transactionId: string;
  title: string;
  description: string;
  amountSen: number;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
}): Promise<CreatedGatewayBill> {
  const appBase = getAppBaseUrl();

  if (params.gateway === 'toyyibpay') {
    const cfg = getToyyibPayConfig();
    if (!cfg.configured) {
      throw new PaymentGatewayError(
        'GATEWAY_NOT_CONFIGURED',
        503,
        `ToyyibPay is awaiting live server credentials (${cfg.missing.join(', ')}). Configure these environment variables on the server to process real MYR payments.`
      );
    }

    const returnUrl = `${appBase}/dashboard/billing?tx=${encodeURIComponent(params.transactionId)}&gateway=toyyibpay`;
    const callbackUrl = `${appBase}/api/payments/webhooks/toyyibpay`;

    const form = buildToyyibPayCreateBillForm({
      userSecretKey: cfg.secretKey,
      categoryCode: cfg.categoryCode,
      billName: params.title,
      billDescription: params.description,
      amountSen: params.amountSen,
      returnUrl,
      callbackUrl,
      externalReferenceNo: params.transactionId,
      customerName: params.customerName,
      customerEmail: params.customerEmail,
      customerPhone: params.customerPhone,
    });

    const response = await fetch(`${cfg.baseUrl}/index.php/api/createBill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });

    const rawText = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new PaymentGatewayError(
        'GATEWAY_UPSTREAM_ERROR',
        502,
        `ToyyibPay returned an unexpected response (HTTP ${response.status}).`
      );
    }

    const billCode =
      Array.isArray(parsed) && parsed[0] && typeof parsed[0].BillCode === 'string'
        ? parsed[0].BillCode.trim()
        : '';

    if (!response.ok || !billCode) {
      throw new PaymentGatewayError(
        'GATEWAY_CREATE_BILL_FAILED',
        502,
        'ToyyibPay could not create the payment bill. Verify your category code and secret key.'
      );
    }

    return {
      gateway: 'toyyibpay',
      billCode,
      paymentUrl: `${cfg.baseUrl}/${billCode}`,
    };
  }

  if (params.gateway === 'billplz') {
    const cfg = getBillplzConfig();
    if (!cfg.configured) {
      throw new PaymentGatewayError(
        'GATEWAY_NOT_CONFIGURED',
        503,
        `Billplz is awaiting live server credentials (${cfg.missing.join(', ')}). Configure these environment variables on the server to process real MYR payments.`
      );
    }

    const redirectUrl = `${appBase}/dashboard/billing?tx=${encodeURIComponent(params.transactionId)}&gateway=billplz`;
    const callbackUrl = `${appBase}/api/payments/webhooks/billplz`;
    const basicAuth = Buffer.from(`${cfg.apiKey}:`, 'utf8').toString('base64');

    const response = await fetch(`${cfg.baseUrl}/bills`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        collection_id: cfg.collectionId,
        email: params.customerEmail,
        name: params.customerName || 'LEQIR Customer',
        amount: Math.max(100, Math.round(params.amountSen)),
        callback_url: callbackUrl,
        redirect_url: redirectUrl,
        description: params.description.slice(0, 200),
        reference_1_label: 'Transaction ID',
        reference_1: params.transactionId,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      error?: { message?: string | string[] };
    };

    if (!response.ok || !data.id || !data.url) {
      const msg = Array.isArray(data.error?.message)
        ? data.error?.message.join(', ')
        : data.error?.message || `Billplz bill creation failed (HTTP ${response.status}).`;
      throw new PaymentGatewayError('GATEWAY_CREATE_BILL_FAILED', 502, msg);
    }

    return {
      gateway: 'billplz',
      billCode: data.id,
      paymentUrl: data.url,
    };
  }

  throw new PaymentGatewayError(
    'UNSUPPORTED_GATEWAY',
    400,
    `Payment gateway "${params.gateway}" is not enabled on this server.`
  );
}

/**
 * Server-to-server verification of a payment directly with ToyyibPay or Billplz.
 * Never trusts client redirect parameters!
 */
export async function verifyPaymentDirectlyWithGateway(params: {
  gateway: PaymentGatewayId;
  billCode: string;
  expectedTransactionId: string;
  expectedAmountSen: number;
}): Promise<{
  verified: boolean;
  status: 'verified' | 'pending' | 'failed';
  gatewayRef: string | null;
  reason: string;
}> {
  if (params.gateway === 'toyyibpay') {
    const cfg = getToyyibPayConfig();
    if (!cfg.configured) {
      throw new PaymentGatewayError(
        'GATEWAY_NOT_CONFIGURED',
        503,
        'ToyyibPay credentials are not configured on the server.'
      );
    }

    const form = new URLSearchParams();
    form.set('billCode', params.billCode);
    const response = await fetch(`${cfg.baseUrl}/index.php/api/getBillTransactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });

    if (!response.ok) {
      throw new PaymentGatewayError(
        'GATEWAY_VERIFY_FAILED',
        502,
        `ToyyibPay verification endpoint returned HTTP ${response.status}.`
      );
    }

    const rows = (await response.json().catch(() => [])) as ToyyibPayTransactionRow[];
    return verifyToyyibPayServerTransactions({
      rows,
      expectedExternalRef: params.expectedTransactionId,
      expectedAmountSen: params.expectedAmountSen,
    });
  }

  if (params.gateway === 'billplz') {
    const cfg = getBillplzConfig();
    if (!cfg.configured) {
      throw new PaymentGatewayError(
        'GATEWAY_NOT_CONFIGURED',
        503,
        'Billplz credentials are not configured on the server.'
      );
    }

    const basicAuth = Buffer.from(`${cfg.apiKey}:`, 'utf8').toString('base64');
    const response = await fetch(`${cfg.baseUrl}/bills/${encodeURIComponent(params.billCode)}`, {
      headers: { Authorization: `Basic ${basicAuth}` },
    });

    if (!response.ok) {
      throw new PaymentGatewayError(
        'GATEWAY_VERIFY_FAILED',
        502,
        `Billplz verification endpoint returned HTTP ${response.status}.`
      );
    }

    const bill = (await response.json()) as {
      id?: string;
      paid?: boolean;
      state?: string;
      paid_amount?: number;
      amount?: number;
      reference_1?: string;
    };

    if (bill.paid === true && bill.state === 'paid') {
      const paidSen = Number(bill.paid_amount ?? bill.amount ?? 0);
      if (paidSen !== params.expectedAmountSen) {
        return {
          verified: false,
          status: 'failed',
          gatewayRef: bill.id ?? null,
          reason: `Amount mismatch: expected ${params.expectedAmountSen} sen, Billplz reported ${paidSen} sen.`,
        };
      }
      return {
        verified: true,
        status: 'verified',
        gatewayRef: bill.id ?? null,
        reason: 'Payment verified directly with Billplz API.',
      };
    }

    if (bill.state === 'deleted') {
      return {
        verified: false,
        status: 'failed',
        gatewayRef: bill.id ?? null,
        reason: 'Billplz bill was cancelled or expired.',
      };
    }

    return {
      verified: false,
      status: 'pending',
      gatewayRef: bill.id ?? null,
      reason: 'Payment is still awaiting completion on Billplz.',
    };
  }

  throw new PaymentGatewayError('UNSUPPORTED_GATEWAY', 400, 'Unsupported payment gateway.');
}

export function verifyIncomingBillplzWebhook(
  payload: Record<string, unknown>
): { valid: boolean; reason: string } {
  const cfg = getBillplzConfig();
  if (!cfg.configured) {
    return { valid: false, reason: 'Billplz X-Signature key is not configured on the server.' };
  }
  const provided = typeof payload.x_signature === 'string' ? payload.x_signature : '';
  if (!provided) {
    return { valid: false, reason: 'Missing Billplz x_signature.' };
  }
  const ok = verifyBillplzXSignature(payload, provided, cfg.xSignatureKey);
  return ok
    ? { valid: true, reason: 'Valid Billplz X-Signature.' }
    : { valid: false, reason: 'Invalid Billplz X-Signature HMAC digest.' };
}
