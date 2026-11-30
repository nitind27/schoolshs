/**
 * Add schoolsettings.patrakFontJson if missing.
 *   npx tsx scripts/apply-patrak-font-json.ts
 */
import path from "path";
import dotenv from "dotenv";
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
import { createPrismaClient } from "../src/lib/prisma-factory";

const prisma = createPrismaClient();

async function main() {
  const rows = await prisma.$queryRawUnsafe<Array<{ Field: string }>>(
    "SHOW COLUMNS FROM `schoolsettings` LIKE 'patrakFontJson'",
  );
  if (rows.length) {
    console.log("patrakFontJson already exists");
    return;
  }
  await prisma.$executeRawUnsafe(
    "ALTER TABLE `schoolsettings` ADD COLUMN `patrakFontJson` JSON NULL",
  );
  console.log("added schoolsettings.patrakFontJson");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
