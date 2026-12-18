import mongoose, { type ClientSession } from "mongoose";
import type { TransactionStatus } from "../../constants/enums.js";
import { GatewayError, sslcommerz, type GatewayTransaction } from "../../lib/sslcommerz.js";
import { ApiError } from "../../utils/ApiError.js";
import { TRAN_ID_PATTERN } from "../../utils/tranId.js";
import { Batch } from "../batch/batch.model.js";
import { Order } from "../order/order.model.js";
import { Payment } from "./payment.model.js";

/**
 * SSLCommerz settlement (docs/PAYMENTS.md).
 *
 * Trust model: the success / fail / cancel / IPN callbacks are PUBLIC form posts. Their fields are hints,
 * never facts. A payment counts only after the Validation API confirms it and it matches the stored order
 * (tran_id, amount, currency, order id). Every state change is conditional, so repeated or racing callbacks
 * cannot apply twice:
 *  - one VALID payment per tranId (partial unique index) → stock is decremented at most once;
 *  - stock: findOneAndUpdate({ _id, status: "open", availableKg ≥ qty }, { $inc: -qty })  (Challenge 4);
 *  - the order moves only out of paymentStatus "unpaid" (settle) or status "pending" (fail / cancel);
 *  - payment record + stock + order change commit together in one transaction.
 */

/** What the buyer is told (the controller maps this to a client page). */
export type PaymentOutcome = "confirmed" | "sold_out" | "failed" | "cancelled" | "pending" | "unknown";
export type SettlementResult = { outcome: PaymentOutcome; tranId?: string };

type OrderSnapshot = {
  _id: mongoose.Types.ObjectId;
  batchId: mongoose.Types.ObjectId;
  tranId: string;
  quantityKg: number;
  /** Always set: computed by the order model on save. */
  totalAmount: number;
  status: string;
  paymentStatus: string;
  buyerEmail: string;
  operatorEmail: string;
  cropName: string;
};

const PAID_GATEWAY_STATUSES = new Set(["VALID", "VALIDATED"]);
/** Thrown inside a transaction when another request already settled the order; aborts it cleanly. */
class AlreadySettled extends Error {}

/** Callback fields are untrusted strings: trim, cap and default to "". */
const field = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const toPaisa = (amount: string | undefined) => Math.round(Number.parseFloat(amount ?? "") * 100);
const isDuplicateKey = (err: unknown) =>
  typeof err === "object" && err !== null && ((err as { code?: number }).code === 11000 || /E11000/.test(String((err as Error).message)));

async function inTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    // withTransaction retries transient errors (e.g. a write conflict with a racing callback).
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/** The buyer-facing outcome of an order as it is stored now. */
function outcomeOf(order: Pick<OrderSnapshot, "status" | "paymentStatus">): PaymentOutcome {
  if (order.paymentStatus === "paid") return "confirmed";
  if (order.paymentStatus === "refund_pending") return "sold_out";
  if (order.status === "pending") return "pending";
  return "failed"; // failed, or cancelled before payment (batch cancelled)
}

async function findOrder(tranId: string): Promise<OrderSnapshot | null> {
  if (!TRAN_ID_PATTERN.test(tranId)) return null;
  return Order.findOne({ tranId }).lean<OrderSnapshot>();
}

/** Why a Validation API answer cannot settle this order, or null when it can. */
export function validationProblem(order: OrderSnapshot, v: GatewayTransaction): string | null {
  if (!PAID_GATEWAY_STATUSES.has(v.status)) return `Gateway status is ${v.status || "missing"}`;
  if (v.tran_id !== order.tranId) return "Transaction id does not match the order";
  if ((v.currency_type || v.currency) !== "BDT") return "Currency is not BDT";
  const paid = toPaisa(v.amount);
  if (!Number.isFinite(paid) || paid !== Math.round((order.totalAmount ?? -1) * 100)) {
    return `Amount ${v.amount ?? "?"} does not match the order total ${order.totalAmount}`;
  }
  if (v.value_a && v.value_a !== String(order._id)) return "The payment belongs to a different order";
  return null;
}

/**
 * Settle a VALIDATED payment (one transaction):
 *  1. insert the VALID payment (unique per tranId → a duplicate callback fails here and changes nothing);
 *  2. Challenge 4: atomic conditional stock decrement;
 *  3. order → confirmed/paid, or cancelled/refund_pending if the stock was gone.
 */
