/**
 * One-off: for every FiverrAccount with an email, create an EmailAccount
 * (if one doesn't already exist for that address) and link them.
 *
 * Run with:  npx tsx scripts/backfill-email-accounts.ts
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is not set");

const adapter = new PrismaPg({ connectionString: DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const fiverr = await prisma.fiverrAccount.findMany({
    where: { email: { not: null } },
    select: { id: true, name: true, email: true, emailAccountId: true },
  });

  console.log(`Found ${fiverr.length} Fiverr accounts with an email.\n`);

  let created = 0;
  let linked = 0;
  let skipped = 0;

  for (const account of fiverr) {
    const email = account.email!;

    if (account.emailAccountId) {
      console.log(`  SKIP   ${account.name} (${email}) — already linked`);
      skipped++;
      continue;
    }

    const emailAccount = await prisma.emailAccount.upsert({
      where: { email },
      create: { email },
      update: {},
      select: { id: true },
    });

    await prisma.fiverrAccount.update({
      where: { id: account.id },
      data: { emailAccountId: emailAccount.id },
    });

    console.log(`  LINKED ${account.name} → ${email}`);
    linked++;
    created++;
  }

  console.log(`\nDone. Linked: ${linked}  Skipped (already had link): ${skipped}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
