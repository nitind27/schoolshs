import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  editLinkPasswordMatches,
  readStoredFields,
  signEditLinkToken,
} from "@/lib/student-edit-link";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const body = await request.json();
    const code = String(body.code || "").trim().toUpperCase();
    const password = String(body.password || "").trim();
    if (!code || !password) {
      return mobileJson({ error: "ID and password are required" }, { status: 400 }, origin);
    }

    const link = await prisma.studentEditLink.findUnique({
      where: { code },
      include: {
        schoolClass: { select: { name: true, standard: true, section: true } },
      },
    });
    if (!link || !link.isActive) {
      return mobileJson({ error: "This link is closed or the ID is wrong" }, { status: 401 }, origin);
    }
    if (!editLinkPasswordMatches(link.passwordEnc, password)) {
      return mobileJson({ error: "Wrong password" }, { status: 401 }, origin);
    }

    await prisma.studentEditLink.update({
      where: { id: link.id },
      data: { lastUsedAt: new Date() },
    });

    return mobileJson(
      {
        token: signEditLinkToken(link.id),
        className: link.schoolClass.name,
        standard: link.schoolClass.standard,
        section: link.schoolClass.section,
        fields: readStoredFields(link.fieldsJson),
      },
      undefined,
      origin,
    );
  } catch (error) {
    console.error("[student-edit-link auth]", error);
    return mobileJson({ error: "Could not open the link" }, { status: 500 }, origin);
  }
}
