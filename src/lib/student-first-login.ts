import { AuthError, verifyPassword } from "@/lib/auth";
import { passwordRecord, recordPasswordChange } from "@/lib/user-password";
import { prisma } from "@/lib/db";
import {
  createVerificationOtp,
  hashOtp,
  verificationExpiry,
  verifyOtpCode,
} from "@/lib/email-verification";
import { buildStudentFirstLoginOtpEmail } from "@/lib/email-templates";
import { sendMail } from "@/lib/mail";
import {
  getSmtpConfigIssue,
  isEmailEnabled,
} from "@/lib/platform-settings";
import { STUDENT_TEMPORARY_PASSWORD } from "@/lib/student-account";
import {
  isPlaystoreDemoStudent,
  PLAYSTORE_DEMO_STUDENT_OTP,
} from "@/lib/playstore-demo-student";

const DEMO_OTP_TTL_MS = 365 * 24 * 60 * 60 * 1000;

const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;

type StudentSetupUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  passwordHash: string;
  emailVerified: boolean;
  mustChangePassword: boolean;
  emailVerificationToken: string | null;
  emailVerificationExpires: Date | null;
  school: { id: string; code: string; name: string } | null;
  student: { grNumber: string | null } | null;
};

const setupUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  passwordHash: true,
  emailVerified: true,
  mustChangePassword: true,
  emailVerificationToken: true,
  emailVerificationExpires: true,
  school: { select: { id: true, code: true, name: true } },
  student: { select: { grNumber: true } },
} as const;

export async function loadStudentSetupUser(
  identifier: string,
  schoolCode?: string | null,
): Promise<StudentSetupUser | null> {
  const clean = String(identifier || "").trim();
  if (!clean) return null;

  if (clean.includes("@")) {
    return prisma.user.findUnique({
      where: { email: clean.toLowerCase() },
      select: setupUserSelect,
    });
  }

  const code = String(schoolCode || "").trim().toUpperCase();
  if (!code) {
    throw new AuthError("GR નંબર માટે શાળા કોડ દાખલ કરો / School code is required with GR Number", 400);
  }
  const school = await prisma.school.findFirst({
    where: { code, isActive: true },
    select: { id: true },
  });
  if (!school) return null;

  const matches = await prisma.student.findMany({
    where: {
      schoolId: school.id,
      grNumber: clean,
      status: { not: "archived" },
    },
    take: 2,
    select: { id: true },
  });
  if (matches.length !== 1) return null;

  return prisma.user.findUnique({
    where: { studentId: matches[0]!.id },
    select: setupUserSelect,
  });
}

function assertStudentSetupAccount(user: StudentSetupUser | null): asserts user is StudentSetupUser {
  if (!user || user.role !== "student") {
    throw new AuthError("Invalid student ID or password", 401);
  }
  if (!user.mustChangePassword && user.emailVerified) {
    throw new AuthError("Student account setup is already complete. Sign in normally.", 400);
  }
}

export async function sendStudentFirstLoginOtp(
  user: Pick<StudentSetupUser, "id" | "email" | "name" | "school">,
) {
  if (isPlaystoreDemoStudent(user.email)) {
    const expires = new Date(Date.now() + DEMO_OTP_TTL_MS);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: false,
        emailVerifiedAt: null,
        emailVerificationToken: hashOtp(PLAYSTORE_DEMO_STUDENT_OTP),
        emailVerificationExpires: expires,
      },
    });
    return { sent: true as const, expires };
  }

  if (!(await isEmailEnabled())) {
    const issue = await getSmtpConfigIssue();
    throw new AuthError(
      issue ||
        "Email OTP service is not configured. Contact your school administrator.",
      503,
    );
  }

  const otp = createVerificationOtp();
  const expires = verificationExpiry();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: false,
      emailVerifiedAt: null,
      emailVerificationToken: hashOtp(otp),
      emailVerificationExpires: expires,
    },
  });

  const template = buildStudentFirstLoginOtpEmail({
    name: user.name,
    schoolName: user.school?.name,
    otp,
    expiresMinutes: OTP_TTL_MS / 60000,
  });
  await sendMail({
    to: user.email,
    subject: template.subject,
    html: template.html,
    text: template.text,
  });
  return { sent: true as const, expires };
}

export async function ensureStudentFirstLoginOtp(
  user: Pick<
    StudentSetupUser,
    "id" | "email" | "name" | "school" | "emailVerificationToken" | "emailVerificationExpires"
  >,
) {
  if (
    user.emailVerificationToken &&
    user.emailVerificationExpires &&
    user.emailVerificationExpires > new Date()
  ) {
    return { sent: false as const, alreadySent: true as const };
  }
  return sendStudentFirstLoginOtp(user);
}

