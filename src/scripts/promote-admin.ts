/**
 * npm run admin:promote -- <email>
 *
 * The ONLY way to create an administrator. Public sign-up and Google OAuth can never produce an
 * admin (see auth.hooks.ts), so the owner first registers the account normally, then runs this
 * against the target database with shell access to its MONGODB_URI. No password is set or read here.
 *
 * Optional: `--demote` turns an admin back into a plain buyer.
 */
import { connectDB, disconnectDB } from "../config/db.js";
import { User } from "../modules/user/user.model.js";

async function main() {
  const args = process.argv.slice(2);
  const demote = args.includes("--demote");
  const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run admin:promote -- <email> [--demote]");
    process.exitCode = 1;
    return;
  }

  await connectDB();
  const user = await User.findOneAndUpdate(
    { email },
    demote ? { $set: { role: "user", isVerified: false } } : { $set: { role: "admin", isVerified: false, farmName: null } },
    { returnDocument: "after" },
  ).lean();

  if (!user) {
    console.error(`[admin:promote] no account with email ${email}. Register it first, then run this again.`);
    process.exitCode = 1;
  } else {
    console.info(`[admin:promote] ${user.email} is now "${user.role}". Their next API request uses the new role.`);
  }
}

main()
  .catch((err: unknown) => {
    console.error("[admin:promote] failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
