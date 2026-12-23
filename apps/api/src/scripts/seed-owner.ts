/**
 * Creates the owner account, or resets its password when it already exists.
 *
 *   OWNER_EMAIL=you@example.com OWNER_NAME="Your Name" OWNER_PASSWORD=... npm run db:seed-owner
 *
 * The values come from the environment (or the root .env file) so the password
 * never appears in shell history arguments or in this repository.
 */
import { PrismaClient } from "@prisma/client";

import { hashPassword, MIN_PASSWORD_LENGTH } from "../auth/password";

async function main() {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const name = process.env.OWNER_NAME?.trim() || "Owner";
  const password = process.env.OWNER_PASSWORD ?? "";

  if (!email) throw new Error("Set OWNER_EMAIL.");
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Set OWNER_PASSWORD to at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const prisma = new PrismaClient();
  try {
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.upsert({
      where: { email },
      create: { email, name, passwordHash, role: "OWNER" },
      update: { name, passwordHash, isActive: true },
    });
    // A password reset signs out every existing session.
    await prisma.session.deleteMany({ where: { userId: user.id } });
    await prisma.activityLog.create({
      data: { userId: user.id, entityType: "USER", entityId: user.id, action: "OWNER_SEEDED", description: "Owner account created or password reset" },
    });
    console.log(`Owner account ready: ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exit(1);
});