async function settleValidPayment(order: OrderSnapshot, v: GatewayTransaction): Promise<SettlementResult> {
  try {
    const outcome = await inTransaction(async (session) => {
      await Payment.create(
        [
          {
            orderId: order._id,
            batchId: order.batchId,
            tranId: order.tranId,
            valId: v.val_id,
            amount: order.totalAmount,
            currency: "BDT",
            status: "VALID" as const,
            cardType: field(v.card_type, 100),
            cardIssuer: field(v.card_issuer, 100),
            bankTranId: field(v.bank_tran_id, 100),
            gatewayStatus: v.status,
            gatewayTranDate: field(v.tran_date, 40),
            riskLevel: field(v.risk_level, 10),
            buyerEmail: order.buyerEmail,
            operatorEmail: order.operatorEmail,
            cropName: order.cropName,
          },
        ],
        { session },
      );

      // Challenge 4: never read-subtract-save. The filter IS the stock check.
      const batch = await Batch.findOneAndUpdate(
        { _id: order.batchId, status: "open", availableKg: { $gte: order.quantityKg } },
        { $inc: { availableKg: -order.quantityKg } },
        { session, returnDocument: "after", projection: { _id: 1 } },
      );

      const next = batch
        ? { status: "confirmed", paymentStatus: "paid" }
        : { status: "cancelled", paymentStatus: "refund_pending" }; // paid, but sold out / batch closed
      const updated = await Order.findOneAndUpdate(
        { _id: order._id, paymentStatus: "unpaid" },
        { $set: next },
        { session, returnDocument: "after" },
      );
      if (!updated) throw new AlreadySettled();
      return batch ? ("confirmed" as const) : ("sold_out" as const);
    });
    return { outcome, tranId: order.tranId };
  } catch (err) {
    if (err instanceof AlreadySettled || isDuplicateKey(err)) {
      // Another callback (success / IPN / reconcile) got there first: report what it decided.
      const current = await Order.findById(order._id).lean<OrderSnapshot>();
      return { outcome: current ? outcomeOf(current) : "unknown", tranId: order.tranId };
    }
    throw err;
  }
}

type UnpaidInfo = { gatewayStatus: string; reason: string; bankTranId?: string; cardType?: string; valId?: string };

/**
 * A FAILED / CANCELLED attempt (one transaction): pending → failed (paymentStatus stays unpaid) plus one
 * FAILED / CANCELLED payment record. Only a PENDING order changes, so a repeated callback records nothing
 * and a paid order is never downgraded.
 */
async function recordUnpaidAttempt(order: OrderSnapshot, kind: Exclude<TransactionStatus, "VALID">, info: UnpaidInfo) {
  return inTransaction(async (session) => {
    const moved = await Order.findOneAndUpdate(
      { _id: order._id, status: "pending", paymentStatus: "unpaid" },
      { $set: { status: "failed" } },
      { session, returnDocument: "after" },
    );
    if (!moved) return false;
    await Payment.create(
      [
        {
          orderId: order._id,
          batchId: order.batchId,
          tranId: order.tranId,
          ...(info.valId ? { valId: info.valId } : {}),
          amount: order.totalAmount,
          currency: "BDT",
          status: kind,
          cardType: info.cardType ?? "",
          bankTranId: info.bankTranId ?? "",
          gatewayStatus: info.gatewayStatus,
          reason: info.reason,
          buyerEmail: order.buyerEmail,
          operatorEmail: order.operatorEmail,
          cropName: order.cropName,
        },
      ],
      { session },
    );
    return true;
  });
}

/** Validation API → settle, or record a FAILED attempt. If SSLCommerz cannot be reached, change NOTHING. */
async function validateAndSettle(order: OrderSnapshot, valId: string): Promise<SettlementResult> {
  let v: GatewayTransaction;
  try {
    v = await sslcommerz.validate(valId);
  } catch (err) {
    if (!(err instanceof GatewayError)) throw err;
    // The buyer may well have paid: leave the order pending; IPN or "check payment" will settle it.
    console.warn(`[payment] could not validate ${order.tranId}: ${err.message}`);
    return { outcome: "pending", tranId: order.tranId };
  }

  const problem = validationProblem(order, v);
  if (!problem) return settleValidPayment(order, v);

  console.warn(`[payment] rejected validation for ${order.tranId}: ${problem}`);
  await recordUnpaidAttempt(order, "FAILED", {
    gatewayStatus: field(v.status, 40) || "UNKNOWN",
    reason: problem,
    bankTranId: field(v.bank_tran_id, 100),
    cardType: field(v.card_type, 100),
  });
  const current = await Order.findById(order._id).lean<OrderSnapshot>();
  return { outcome: current ? outcomeOf(current) : "failed", tranId: order.tranId };
}

/**
 * Ask SSLCommerz whether this tran_id has a successful payment. Returns its val_id, or null.
 * Throws GatewayError when SSLCommerz cannot be asked.
 */
async function findPaidValId(tranId: string): Promise<string | null> {
  const found = await sslcommerz.queryByTranId(tranId);
  const paid = found.find((t) => PAID_GATEWAY_STATUSES.has(t.status) && t.tran_id === tranId && t.val_id);
  return paid?.val_id ?? null;
}

