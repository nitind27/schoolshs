import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  AuthError,
  requireSchoolAuth,
  verifyPassword,
} from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { passwordRecord, recordPasswordChange } from "@/lib/user-password";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** School staff and students change their own password */
export async function PATCH(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "teacher", "clerk", "ca", "student"]);
    const body = await request.json();
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (!currentPassword || !newPassword) {
      return mobileJson(
        { error: "Current and new password are required" },
        { status: 400 },
        origin,
      );
    }
    const minLen = session.role === "student" ? 6 : 8;
    if (newPassword.length < minLen) {
      return mobileJson(
        { error: `New password must be at least ${minLen} characters` },
        { status: 400 },
        origin,
      );
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      return mobileJson({ error: "Passwords do not match" }, { status: 400 }, origin);
    }

    const user = await prisma.user.findFirst({
      where: { id: session.userId, schoolId: session.schoolId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        schoolId: true,
        passwordHash: true,
      },
    });
    if (!user) {
      return mobileJson({ error: "User not found" }, { status: 404 }, origin);
    }

    if (!verifyPassword(currentPassword, user.passwordHash)) {
      return mobileJson({ error: "Current password is incorrect" }, { status: 400 }, origin);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        ...passwordRecord(newPassword),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });

    await recordPasswordChange({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      schoolId: user.schoolId,
      password: newPassword,
      source: "self_change",
      actorUserId: user.id,
      actorRole: user.role,
      actorName: user.name,
    });

    return mobileJson({ success: true }, undefined, origin);
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("PATCH /api/account/password failed:", e);
    return mobileJson({ error: "Failed to update password" }, { status: 500 }, origin);
  }
}
