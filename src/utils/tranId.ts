import { randomBytes } from "node:crypto";

/**
 * Transaction id sent to SSLCommerz (max 30 chars): "KH" + base-36 time + 16 random hex chars,
 * e.g. KHMJ3Z9QK8A1B2C3D4E5F60718 (26 chars). The random part (64 bits) makes ids unguessable,
 * which matters because the public payment callbacks are addressed by tran_id.
 * Uniqueness is also enforced by the `uniq_order_tran_id` index.
 */
export function generateTranId(now: Date = new Date()): string {
  return `KH${now.getTime().toString(36).toUpperCase()}${randomBytes(8).toString("hex").toUpperCase()}`;
}

/** Shape check for ids arriving from callbacks or URLs (ours, or seed ids like SEED-…). */
export const TRAN_ID_PATTERN = /^[A-Za-z0-9_-]{1,30}$/;
