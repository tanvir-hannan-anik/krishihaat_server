/**
 * npm run seed                 → adds the demo data to the database in MONGODB_URI / DB_NAME
 * npm run seed -- --yes        → required when NODE_ENV=production (seeding the live database)
 *
 * Safe to run any number of times: every record is created only if it is missing.
 *  - Crops: matched by name (case-insensitive); an existing crop is reused, never changed.
 *  - Accounts: matched by e-mail; an existing account keeps its password. Demo operators get their
 *    role / verification enforced; SEED_ADMIN_EMAIL is promoted to admin.
 *  - Batches: matched by operator + title. A batch that already exists is skipped together with its
 *    demo orders, so stock is never decreased twice. Each new batch, its orders and payments are
 *    written in ONE transaction: either all of them exist or none.
 *
 * Demo orders and payments carry isDemo: true, tranIds starting with "SEED-" and valIds starting with
 * "SEED-DEMO-": they are never SSLCommerz transactions (ADR-046).
 *
 * Passwords come only from the environment: SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD,
 * SEED_OPERATOR_PASSWORD, SEED_USER_PASSWORD. Nothing is printed except e-mails and counts.
 */
import type { Types } from "mongoose";
import { connectDB, disconnectDB } from "../config/db.js";
import { env, isProduction } from "../config/env.js";
import { getAuth } from "../lib/auth.js";
import { passwordSchema } from "../modules/auth/auth.validation.js";
import { Batch } from "../modules/batch/batch.model.js";
import { Crop } from "../modules/crop/crop.model.js";
import { Order } from "../modules/order/order.model.js";
import { Payment } from "../modules/payment/payment.model.js";
import { User } from "../modules/user/user.model.js";
import { bdDayKey } from "../utils/dates.js";
import { inTransaction } from "../utils/transaction.js";
import { SEED_BATCHES, SEED_BUYERS, SEED_CROPS, SEED_OPERATORS, type SeedAccount, type SeedBatch } from "./seed-data.js";

const DAY = 24 * 60 * 60 * 1000;
const log = (msg: string) => console.info(`[seed] ${msg}`);

function readSeedEnv() {
  const names = ["SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD", "SEED_OPERATOR_PASSWORD", "SEED_USER_PASSWORD"] as const;
  const missing = names.filter((n) => !process.env[n]?.trim());
  if (missing.length) {
    throw new Error(
      `missing ${missing.join(", ")}. Add them to .env (see .env.example and README "Seed data"); choose your own passwords: at least 6 characters with an upper- and a lower-case letter.`,
    );
  }
  const v = Object.fromEntries(names.map((n) => [n, process.env[n]!.trim()])) as Record<(typeof names)[number], string>;
  for (const n of ["SEED_ADMIN_PASSWORD", "SEED_OPERATOR_PASSWORD", "SEED_USER_PASSWORD"] as const) {
    const r = passwordSchema.safeParse(v[n]);
    if (!r.success) throw new Error(`${n}: ${r.error.issues[0]!.message}`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.SEED_ADMIN_EMAIL)) throw new Error("SEED_ADMIN_EMAIL is not an e-mail address");
  return { adminEmail: v.SEED_ADMIN_EMAIL.toLowerCase(), adminPassword: v.SEED_ADMIN_PASSWORD, operatorPassword: v.SEED_OPERATOR_PASSWORD, userPassword: v.SEED_USER_PASSWORD };
}

/** Creates the account through BetterAuth (hashed password, same hooks as the real sign-up) if it is missing. */
async function ensureAccount(a: Omit<SeedAccount, "key">, password: string): Promise<"created" | "exists"> {
  if (await User.exists({ email: a.email })) return "exists";
  const auth = await getAuth();
  await auth.api.signUpEmail({
    body: {
      name: a.name,
      email: a.email,
      password,
      role: a.role,
      phone: a.phone,
      district: a.district,
      address: a.address,
      ...(a.farmName ? { farmName: a.farmName } : {}),
    } as never,
  });
  return "created";
}

function imageUrl(photo: string) {
  return `${env.CLIENT_URL[0]}/photos/${photo}`;
}

async function seedCrops() {
  const ids = new Map<string, Types.ObjectId>();
  let created = 0;
  for (const c of SEED_CROPS) {
    let id = (await Crop.findOne({ name: c.name }).collation({ locale: "en", strength: 2 }).select("_id").lean())?._id;
    if (!id) {
      id = (await Crop.create({ name: c.name, category: c.category, season: c.season, description: c.description, image: imageUrl(c.photo), isActive: !c.inactive }))._id;
      created++;
    }
    ids.set(c.name, id);
  }
  log(`crops: ${created} created, ${SEED_CROPS.length - created} already there`);
  return ids;
}

