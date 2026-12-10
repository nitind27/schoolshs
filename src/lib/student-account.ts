import { randomInt } from "crypto";
import type { Student } from "@/generated/prisma/client";
import { AuthError } from "@/lib/auth";
import { decryptUserPassword, passwordRecord } from "@/lib/user-password";
import { prisma } from "@/lib/db";

export const STUDENT_TEMPORARY_PASSWORD = "123456";

const WEAK_PINS = new Set([
  "123456",
  "654321",
  "000000",
  "111111",
  "222222",
  "333333",
  "444444",
  "555555",
  "666666",
  "777777",
  "888888",
  "999999",
]);

/** Generate a unique non-trivial 6-digit numeric activation PIN for student login slips. */
export function generateStudentPin(): string {
  for (let i = 0; i < 12; i++) {
    const pin = String(randomInt(100000, 1000000));
    if (!WEAK_PINS.has(pin)) return pin;
  }
  return String(randomInt(100000, 999999));
}

function normalizeStudentEmail(value: string | null | undefined): string | null {
  const email = String(value || "").trim().toLowerCase();
  if (!email) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function buildSyntheticStudentEmail(opts: {
  studentId: string;
  schoolId?: string | null;
  grNumber?: string | null;
}): string {
  const schoolSlug = String(opts.schoolId || "sch")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 12) || "sch";
  const grSlug = String(opts.grNumber || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (grSlug) {
    return `gr.${schoolSlug}.${grSlug}.${opts.studentId.slice(-6).toLowerCase()}@student.local`;
  }
  return `st.${opts.studentId.toLowerCase()}@student.local`;
}

function studentAccountName(student: Pick<Student, "firstName" | "middleName" | "surname">) {
  return [student.firstName, student.middleName, student.surname]
    .filter(Boolean)
    .join(" ")
    .trim();
}

/**
 * Check the globally unique User.email before mutating a student record so a
 * duplicate login cannot leave the student update half-finished.
 */
export async function assertStudentAccountEmailAvailable(
  emailValue: string | null | undefined,
  studentId?: string,
) {
  const email = normalizeStudentEmail(emailValue);
  if (!email) return;

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { studentId: true },
  });
  if (existing && existing.studentId !== studentId) {
    throw new AuthError(
      "This email is already used by another portal account. Enter a different student email.",
      409,
    );
  }
}

/**
 * Keep a portal User account provisioned for every non-archived student:
 * - Uses Student.email when valid, or an internal `@student.local` key when the student has no email
 *   so students without email/phone can log in seamlessly using School Code + GR Number + 6-digit PIN.
 * - New student accounts receive a random 6-digit activation PIN (sealed in passwordEnc + passwordHash).
 */
export async function syncStudentPortalAccount(
  student: Pick<
    Student,
    "id" | "schoolId" | "email" | "firstName" | "middleName" | "surname"
  > & {
    grNumber?: string | null;
    status?: string | null;
  },
) {
  const realEmail = normalizeStudentEmail(student.email);
  const linked = await prisma.user.findUnique({
    where: { studentId: student.id },
  });

  if (student.status === "archived" || !student.schoolId) {
    if (linked?.isActive) {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: linked.id },
          data: { isActive: false },
        }),
        prisma.userSession.updateMany({
          where: { userId: linked.id, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revokeReason: "student_archived",
          },
        }),
      ]);
    }
    return null;
  }

  let resolvedEmail =
    realEmail ||
    (linked?.email?.endsWith("@student.local") ? linked.email : null) ||
    buildSyntheticStudentEmail({
      studentId: student.id,
      schoolId: student.schoolId,
      grNumber: student.grNumber,
    });

  // Guard against edge case where resolvedEmail collides with another user
  const collision = await prisma.user.findUnique({
    where: { email: resolvedEmail },
    select: { id: true, studentId: true },
  });
  if (collision && collision.studentId !== student.id) {
    if (realEmail) {
      throw new AuthError(
        "This email is already used by another portal account. Enter a different student email.",
        409,
      );
    }
    resolvedEmail = `st.${student.id.toLowerCase()}@student.local`;
  }

  const name = studentAccountName(student) || "Student";
  if (!linked) {
    const initialPin = generateStudentPin();
    return prisma.user.create({
      data: {
        email: resolvedEmail,
        ...passwordRecord(initialPin),
        name,
        role: "student",
        schoolId: student.schoolId,
        studentId: student.id,
        isActive: true,
        emailVerified: false,
        mustChangePassword: true,
      },
    });
  }

  const realEmailChanged =
    Boolean(realEmail) &&
    !linked.email.endsWith("@student.local") &&
    linked.email !== realEmail;

  const updateData: Record<string, unknown> = {
    email: resolvedEmail,
    name,
    schoolId: student.schoolId,
    role: "student",
    isActive: true,
  };

  if (realEmailChanged) {
    const nextPin = generateStudentPin();
    Object.assign(updateData, {
      ...passwordRecord(nextPin),
      emailVerified: false,
      emailVerifiedAt: null,
      emailVerificationToken: null,
      emailVerificationExpires: null,
      mustChangePassword: true,
      passwordChangedAt: null,
    });
  }

  const updated = await prisma.user.update({
    where: { id: linked.id },
    data: updateData,
  });

  if (realEmailChanged) {
    await prisma.userSession.updateMany({
      where: { userId: linked.id, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokeReason: "student_email_changed",
      },
    });
  }

  return updated;
}

