import crypto from 'node:crypto';
import type { PaymentStatus } from '../../types/commerce';

export function rmToSen(rm: number): number {
  if (!Number.isFinite(rm) || rm < 0) return 0;
  return Math.round(rm * 100);
}

export function senToRm(sen: number): number {
  if (!Number.isFinite(sen) || sen < 0) return 0;
  return Number((sen / 100).toFixed(2));
}

/**
 * Computes the official Billplz X-Signature HMAC-SHA256 digest over a webhook payload.
 * Per Billplz v3 specification:
 * 1. Exclude `x_signature` itself
 * 2. Format each field as `key + value` (empty string for null/undefined)
 * 3. Sort ascending (case-insensitive)
 * 4. Join with `|` and HMAC-SHA256 using the X-Signature Key
 */
export function computeBillplzXSignature(
  payload: Record<string, unknown>,
  xSignatureKey: string
): string {
  const entries: Array<[string, string]> = [];
  for (const [key, rawVal] of Object.entries(payload)) {
    if (key === 'x_signature') continue;
    const val = rawVal === null || rawVal === undefined ? '' : String(rawVal);
    entries.push([key, `${key}${val}`]);
  }
  entries.sort((a, b) => a[0].toLowerCase().localeCompare(b[0].toLowerCase()));
  const sourceString = entries.map(([, formatted]) => formatted).join('|');
  return crypto.createHmac('sha256', xSignatureKey).update(sourceString, 'utf8').digest('hex');
}

/**
 * Timing-safe verification of a Billplz webhook `x_signature`.
 */
export function verifyBillplzXSignature(
  payload: Record<string, unknown>,
  providedSignature: string,
  xSignatureKey: string
): boolean {
  if (!providedSignature || !xSignatureKey) return false;
  const expected = computeBillplzXSignature(payload, xSignatureKey);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(providedSignature.trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Builds form-encoded fields for ToyyibPay `POST /index.php/api/createBill`.
 */
export function buildToyyibPayCreateBillForm(params: {
  userSecretKey: string;
  categoryCode: string;
  billName: string;
  billDescription: string;
  amountSen: number;
  returnUrl: string;
  callbackUrl: string;
  externalReferenceNo: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
}): URLSearchParams {
  const form = new URLSearchParams();
  form.set('userSecretKey', params.userSecretKey);
  form.set('categoryCode', params.categoryCode);
  form.set('billName', params.billName.slice(0, 30));
  form.set('billDescription', params.billDescription.slice(0, 100));
  form.set('billPriceSetting', '1');
  form.set('billPayorInfo', '1');
  form.set('billAmount', String(Math.max(100, Math.round(params.amountSen))));
  form.set('billReturnUrl', params.returnUrl);
  form.set('billCallbackUrl', params.callbackUrl);
  form.set('billExternalReferenceNo', params.externalReferenceNo.slice(0, 64));
  form.set('billTo', (params.customerName || 'LEQIR Customer').slice(0, 60));
  form.set('billEmail', params.customerEmail.slice(0, 100));
  form.set('billPhone', (params.customerPhone || '0120000000').replace(/[^0-9+]/g, '').slice(0, 20));
  form.set('billPaymentChannel', '2'); // Both FPX & Credit/Debit Card
  return form;
}

export interface ToyyibPayTransactionRow {
  billpaymentStatus?: string;
  billpaymentAmount?: string;
  billExternalReferenceNo?: string;
  billpaymentInvoiceNo?: string;
  billCode?: string;
}

/**
 * Validates a server-to-server ToyyibPay `getBillTransactions` response against our expected
 * transaction reference and exact MYR amount before allowing subscription/pass activation.
 */
export function verifyToyyibPayServerTransactions(params: {
  rows: ToyyibPayTransactionRow[];
  expectedExternalRef: string;
  expectedAmountSen: number;
}): {
  verified: boolean;
  status: 'verified' | 'pending' | 'failed';
  gatewayRef: string | null;
  reason: string;
} {
  const { rows, expectedExternalRef, expectedAmountSen } = params;
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      verified: false,
      status: 'pending',
      gatewayRef: null,
      reason: 'No completed transaction found on ToyyibPay yet.',
    };
  }

  for (const row of rows) {
    const statusCode = String(row.billpaymentStatus ?? '').trim();
    const refMatch =
      !row.billExternalReferenceNo || row.billExternalReferenceNo.trim() === expectedExternalRef;
    const paidRm = parseFloat(String(row.billpaymentAmount ?? '0'));
    const paidSen = Math.round((Number.isFinite(paidRm) ? paidRm : 0) * 100);

    if (statusCode === '1') {
      if (!refMatch) {
        return {
          verified: false,
          status: 'failed',
          gatewayRef: row.billpaymentInvoiceNo ?? null,
          reason: 'ToyyibPay external reference mismatch.',
        };
      }
      if (paidSen !== expectedAmountSen) {
        return {
          verified: false,
          status: 'failed',
          gatewayRef: row.billpaymentInvoiceNo ?? null,
          reason: `Amount mismatch: expected ${expectedAmountSen} sen, gateway reported ${paidSen} sen.`,
        };
      }
      return {
        verified: true,
        status: 'verified',
        gatewayRef: row.billpaymentInvoiceNo ?? null,
        reason: 'Payment verified directly with ToyyibPay.',
      };
    }

    if (statusCode === '3') {
      return {
        verified: false,
        status: 'failed',
        gatewayRef: row.billpaymentInvoiceNo ?? null,
        reason: 'ToyyibPay reported payment failure.',
      };
    }
  }

  return {
    verified: false,
    status: 'pending',
    gatewayRef: null,
    reason: 'Payment is still pending confirmation at ToyyibPay.',
  };
}

/**
 * Enforces strict finite-state payment transitions so duplicate webhooks or replayed callbacks
 * can never re-grant entitlements or overwrite verified transactions.
 */
export function canTransitionTransactionStatus(from: PaymentStatus, to: PaymentStatus): boolean {
  if (from === to) return false;
  if (from === 'pending') {
    return to === 'verified' || to === 'failed' || to === 'cancelled';
  }
  if (from === 'verified') {
    return to === 'refunded';
  }
  return false;
}
