import { NextRequest, NextResponse } from "next/server";
import { requireAuth, AuthError } from "@/lib/auth";
import {
  deleteSuperNotice,
  estimateSuperNoticeRecipients,
  listSuperNoticeSchools,
  listSuperNotices,
  normalizeSuperAudience,
  sendSuperNotice,
} from "@/lib/super-notices";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireAuth(["super_admin"]);
    const sp = request.nextUrl.searchParams;

    // Live recipient estimate for the compose form
    if (sp.get("estimate") === "1") {
      const audience = normalizeSuperAudience(sp.get("audience"));
      const targetAll = sp.get("targetAll") !== "0";
      const schoolIds = (sp.get("schoolIds") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const estimate = await estimateSuperNoticeRecipients(audience, targetAll, schoolIds);
      return NextResponse.json({ estimate });
    }

    const [notices, schools] = await Promise.all([listSuperNotices(), listSuperNoticeSchools()]);
    return NextResponse.json({ notices, schools });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[super-notices GET]", e);
    return NextResponse.json({ error: "Failed to load notices" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth(["super_admin"]);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    const title = String(body.title || "").trim().slice(0, 180);
    const message = String(body.message ?? body.body ?? "").trim();
    const imageUrl = String(body.imageUrl || "").trim() || null;
    if (!title) {
      return NextResponse.json(
        { error: "નોટિસનું શીર્ષક (Title) જરૂરી છે" },
        { status: 400 },
      );
    }
    if (!message && !imageUrl) {
      return NextResponse.json(
        { error: "મેસેજ લખો અથવા ઈમેજ અપલોડ કરો / Message or image is required" },
        { status: 400 },
      );
    }
    if (imageUrl && !imageUrl.startsWith("/api/uploads/super-notices/")) {
      return NextResponse.json({ error: "Invalid image" }, { status: 400 });
    }

    const audience = normalizeSuperAudience(body.audience);
    const targetAll = body.targetAll !== false;
    const schoolIds = Array.isArray(body.schoolIds)
      ? body.schoolIds.map((v) => String(v || "").trim()).filter(Boolean)
      : [];
    if (!targetAll && schoolIds.length === 0) {
      return NextResponse.json(
        { error: "ઓછામાં ઓછી એક શાળા પસંદ કરો / Select at least one school" },
        { status: 400 },
      );
    }

    let expiresAt: string | null = null;
    const expiresRaw = String(body.expiresAt || "").trim();
    if (expiresRaw) {
      const parsed = new Date(
        expiresRaw.length === 10 ? `${expiresRaw}T23:59:59.999Z` : expiresRaw,
      );
      if (!Number.isNaN(parsed.getTime())) expiresAt = parsed.toISOString();
    }

    const result = await sendSuperNotice({
      senderId: session.userId,
      senderName: session.name || "Super Admin",
      title,
      message,
      imageUrl,
      audience,
      targetAll,
      schoolIds,
      priority: String(body.priority || "normal"),
      category: String(body.category || "general"),
      showPopup: body.showPopup !== false,
      pinned: body.pinned === true,
      expiresAt,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      noticeId: result.notice.noticeId,
      sentCount: result.sentCount,
      schoolCount: result.schoolCount,
    });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[super-notices POST]", e);
    return NextResponse.json({ error: "Failed to send notice" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await requireAuth(["super_admin"]);
    const id = request.nextUrl.searchParams.get("id")?.trim() || "";
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
    const result = await deleteSuperNotice(id);
    return NextResponse.json({ success: true, ...result });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[super-notices DELETE]", e);
    return NextResponse.json({ error: "Failed to delete notice" }, { status: 500 });
  }
}
