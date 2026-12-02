import { NextRequest } from "next/server";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { loadReleaseDashboardData } from "@/lib/results/load-release-dashboard";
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
      return mobileJson({ error: "Invalid result link" }, { status: 404 }, origin);
    }

    const user = await resolveReleaseViewer(request, parsed);
    if (!user) {
      return mobileJson(
        { error: "App password verification required" },
        { status: 401 },
        origin,
      );
    }

    const dashboard = await loadReleaseDashboardData(parsed, user);
    if (!dashboard) {
      return mobileJson(
        { error: "Released result not found" },
        { status: 404 },
        origin,
      );
    }

    return mobileJson(dashboard, undefined, origin);
  } catch (e) {
    console.error("[release-link public data GET]", e);
    return mobileJson(
      { error: "Failed to load dashboard data" },
      { status: 500 },
      origin,
    );
  }
}
