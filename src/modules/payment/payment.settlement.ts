import type mongoose from "mongoose";
import type { PaymentGatewayName as PaymentGateway, TransactionStatus } from "../../constants/enums.js";
import { TRAN_ID_PATTERN } from "../../utils/tranId.js";
import { inTransaction } from "../../utils/transaction.js";
import { Batch } from "../batch/batch.model.js";
import { Order } from "../order/order.model.js";
import { Payment } from "./payment.model.js";

/**
 * Gateway-neutral settlement, shared by SSLCommerz (payment.service.ts) and Stripe (stripe.service.ts).
 * See docs/PAYMENTS.md.
 *
 * Every state change is conditional, so repeated or racing callbacks cannot apply twice:
 *  - one VALID payment per tranId (partial unique index) → stock is decremented at most once;
 *  - stock: findOneAndUpdate({ _id, status: "open", availableKg ≥ qty }, { $inc: -qty })  (Challenge 4);
 *  - the order moves only out of paymentStatus "unpaid" (settle) or status "pending" (fail / cancel);
 *  - payment record + stock + order change commit together in one transaction.
 */

/** What the buyer is told (the controller maps this to a client page). */
export type PaymentOutcome = "confirmed" | "sold_out" | "failed" | "cancelled" | "pending" | "unknown";
export type SettlementResult = { outcome: PaymentOutcome; tranId?: string };

export type OrderSnapshot = {
  _id: mongoose.Types.ObjectId;
  batchId: mongoose.Types.ObjectId;
  tranId: string;
  /** Missing on orders created before Stripe was added: those are SSLCommerz orders. */
  gateway?: PaymentGateway;
  gatewaySessionId?: string;
  quantityKg: number;
  /** Always set: computed by the order model on save. */
  totalAmount: number;
  status: string;
  paymentStatus: string;
  buyerEmail: string;
  operatorEmail: string;
  cropName: string;
};

/** A payment its gateway has CONFIRMED, in our own terms. */
export type ValidPayment = {
  gateway: PaymentGateway;
  /** SSLCommerz val_id, or the Stripe PaymentIntent id. */
  valId: string;
  cardType?: string;
  cardIssuer?: string;
  /** SSLCommerz bank_tran_id, or the Stripe charge id. */
  bankTranId?: string;
  gatewayStatus: string;
  gatewayTranDate?: string;
  riskLevel?: string;
};

/** Thrown inside a transaction when another request already settled the order; aborts it cleanly. */
class AlreadySettled extends Error {}

/** Callback fields are untrusted strings: trim, cap and default to "". */
export const field = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");const isDuplicateKey = (err: unknown) =>
  typeof err === "object" && err !== null && ((err as { code?: number }).code === 11000 || /E11000/.test(String((err as Error).message)));

/** The buyer-facing outcome of an order as it is stored now. */
export function outcomeOf(order: Pick<OrderSnapshot, "status" | "paymentStatus">): PaymentOutcome {
  if (order.paymentStatus === "paid") return "confirmed";
  if (order.paymentStatus === "refund_pending") return "sold_out";
  if (order.status === "pending") return "pending";
  return "failed"; // failed, or cancelled before payment (batch cancelled)
}

export async function findOrder(tranId: string): Promise<OrderSnapshot | null> {
  if (!TRAN_ID_PATTERN.test(tranId)) return null;
  return Order.findOne({ tranId }).lean<OrderSnapshot>();
}

/**
 * Settle a VALIDATED payment (one transaction):
 * Gateway-neutral: the caller has already confirmed the payment with its gateway and checked it
 * against the order (tran id, amount, currency, order id).
 *  1. insert the VALID payment (unique per tranId → a duplicate callback fails here and changes nothing);
 *  2. Challenge 4: atomic conditional stock decrement;
 *  3. order → confirmed/paid, or cancelled/refund_pending if the stock was gone.
 */
export async function settleValidPayment(order: OrderSnapshot, v: ValidPayment): Promise<SettlementResult> {
  try {
    const outcome = await inTransaction(async (session) => {
      await Payment.create(
        [
          {
            orderId: order._id,
            batchId: order.batchId,
            tranId: order.tranId,
            gateway: v.gateway,
            valId: v.valId,
            amount: order.totalAmount,
            currency: "BDT",
            status: "VALID" as const,
            cardType: field(v.cardType, 100),
            cardIssuer: field(v.cardIssuer, 100),
            bankTranId: field(v.bankTranId, 100),
            gatewayStatus: field(v.gatewayStatus, 40),
            gatewayTranDate: field(v.gatewayTranDate, 40),
            riskLevel: field(v.riskLevel, 10),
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


export type UnpaidInfo = { gateway: PaymentGateway; gatewayStatus: string; reason: string; bankTranId?: string; cardType?: string; valId?: string };

/**
 * A FAILED / CANCELLED attempt (one transaction): pending → failed (paymentStatus stays unpaid) plus one
 * FAILED / CANCELLED payment record. Only a PENDING order changes, so a repeated callback records nothing
 * and a paid order is never downgraded.
 */
export async function recordUnpaidAttempt(order: OrderSnapshot, kind: Exclude<TransactionStatus, "VALID">, info: UnpaidInfo) {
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
          gateway: info.gateway,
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