async function seedBatch(spec: SeedBatch, cropId: Types.ObjectId, operator: SeedAccount, buyers: Map<string, SeedAccount>, now: number) {
  if (await Batch.exists({ operatorEmail: operator.email, title: spec.title })) return "exists" as const;
  const crop = SEED_CROPS.find((c) => c.name === spec.crop)!;
  const harvestDate = new Date(`${bdDayKey(new Date(now + spec.harvestInDays * DAY))}T00:00:00.000Z`);
  const image = imageUrl(spec.photo);

  await inTransaction(async (session) => {
    const [batch] = await Batch.create(
      [{
        cropId, cropName: spec.crop, category: crop.category, title: spec.title, description: spec.description, image,
        district: spec.district, harvestDate, totalKg: spec.totalKg, pricePerKg: spec.pricePerKg, minOrderKg: spec.minOrderKg,
        deliveryCharge: spec.deliveryCharge, operatorName: operator.name, operatorEmail: operator.email, farmName: operator.farmName!,
      }],
      { session },
    );
    // Where the paid orders end up, as the real status cascade would leave them (ADR-043).
    const paid =
      spec.status === "cancelled" ? { status: "cancelled", paymentStatus: "refund_pending" }
      : { status: spec.status === "open" ? "confirmed" : spec.status, paymentStatus: "paid" };

    for (const [i, o] of spec.orders.entries()) {
      const buyer = buyers.get(o.buyer)!;
      const tranId = `SEED-${spec.key}-${i + 1}`;
      const at = new Date(now - o.daysAgo * DAY);
      if (!o.attempt) {
        // Same rule as a real payment: the conditional, atomic decrement (never read-modify-write).
        const ok = await Batch.findOneAndUpdate(
          { _id: batch!._id, status: "open", availableKg: { $gte: o.kg } },
          { $inc: { availableKg: -o.kg } },
          { session, returnDocument: "after" },
        );
        if (!ok) throw new Error(`seed data error: ${spec.key} order ${i + 1} exceeds the batch stock`);
      }
      const order = new Order({
        batchId: batch!._id, batchTitle: spec.title, cropName: spec.crop, image, harvestDate,
        operatorEmail: operator.email, farmName: operator.farmName,
        buyerName: buyer.name, buyerEmail: buyer.email, buyerPhone: buyer.phone, deliveryAddress: buyer.address, deliveryDistrict: buyer.district,
        quantityKg: o.kg, pricePerKg: spec.pricePerKg, deliveryCharge: spec.deliveryCharge,
        ...(o.attempt ? { status: "failed", paymentStatus: "unpaid" } : paid),
        tranId, isDemo: true, createdAt: at, updatedAt: at,
      });
      await order.save({ session, timestamps: false });
      const payment = new Payment({
        orderId: order._id, batchId: batch!._id, tranId, amount: order.totalAmount,
        status: o.attempt === "failed" ? "FAILED" : o.attempt === "cancelled" ? "CANCELLED" : "VALID",
        ...(o.attempt ? {} : { valId: `SEED-DEMO-${tranId}` }),
        cardType: "DEMO (seed data)", gatewayStatus: "SEED_DEMO",
        reason: o.attempt ? `Demo ${o.attempt} attempt created by npm run seed` : "Demo payment created by npm run seed; not an SSLCommerz transaction",
        buyerEmail: buyer.email, operatorEmail: operator.email, cropName: spec.crop, isDemo: true, createdAt: at, updatedAt: at,
      });
      await payment.save({ session, timestamps: false });
    }
    if (spec.status !== "open") await Batch.updateOne({ _id: batch!._id }, { $set: { status: spec.status } }, { session });
  });
  return "created" as const;
}

async function main() {
  if (isProduction && !process.argv.includes("--yes")) {
    throw new Error("NODE_ENV=production: this writes demo data to the live database. Re-run with `npm run seed -- --yes` to confirm.");
  }
  const cfg = readSeedEnv();
  await connectDB();
  // Build indexes first (a brand-new database otherwise races BetterAuth's first insert).
  await Promise.all([User.init(), Crop.init(), Batch.init(), Order.init(), Payment.init()]);
  log(`database "${env.DB_NAME}"`);

  // Accounts
  const adminState = await ensureAccount(
    { name: "KrishiHaat Admin", email: cfg.adminEmail, role: "user", phone: "01700000000", district: "Dhaka", address: "" },
    cfg.adminPassword,
  );
  await User.updateOne({ email: cfg.adminEmail }, { $set: { role: "admin", isVerified: false, farmName: null } });
  log(`admin ${cfg.adminEmail}: ${adminState}, role admin`);
  for (const op of SEED_OPERATORS) {
    const state = await ensureAccount(op, cfg.operatorPassword);
    await User.updateOne({ email: op.email }, { $set: { role: "operator", isVerified: Boolean(op.verified), farmName: op.farmName } });
    log(`operator ${op.email}: ${state}, ${op.verified ? "verified" : "waiting for verification"}`);
  }
  for (const b of SEED_BUYERS) log(`buyer ${b.email}: ${await ensureAccount(b, cfg.userPassword)}`);

  // Catalogue + orders
  const cropIds = await seedCrops();
  const operators = new Map(SEED_OPERATORS.map((o) => [o.key, o]));
  const buyers = new Map(SEED_BUYERS.map((b) => [b.key, b]));
  const now = Date.now();
  let created = 0;
  for (const spec of SEED_BATCHES) {
    const state = await seedBatch(spec, cropIds.get(spec.crop)!, operators.get(spec.operator)!, buyers, now);
    if (state === "created") created++;
  }
  const orders = SEED_BATCHES.reduce((n, b) => n + b.orders.length, 0);
  log(`batches: ${created} created, ${SEED_BATCHES.length - created} already there (${orders} demo orders across all seed batches)`);
  log("done. Demo accounts: see README \"Seed data\".");
}

main()
  .catch((err: unknown) => {
    console.error("[seed] failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