export async function resendStudentFirstLoginOtp(
  identifier: string,
  currentPassword: string,
  schoolCode?: string | null,
) {
  const user = await loadStudentSetupUser(identifier, schoolCode);
  assertStudentSetupAccount(user);
  if (!verifyPassword(currentPassword, user.passwordHash)) {
    throw new AuthError("Invalid student ID or password", 401);
  }

  if (!isPlaystoreDemoStudent(user.email)) {
    const earliestResendExpiry = new Date(
      Date.now() + OTP_TTL_MS - OTP_RESEND_COOLDOWN_MS,
    );
    if (
      user.emailVerificationToken &&
      user.emailVerificationExpires &&
      user.emailVerificationExpires > earliestResendExpiry
    ) {
      throw new AuthError("Please wait one minute before requesting another OTP.", 429);
    }
  }
  return sendStudentFirstLoginOtp(user);
}

export async function completeStudentFirstLogin(input: {
  identifier?: string;
  email?: string;
  schoolCode?: string | null;
  currentPassword: string;
  otp?: string;
  newPassword: string;
  confirmPassword: string;
}) {
  const rawIdentifier = String(input.identifier || input.email || "").trim();
  const user = await loadStudentSetupUser(rawIdentifier, input.schoolCode);
  assertStudentSetupAccount(user);

  if (!verifyPassword(input.currentPassword, user.passwordHash)) {
    throw new AuthError("ખોટો GR નંબર / ઈમેલ અથવા લોગિન PIN / Invalid ID or PIN", 401);
  }

  const demoAccount = isPlaystoreDemoStudent(user.email);
  if (demoAccount) {
    const otp = String(input.otp || "").replace(/\D/g, "");
    if (otp.length !== 6) throw new AuthError("Enter the 6-digit OTP from your email.", 400);
    const demoOtpOk = otp === PLAYSTORE_DEMO_STUDENT_OTP;
    if (!demoOtpOk) {
      if (!user.emailVerificationExpires || user.emailVerificationExpires < new Date()) {
        throw new AuthError("OTP expired. Request a new OTP.", 400);
      }
      if (!verifyOtpCode(otp, user.emailVerificationToken)) {
        throw new AuthError("Invalid OTP. Check the email code and try again.", 400);
      }
    }
  } else {
    // Reject legacy shared "123456" password — student must use their unique 6-digit printed PIN
    if (input.currentPassword === STUDENT_TEMPORARY_PASSWORD) {
      throw new AuthError(
        "સુરક્ષા માટે સામાન્ય 123456 પાસવર્ડથી એક્ટિવેશન બંધ છે. વર્ગ શિક્ષક પાસેથી 6-અંકનો વ્યક્તિગત PIN મેળવો.",
        403,
      );
    }
  }

  const newPassword = input.newPassword;
  if (newPassword.length < 6 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    throw new AuthError(
      "નવો પાસવર્ડ ઓછામાં ઓછા 6 અક્ષરનો હોવો જોઈએ અને તેમાં 1 અક્ષર અને 1 અંક હોવો જરૂરી છે.",
      400,
    );
  }
  if (newPassword === STUDENT_TEMPORARY_PASSWORD) {
    throw new AuthError("નવો પાસવર્ડ 123456 ન રાખી શકાય. તમારો અલગ પાસવર્ડ પસંદ કરો.", 400);
  }
  if (newPassword !== input.confirmPassword) {
    throw new AuthError("નવો પાસવર્ડ અને કન્ફર્મ પાસવર્ડ સરખા નથી.", 400);
  }
  if (verifyPassword(newPassword, user.passwordHash)) {
    throw new AuthError("નવો પાસવર્ડ તમારા 6-અંકના PIN થી અલગ હોવો જોઈએ.", 400);
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        ...passwordRecord(newPassword),
        emailVerified: true,
        emailVerifiedAt: new Date(),
        emailVerificationToken: null,
        emailVerificationExpires: null,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    }),
    prisma.userSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokeReason: "student_first_login_completed",
      },
    }),
  ]);

  await recordPasswordChange({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    schoolId: user.school?.id ?? null,
    password: newPassword,
    source: "self_change",
    actorUserId: user.id,
    actorRole: user.role,
    actorName: user.name,
  });

  return {
    ok: true as const,
    email: user.email,
    grNumber: user.student?.grNumber ?? null,
    schoolCode: user.school?.code ?? null,
    keepPassword: false as const,
  };
}
