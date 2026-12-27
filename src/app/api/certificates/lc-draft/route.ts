import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { requireSchoolFeature } from "@/lib/school-feature-access";
import { cleanLcDraftPayload, type LCDraftData } from "@/lib/certificates/lc-draft";
import {
  dateToWordsGuRegister,
  formatDateDMYSlash,
  parseFlexibleDateParts,
} from "@/lib/certificates/gujarati-date";
import {
  isImplicitSongadhTapiBirth,
  isImplicitSongadhTapiPlace,
  lcNameEn,
  lcNameGu,
  lcMotherEn,
  lcMotherGu,
  lcBirthPlaceEn,
} from "@/lib/certificates/lc-bilingual";
import {
  studentAuditLabel,
  writeChangeLog,
  type StudentChangeLine,
} from "@/lib/change-log";

let tableEnsured = false;

async function ensureLcDraftTable() {
  if (tableEnsured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS \`studentlcdraft\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      \`schoolId\` VARCHAR(191) NOT NULL,
      \`studentId\` VARCHAR(191) NOT NULL,
      \`extraJson\` JSON NULL,
      \`printJson\` JSON NULL,
      \`fieldsJson\` JSON NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE INDEX \`studentlcdraft_studentId_key\`(\`studentId\`),
      UNIQUE INDEX \`studentlcdraft_schoolId_studentId_key\`(\`schoolId\`, \`studentId\`),
      INDEX \`studentlcdraft_schoolId_idx\`(\`schoolId\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
  tableEnsured = true;
}

function isMissingTableError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("doesn't exist") || msg.includes("ER_NO_SUCH_TABLE") || msg.includes("P2021");
}

async function withLcDraftTable<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isMissingTableError(error)) {
      await ensureLcDraftTable();
      return await fn();
    }
    throw error;
  }
}

export type LcHistoryEntry = {
  id: string;
  createdAt: string;
  actorName: string;
  actorRole: string;
  action: string;
  summary: string;
  lines: StudentChangeLine[];
};

function parseLogLines(detailJson: string | null): StudentChangeLine[] {
  if (!detailJson) return [];
  try {
    const parsed = JSON.parse(detailJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StudentChangeLine =>
        Boolean(item && typeof item.field === "string"),
    );
  } catch {
    return [];
  }
}

async function getStudentLcHistory(schoolId: string, studentId: string) {
  try {
    const rows = await prisma.changeLog.findMany({
      where: { schoolId, targetId: studentId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        createdAt: true,
        actorName: true,
        actorRole: true,
        action: true,
        summary: true,
        detailJson: true,
      },
    });
    const logs: LcHistoryEntry[] = rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      actorName: r.actorName,
      actorRole: r.actorRole,
      action: r.action,
      summary: r.summary,
      lines: parseLogLines(r.detailJson),
    }));
    const lastEdit = logs.find((l) => l.action !== "lc_print") ?? null;
    const lastPrint = logs.find((l) => l.action === "lc_print") ?? null;
    return { lastEdit, lastPrint, recentLogs: logs };
  } catch (err) {
    console.error("Failed to fetch LC history:", err);
    return { lastEdit: null, lastPrint: null, recentLogs: [] as LcHistoryEntry[] };
  }
}

const LC_DIFF_FIELDS: Array<{
  section: "extra" | "print";
  key: string;
  label: string;
}> = [
  { section: "print", key: "nativeEn", label: "Native Place (EN)" },
  { section: "print", key: "nativeGu", label: "Native Place (GU)" },
  { section: "print", key: "nameEn", label: "Student Name (EN)" },
  { section: "print", key: "nameGu", label: "Student Name (GU)" },
  { section: "print", key: "motherEn", label: "Mother Name (EN)" },
  { section: "print", key: "motherGu", label: "Mother Name (GU)" },
  { section: "print", key: "religionCasteEn", label: "Religion & Caste (EN)" },
  { section: "print", key: "religionCasteGu", label: "Religion & Caste (GU)" },
  { section: "print", key: "birthPlaceEn", label: "Birth Place (EN)" },
  { section: "print", key: "birthPlaceGu", label: "Birth Place (GU)" },
  { section: "print", key: "dobWordsEn", label: "DOB Words (EN)" },
  { section: "print", key: "dobWordsGu", label: "DOB Words (GU)" },
  { section: "extra", key: "dateOfBirth", label: "Date of Birth" },
  { section: "extra", key: "admissionDate", label: "Date of Admission" },
  { section: "extra", key: "leavingDate", label: "Leaving Date" },
  { section: "extra", key: "reason", label: "Reason (EN)" },
  { section: "print", key: "reasonGu", label: "Reason (GU)" },
  { section: "extra", key: "progress", label: "Progress (EN)" },
  { section: "print", key: "progressGu", label: "Progress (GU)" },
  { section: "extra", key: "conduct", label: "Conduct (EN)" },
  { section: "print", key: "conductGu", label: "Conduct (GU)" },
  { section: "extra", key: "remarks", label: "Remarks (EN)" },
  { section: "print", key: "remarksGu", label: "Remarks (GU)" },
  { section: "extra", key: "outwardNo", label: "Outward No." },
  { section: "extra", key: "sscExam", label: "SSC Exam" },
  { section: "extra", key: "sscSeatNo", label: "SSC Seat No." },
];

function computeLcDiffLines(
  prev: LCDraftData | null,
  next: LCDraftData,
  isFirstDraft: boolean,
): StudentChangeLine[] {
  const lines: StudentChangeLine[] = [];
  for (const spec of LC_DIFF_FIELDS) {
    const prevVal = String(
      (prev?.[spec.section] as Record<string, string | undefined> | undefined)?.[spec.key] || "",
    ).trim();
    const nextVal = String(
      (next[spec.section] as Record<string, string | undefined>)[spec.key] || "",
    ).trim();
    if (prevVal === nextVal) continue;
    // Skip logging unchanged system default values on initial draft creation unless native/dob/admission was set
    if (
      isFirstDraft &&
      ["reason", "progress", "conduct", "sscExam"].includes(spec.key) &&
      ["Further Education", "Good", "2026"].includes(nextVal)
    ) {
      continue;
    }
    lines.push({
      field: spec.label,
      from: prevVal || "—",
      to: nextVal || "—",
    });
  }
  return lines;
}

function splitThreeNameParts(fullName: string): {
  first: string;
  middle: string | null;
  surname: string;
} | null {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) return { first: parts[0], middle: null, surname: "" };
  if (parts.length === 2) return { first: parts[0], middle: null, surname: parts[1] };
  return {
    first: parts[0],
    middle: parts[1],
    surname: parts.slice(2).join(" "),
  };
}

const KNOWN_RELIGIONS = new Set([
  "Hindu",
  "Muslim",
  "Christian",
  "Sikh",
  "Buddhist",
  "Jain",
  "Parsi",
  "Other",
]);

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "certificates");

    const studentId = (new URL(request.url).searchParams.get("studentId") || "").trim();
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required" }, { status: 400 });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId: session.schoolId },
      select: { id: true, grNumber: true },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const [row, history, grEntry] = await Promise.all([
      withLcDraftTable(() =>
        prisma.studentLcDraft.findFirst({
          where: { schoolId: session.schoolId, studentId },
        }),
      ),
      getStudentLcHistory(session.schoolId, studentId),
      prisma.generalRegisterEntry.findFirst({
        where: {
          schoolId: session.schoolId,
          OR: [
            { studentId },
            ...(student.grNumber?.trim() ? [{ grNumber: student.grNumber.trim() }] : []),
          ],
        },
        orderBy: { updatedAt: "desc" },
        select: {
          admissionDate: true,
          leavingDate: true,
          progress: true,
          conduct: true,
          remarks: true,
        },
      }),
    ]);

    if (!row) {
      return NextResponse.json({ draft: null, history, grEntry });
    }

    const cleaned = cleanLcDraftPayload({
      extra: row.extraJson,
      print: row.printJson,
      fields: row.fieldsJson,
    });
    if (isImplicitSongadhTapiBirth(cleaned.print.birthPlaceEn)) cleaned.print.birthPlaceEn = "";
    if (isImplicitSongadhTapiBirth(cleaned.print.birthPlaceGu)) cleaned.print.birthPlaceGu = "";
    if (isImplicitSongadhTapiPlace(cleaned.print.nativeEn)) cleaned.print.nativeEn = "";
    if (isImplicitSongadhTapiPlace(cleaned.print.nativeGu)) cleaned.print.nativeGu = "";
    if (isImplicitSongadhTapiBirth(cleaned.fields.birthEn)) delete cleaned.fields.birthEn;
    if (isImplicitSongadhTapiBirth(cleaned.fields.birthGu)) delete cleaned.fields.birthGu;
    if (isImplicitSongadhTapiPlace(cleaned.fields.nativeEn)) delete cleaned.fields.nativeEn;
    if (isImplicitSongadhTapiPlace(cleaned.fields.nativeGu)) delete cleaned.fields.nativeGu;

    return NextResponse.json({
      draft: {
        ...cleaned,
        updatedAt: row.updatedAt.toISOString(),
      },
      history,
      grEntry,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/certificates/lc-draft failed:", error);
    return NextResponse.json({ error: "Failed to load LC draft" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "certificates");

    const body = (await request.json()) as {
      studentId?: unknown;
      extra?: unknown;
      print?: unknown;
      fields?: unknown;
    };
    const studentId = typeof body.studentId === "string" ? body.studentId.trim() : "";
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required" }, { status: 400 });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId: session.schoolId },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const prevRow = await withLcDraftTable(() =>
      prisma.studentLcDraft.findFirst({
        where: { schoolId: session.schoolId, studentId },
      }),
    );
    const prevDraft = prevRow
      ? cleanLcDraftPayload({
          extra: prevRow.extraJson,
          print: prevRow.printJson,
          fields: prevRow.fieldsJson,
        })
      : null;

    const cleaned = cleanLcDraftPayload({
      extra: body.extra,
      print: body.print,
      fields: body.fields,
    });

    // Keep DD/MM/YYYY date formatting consistent in stored extra fields.
    if (cleaned.extra.admissionDate) {
      cleaned.extra.admissionDate = formatDateDMYSlash(cleaned.extra.admissionDate);
    }
    if (cleaned.extra.leavingDate) {
      cleaned.extra.leavingDate = formatDateDMYSlash(cleaned.extra.leavingDate);
    }
    if (cleaned.extra.dateOfBirth) {
      cleaned.extra.dateOfBirth = formatDateDMYSlash(cleaned.extra.dateOfBirth);
    }

    const saved = await withLcDraftTable(() =>
      prisma.studentLcDraft.upsert({
        where: { studentId },
        create: {
          schoolId: session.schoolId,
          studentId,
          extraJson: cleaned.extra,
          printJson: cleaned.print,
          fieldsJson: cleaned.fields,
        },
        update: {
          schoolId: session.schoolId,
          extraJson: cleaned.extra,
          printJson: cleaned.print,
          fieldsJson: cleaned.fields,
        },
      }),
    );

    // Sync changed shared student attributes back to Student + GeneralRegister (never wipe existing data)
    const studentPatch: Record<string, unknown> = {};
    const p = cleaned.print;
    const f = cleaned.fields;

    if (p.motherEn?.trim() && p.motherEn.trim() !== student.motherName.trim()) {
      studentPatch.motherName = p.motherEn.trim();
    }
    if (p.motherGu?.trim() && p.motherGu.trim() !== (student.motherNameGu || "").trim()) {
      studentPatch.motherNameGu = p.motherGu.trim();
    } else if (p.motherGu === undefined && !student.motherNameGu && lcMotherGu(student) !== lcMotherEn(student)) {
      // leave untouched
    }

    const editedBirthEn = p.birthPlaceEn?.trim();
    if (editedBirthEn === "-" && student.birthPlace && student.birthPlace.trim() !== "-") {
      studentPatch.birthPlace = null;
    } else if (
      editedBirthEn &&
      editedBirthEn !== "-" &&
      editedBirthEn !== lcBirthPlaceEn(student).trim()
    ) {
      studentPatch.birthPlace = editedBirthEn;
    }

    const rawDob = cleaned.extra.dateOfBirth?.trim();
    if (rawDob && parseFlexibleDateParts(rawDob)) {
      const normalizedDob = formatDateDMYSlash(rawDob);
      if (normalizedDob !== formatDateDMYSlash(student.dateOfBirth)) {
        studentPatch.dateOfBirth = normalizedDob;
      }
    }

    const rawAdm = cleaned.extra.admissionDate?.trim();
    if (rawAdm && parseFlexibleDateParts(rawAdm)) {
      const normalizedAdm = formatDateDMYSlash(rawAdm);
      if (normalizedAdm !== formatDateDMYSlash(student.startDate)) {
        studentPatch.startDate = normalizedAdm;
      }
    }

    if (p.nameEn?.trim() && p.nameEn.trim() !== lcNameEn(student).trim()) {
      const parts = splitThreeNameParts(p.nameEn);
      if (parts && parts.first) {
        studentPatch.firstName = parts.first;
        if (parts.middle !== null) studentPatch.middleName = parts.middle;
        if (parts.surname) studentPatch.surname = parts.surname;
      }
    }

    if (p.nameGu?.trim() && p.nameGu.trim() !== lcNameGu(student).trim()) {
      const parts = splitThreeNameParts(p.nameGu);
      if (parts && parts.first) {
        studentPatch.firstNameGu = parts.first;
        if (parts.middle !== null) studentPatch.middleNameGu = parts.middle;
        if (parts.surname) studentPatch.surnameGu = parts.surname;
      }
    }

    if (p.religionCasteEn?.trim()) {
      const rcParts = p.religionCasteEn.trim().split(/\s+/);
      if (rcParts.length >= 2) {
        const relMatch = [...KNOWN_RELIGIONS].find(
          (r) => r.toLowerCase() === rcParts[0].toLowerCase(),
        );
        if (relMatch) {
          const casteNext = rcParts.slice(1).join(" ");
          if (relMatch !== student.religion) studentPatch.religion = relMatch;
          if (casteNext && casteNext !== (student.caste || "")) studentPatch.caste = casteNext;
        }
      }
    }

    if (typeof f.apaar === "string" && f.apaar.trim() && f.apaar.trim().length <= 16) {
      if (f.apaar.trim() !== (student.apaarId || "").trim()) {
        studentPatch.apaarId = f.apaar.trim();
      }
    }
    if (typeof f.childUid === "string" && f.childUid.trim()) {
      if (f.childUid.trim() !== (student.childUid || "").trim()) {
        studentPatch.childUid = f.childUid.trim();
      }
    }
    if (typeof f.bankAccount === "string" && f.bankAccount.trim()) {
      if (f.bankAccount.trim() !== (student.accountNumber || "").trim()) {
        studentPatch.accountNumber = f.bankAccount.trim();
      }
    }

    let updatedStudent = student;
    if (Object.keys(studentPatch).length > 0) {
      updatedStudent = await prisma.student.update({
        where: { id: student.id },
        data: studentPatch,
      });
    }

    // Sync existing General Register entries if any exist for this student
    const grPatch: Record<string, unknown> = {};
    if (studentPatch.dateOfBirth) {
      grPatch.dateOfBirth = studentPatch.dateOfBirth;
      grPatch.dobWordsGu = dateToWordsGuRegister(String(studentPatch.dateOfBirth));
    }
    if (studentPatch.startDate) grPatch.admissionDate = studentPatch.startDate;
    if (studentPatch.motherNameGu || p.motherGu?.trim()) {
      grPatch.motherName = p.motherGu?.trim() || studentPatch.motherNameGu;
    }
    if (cleaned.extra.leavingDate) grPatch.leavingDate = cleaned.extra.leavingDate;
    if (p.birthPlaceGu?.trim() && p.birthPlaceGu.trim() !== "-") {
      grPatch.birthPlaceJson = JSON.stringify(
        p.birthPlaceGu
          .split(/,\s*/)
          .map((part) => part.trim())
          .filter(Boolean),
      );
    } else if (p.birthPlaceGu?.trim() === "-" && studentPatch.birthPlace === null) {
      grPatch.birthPlaceJson = "[]";
    }
    if (p.progressGu?.trim()) grPatch.progress = p.progressGu.trim();
    if (p.conductGu?.trim()) grPatch.conduct = p.conductGu.trim();
    if (p.remarksGu?.trim()) grPatch.remarks = p.remarksGu.trim();
    if (Object.keys(grPatch).length > 0) {
      await prisma.generalRegisterEntry
        .updateMany({
          where: {
            schoolId: session.schoolId,
            OR: [
              { studentId: student.id },
              ...(student.grNumber?.trim() ? [{ grNumber: student.grNumber.trim() }] : []),
            ],
          },
          data: grPatch,
        })
        .catch((err) => console.error("GR sync failed:", err));
    }

    const diffLines = computeLcDiffLines(prevDraft, cleaned, !prevRow);
    if (diffLines.length > 0) {
      const summary = diffLines
        .slice(0, 6)
        .map((l) => `${l.field}: ${l.from} → ${l.to}`)
        .join("; ");
      await writeChangeLog({
        actor: session,
        kind: "student",
        action: "lc_update",
        targetId: student.id,
        targetLabel: studentAuditLabel(updatedStudent),
        summary,
        lines: diffLines,
      });
    }

    const history = await getStudentLcHistory(session.schoolId, student.id);

    return NextResponse.json({
      ok: true,
      draft: {
        ...cleaned,
        updatedAt: saved.updatedAt.toISOString(),
      },
      student: updatedStudent,
      history,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PUT /api/certificates/lc-draft failed:", error);
    return NextResponse.json({ error: "Failed to auto-save LC draft" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "certificates");

    const body = (await request.json()) as {
      action?: string;
      studentId?: string;
      packId?: string;
      snapshot?: {
        serialNo?: string;
        outwardNo?: string;
        issueDate?: string;
        leavingDate?: string;
        admissionDate?: string;
        nativeEn?: string;
        nativeGu?: string;
        dob?: string;
        nameEn?: string;
        nameGu?: string;
      };
    };

    if (body.action !== "log_print") {
      return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
    }

    const studentId = (body.studentId || "").trim();
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required" }, { status: 400 });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId: session.schoolId },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const snap = body.snapshot || {};
    const lines: StudentChangeLine[] = [
      { field: "Student", from: "—", to: snap.nameGu || snap.nameEn || studentAuditLabel(student) },
      { field: "LC No.", from: "—", to: snap.serialNo || "—" },
      { field: "Outward No.", from: "—", to: snap.outwardNo || "—" },
      { field: "Admission Date", from: "—", to: snap.admissionDate || "—" },
      { field: "Leaving Date", from: "—", to: snap.leavingDate || "—" },
      { field: "Native Place", from: "—", to: snap.nativeGu || snap.nativeEn || "—" },
      { field: "Issue Date", from: "—", to: snap.issueDate || formatDateDMYSlash(new Date().toISOString()) },
      ...(body.packId ? [{ field: "Pack", from: "—", to: body.packId }] : []),
    ];

    const summary = `LC printed${snap.serialNo ? ` (No. ${snap.serialNo})` : ""}${snap.leavingDate ? ` · Leaving ${snap.leavingDate}` : ""}`;

    await writeChangeLog({
      actor: session,
      kind: "student",
      action: "lc_print",
      targetId: student.id,
      targetLabel: studentAuditLabel(student),
      summary,
      lines,
    });

    const history = await getStudentLcHistory(session.schoolId, student.id);
    return NextResponse.json({ ok: true, history });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/certificates/lc-draft failed:", error);
    return NextResponse.json({ error: "Failed to log LC print" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "certificates");

    const studentId = (new URL(request.url).searchParams.get("studentId") || "").trim();
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required" }, { status: 400 });
    }

    await withLcDraftTable(() =>
      prisma.studentLcDraft.deleteMany({
        where: { schoolId: session.schoolId, studentId },
      }),
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("DELETE /api/certificates/lc-draft failed:", error);
    return NextResponse.json({ error: "Failed to reset LC draft" }, { status: 500 });
  }
}
