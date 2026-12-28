import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"], quiet: true });

import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "../src/generated/prisma/client";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const worker = await prisma.outsourcedWorker.findFirst({
    where: { name: { contains: "amarish", mode: "insensitive" } },
  });

  if (!worker) {
    console.error("No outsourced worker found matching 'amarish'");
    process.exit(1);
  }

  console.log(`Found worker: ${worker.name} (${worker.id})`);

  const all = await prisma.orderItem.findMany({
    where: { outsourcedWorkerId: worker.id },
    select: {
      id: true,
      workerPaidAt: true,
      order: { select: { orderNumber: true } },
    },
  });

  console.log(`Total items: ${all.length}`);

  const toUpdate = all.filter((i) => i.order.orderNumber !== 68);
  const skipped = all.filter((i) => i.order.orderNumber === 68);

  console.log(`Items to mark paid: ${toUpdate.length}`);
  console.log(`Items to skip (order #68): ${skipped.length}`);

  if (toUpdate.length === 0) {
    console.log("Nothing to update.");
    return;
  }

  const result = await prisma.orderItem.updateMany({
    where: {
      id: { in: toUpdate.map((i) => i.id) },
      workerPaidAt: null,
    },
    data: { workerPaidAt: new Date() },
  });

  console.log(`Updated ${result.count} items (already-paid items unchanged).`);

  if (skipped.length > 0) {
    console.log(`Skipped order #68 items: ${skipped.map((i) => i.id).join(", ")}`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
