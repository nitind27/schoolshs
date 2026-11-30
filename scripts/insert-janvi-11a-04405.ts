/**
 * Insert missing 11-A roll 62 from RAJISTAR (GR 17163) into school 24261004405.
 *   npx tsx scripts/insert-janvi-11a-04405.ts --apply
 */
import path from "path";
import dotenv from "dotenv";
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
import { createPrismaClient } from "../src/lib/prisma-factory";

const APPLY = process.argv.includes("--apply");
const prisma = createPrismaClient();

async function main() {
  const school = await prisma.school.findFirst({
    where: { code: "24261004405" },
    select: { id: true },
  });
  if (!school) throw new Error("school missing");
  const schoolClass = await prisma.schoolClass.findFirst({
    where: { schoolId: school.id, standard: "11", section: "A" },
  });
  if (!schoolClass) throw new Error("class 11-A missing");

  const existing = await prisma.student.findFirst({
    where: {
      schoolId: school.id,
      OR: [{ grNumber: "17163" }, { standard: "11", section: "A", rollNumber: "62" }],
    },
  });
  if (existing) {
    console.log("already exists", existing.id, existing.grNumber, existing.aadhaarNameGu);
    return;
  }

  const template = await prisma.student.findFirst({
    where: { schoolId: school.id, standard: "11", section: "A", rollNumber: "61" },
  });
  if (!template) throw new Error("template student 11-A roll 61 missing");

  const firstNameGu = "જાનવીકુમારી";
  const middleNameGu = "પરેશભાઈ";
  const surnameGu = "પટેલ";
  const aadhaarNameGu = `${firstNameGu} ${middleNameGu} ${surnameGu}`;

  const data = {
    schoolId: school.id,
    classId: schoolClass.id,
    firstName: "JanviKumari",
    middleName: "PareshBhai",
    surname: "Patel",
    firstNameGu,
    middleNameGu,
    surnameGu,
    aadhaarName: "JanviKumari PareshBhai Patel",
    aadhaarNameGu,
    dateOfBirth: "19-09-2010",
    gender: "Female",
    aadhaarNumber: "000000017163",
    mobileNumber: template.mobileNumber || "9999999999",
    motherName: "—",
    fatherName: "PareshBhai Patel",
    fatherNameGu: middleNameGu,
    motherNameGu: null,
    category: "OPEN",
    caste: "Patel",
    religion: "Hindu",
    maritalStatus: "Unmarried",
    parentOccupation: template.parentOccupation || "Daily Wage Labour",
    isOrphan: false,
    annualFamilyIncome: template.annualFamilyIncome || 120000,
    rollNumber: "62",
    grNumber: "17163",
    section: "A",
    standard: "11",
    currentAddress: template.currentAddress,
    currentDistrict: template.currentDistrict,
    currentCity: template.currentCity,
    currentPincode: template.currentPincode,
    permanentAddress: template.permanentAddress,
    permanentDistrict: template.permanentDistrict,
    permanentCity: template.permanentCity,
    permanentPincode: template.permanentPincode,
    habitationType: template.habitationType,
    familySize: template.familySize,
    residentType: template.residentType,
    isHosteler: false,
    scholarshipScheme: template.scholarshipScheme || "None",
    financialYear: template.financialYear || "2026-27",
    courseType: template.courseType,
    courseName: template.courseName,
    institutionDistrict: template.institutionDistrict,
    institutionName: template.institutionName,
    currentYear: template.currentYear,
    admissionType: "Regular",
    board10th: template.board10th || "GSEB",
    percentage10th: template.percentage10th || 65,
    year10th: template.year10th || "2026",
    bankName: template.bankName || "SBI",
    branchName: template.branchName || "SONGADH",
    accountNumber: `9${"17163".padStart(11, "0")}`.slice(0, 12),
    ifscCode: template.ifscCode || "SBIN0000281",
    accountHolderName: "JanviKumari PareshBhai Patel",
  };

  console.log("will insert", {
    gr: data.grNumber,
    roll: data.rollNumber,
    class: "11-A",
    en: data.aadhaarName,
    gu: data.aadhaarNameGu,
    dob: data.dateOfBirth,
  });

  if (!APPLY) {
    console.log("Dry-run. Re-run with --apply");
    return;
  }

  const created = await prisma.student.create({ data });
  console.log("inserted", created.id);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