/**
 * Return an activated student's decrypted self-chosen password (admin-only visibility).
 */
export function readStudentSelfPassword(user: {
  mustChangePassword: boolean;
  emailVerified: boolean;
  passwordEnc?: string | null;
} | null | undefined): string | null {
  if (!user || user.mustChangePassword || !user.emailVerified) {
    return null;
  }
  return decryptUserPassword(user.passwordEnc);
}

/**
 * Inspect student activation state without ever exposing a student's chosen personal password.
 */
export function readStudentPinState(user: {
  mustChangePassword: boolean;
  emailVerified: boolean;
  passwordEnc?: string | null;
} | null | undefined): {
  hasAccount: boolean;
  isActivated: boolean;
  mustChangePassword: boolean;
  isLegacyTemp: boolean;
  pendingPin: string | null;
} {
  if (!user) {
    return {
      hasAccount: false,
      isActivated: false,
      mustChangePassword: true,
      isLegacyTemp: false,
      pendingPin: null,
    };
  }
  const isActivated = !user.mustChangePassword && user.emailVerified;
  if (isActivated) {
    return {
      hasAccount: true,
      isActivated: true,
      mustChangePassword: false,
      isLegacyTemp: false,
      pendingPin: null,
    };
  }
  const decrypted = decryptUserPassword(user.passwordEnc);
  const isLegacyTemp = !decrypted || decrypted === STUDENT_TEMPORARY_PASSWORD;
  return {
    hasAccount: true,
    isActivated: false,
    mustChangePassword: true,
    isLegacyTemp,
    pendingPin: isLegacyTemp ? null : decrypted,
  };
}

/**
 * Issue or reset a student's unique 6-digit activation PIN so they can log in with
 * School Code + GR Number + PIN (without needing email or phone).
 */
export async function issueStudentLoginPin(
  student: Pick<
    Student,
    "id" | "schoolId" | "email" | "firstName" | "middleName" | "surname"
  > & {
    grNumber?: string | null;
    status?: string | null;
  },
  opts?: { onlyIfMissingOrLegacy?: boolean },
): Promise<{ userId: string; pin: string | null; skippedActivated: boolean }> {
  const existing = await syncStudentPortalAccount(student);
  if (!existing) {
    throw new AuthError("Student account cannot be provisioned (missing school or archived)", 400);
  }

  const state = readStudentPinState(existing);
  if (opts?.onlyIfMissingOrLegacy) {
    if (state.isActivated) {
      return { userId: existing.id, pin: null, skippedActivated: true };
    }
    if (state.pendingPin && !state.isLegacyTemp) {
      return { userId: existing.id, pin: state.pendingPin, skippedActivated: false };
    }
  }

  const nextPin = generateStudentPin();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: existing.id },
      data: {
        ...passwordRecord(nextPin),
        isActive: true,
        emailVerified: false,
        emailVerifiedAt: null,
        emailVerificationToken: null,
        emailVerificationExpires: null,
        mustChangePassword: true,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    }),
    prisma.userSession.updateMany({
      where: { userId: existing.id, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokeReason: "student_pin_reset",
      },
    }),
  ]);

  return { userId: existing.id, pin: nextPin, skippedActivated: false };
}
