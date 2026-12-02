import { NextRequest } from "next/server";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { loadReleaseHeaderInfo } from "@/lib/results/load-release-dashboard";
import {
  resolveResultReleaseToken,
  resolveReleaseViewer,
} from "@/lib/results/resolve-release-token";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const origin = request.headers.get("origin");
  try {
    const { token } = await params;
    const parsed = await resolveResultReleaseToken(token);
    if (!parsed) {
      return mobileJson(
        { error: "Invalid or expired result link" },
        { status: 404 },
        origin,
      );
    }

    const header = await loadReleaseHeaderInfo(parsed);
    if (!header) {
      return mobileJson(
        { error: "Exam result link not found" },
        { status: 404 },
        origin,
      );
    }

    const viewer = await resolveReleaseViewer(request, parsed);
    const cleanToken = encodeURIComponent(token.trim());
    const canonicalPath = `/staff-result/${cleanToken}`;

    return mobileJson(
      {
        unlocked: Boolean(viewer),
        requiresLogin: !viewer,
        viewer,
        header,
        canonicalPath,
        loginPath: `/login?next=${encodeURIComponent(canonicalPath)}`,
      },
      undefined,
      origin,
    );
  } catch (e) {
    console.error("[release-link public header GET]", e);
    return mobileJson(
      { error: "Failed to load release link" },
      { status: 500 },
      origin,
    );
  }
}