async function handleUnpaidCallback(body: Record<string, unknown>, kind: "FAILED" | "CANCELLED"): Promise<SettlementResult> {
  const order = await findOrder(field(body.tran_id, 64));
  if (!order) return { outcome: "unknown" };
  const asked: PaymentOutcome = kind === "CANCELLED" ? "cancelled" : "failed";
  if (order.paymentStatus !== "unpaid") return { outcome: outcomeOf(order), tranId: order.tranId };

  // Callbacks can arrive out of order (e.g. a late "fail" after the IPN reported VALID). If SSLCommerz
  // has a successful payment for this tran_id, the buyer paid: settle instead of failing the order.
  try {
    const valId = await findPaidValId(order.tranId);
    if (valId) return validateAndSettle(order, valId);
  } catch (err) {
    if (!(err instanceof GatewayError)) throw err; // unreachable → trust the fail/cancel for now
  }

  await recordUnpaidAttempt(order, kind, {
    gatewayStatus: field(body.status, 40) || kind,
    reason: field(body.error) || (kind === "CANCELLED" ? "Cancelled by the buyer" : "Payment failed"),
    bankTranId: field(body.bank_tran_id, 100),
    cardType: field(body.card_type, 100),
  });
  const current = await Order.findById(order._id).lean<OrderSnapshot>();
  const now = current ? outcomeOf(current) : "failed";
  return { outcome: now === "failed" ? asked : now, tranId: order.tranId };
}

export const PaymentService = {
  /** The caller's own payment history (buyerEmail from the verified token). */
  async listForBuyer(buyerEmail: string) {
    return Payment.find({ buyerEmail }).sort({ createdAt: -1 }).lean();
  },

  /** Admin: every transaction + the total of VALID payments. */
  async listAll(status?: TransactionStatus) {
    const [payments, revenue] = await Promise.all([
      Payment.find(status ? { status } : {}).sort({ createdAt: -1 }).lean(),
      Payment.aggregate<{ total: number }>([
        { $match: { status: "VALID" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);
    return { payments, totalValidRevenue: revenue[0]?.total ?? 0 };
  },

  /** POST /payments/sslcommerz/success: the browser redirect. Only the Validation API decides. */
  async handleSuccess(body: Record<string, unknown>): Promise<SettlementResult> {
    const order = await findOrder(field(body.tran_id, 64));
    if (!order) return { outcome: "unknown" };
    if (order.paymentStatus !== "unpaid") return { outcome: outcomeOf(order), tranId: order.tranId }; // repeat
    const valId = field(body.val_id, 100);
    if (!valId) return { outcome: outcomeOf(order), tranId: order.tranId }; // nothing to validate
    return validateAndSettle(order, valId);
  },

  handleFail: (body: Record<string, unknown>) => handleUnpaidCallback(body, "FAILED"),
  handleCancel: (body: Record<string, unknown>) => handleUnpaidCallback(body, "CANCELLED"),

  /**
   * POST /payments/sslcommerz/ipn: server-to-server notice (reaches us even if the buyer closed the tab).
   * VALID → validated like the success redirect; anything else → an unpaid attempt.
   */
  async handleIpn(body: Record<string, unknown>): Promise<SettlementResult> {
    const status = field(body.status, 40).toUpperCase();
    if (PAID_GATEWAY_STATUSES.has(status)) return PaymentService.handleSuccess(body);
    return handleUnpaidCallback({ ...body, error: field(body.error) || `Gateway reported ${status || "no status"}` }, status === "CANCELLED" ? "CANCELLED" : "FAILED");
  },

  /**
   * POST /orders/by-tran/:tranId/verify-payment (buyer, own order): when a callback was missed or could not
   * be validated, ask SSLCommerz by tran_id and settle if it shows a successful payment.
   */
  async reconcile(buyerEmail: string, tranId: string): Promise<SettlementResult> {
    const order = await Order.findOne({ tranId, buyerEmail }).lean<OrderSnapshot>();
    if (!order) throw ApiError.notFound("Order not found");
    if (order.paymentStatus !== "unpaid") return { outcome: outcomeOf(order), tranId };
    if (!sslcommerz.isConfigured()) throw new ApiError(503, "PAYMENT_NOT_CONFIGURED", "Online payment is not set up yet.");
    let valId: string | null;
    try {
      valId = await findPaidValId(tranId);
    } catch (err) {
      if (!(err instanceof GatewayError)) throw err;
      throw new ApiError(502, "PAYMENT_GATEWAY_ERROR", "Could not reach SSLCommerz to check this payment. Please try again in a moment.");
    }
    if (!valId) return { outcome: outcomeOf(order), tranId };
    return validateAndSettle(order, valId);
  },
};
