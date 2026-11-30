/**
 * Add student.birthPlace if missing.
 * Hostinger student table hits InnoDB row-size — shrink path cols to TEXT first.
 *   npx tsx scripts/apply-student-birth-place.ts
 */
import path from "path";
import dotenv from "dotenv";
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
import { createPrismaClient } from "../src/lib/prisma-factory";

const prisma = createPrismaClient();

async function main() {
  const rows = await prisma.$queryRawUnsafe<Array<{ Field: string }>>(
    "SHOW COLUMNS FROM `student` LIKE 'birthPlace'",
  );
  if (rows.length) {
    console.log("birthPlace already exists");
    return;
  }

  // Free row-size budget: path fields do not need VARCHAR(191) inline storage.
  await prisma.$executeRawUnsafe(`
    ALTER TABLE \`student\`
      MODIFY \`photoPath\` TEXT NULL,
      MODIFY \`aadhaarDocPath\` TEXT NULL,
      MODIFY \`incomeCertPath\` TEXT NULL,
      MODIFY \`casteCertPath\` TEXT NULL,
      MODIFY \`marksheet10Path\` TEXT NULL,
      MODIFY \`marksheet12Path\` TEXT NULL,
      MODIFY \`bankPassbookPath\` TEXT NULL,
      MODIFY \`feeReceiptPath\` TEXT NULL,
      MODIFY \`idPhotoProcessedPath\` TEXT NULL,
      MODIFY \`dgPassword\` TEXT NULL,
      MODIFY \`lastAutomationLog\` TEXT NULL,
      ADD COLUMN \`birthPlace\` TEXT NULL
  `);
  console.log("converted path columns to TEXT and added birthPlace");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
