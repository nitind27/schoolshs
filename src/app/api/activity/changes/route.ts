import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";

export type ChangeDetailLine = { field: string; from: string; to: string };

function parseDetailJson(raw: string | null): ChangeDetailLine[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item) => ({
        field: String(item.field ?? ""),
        from: String(item.from ?? ""),
        to: String(item.to ?? ""),
      }))
      .filter((item) => item.field || item.to || item.from);
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk"]);
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind");
    const action = searchParams.get("action");
    const daysParam = Number.parseInt(searchParams.get("days") || "", 10);
    const limitParam = Number.parseInt(searchParams.get("limit") || "150", 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 25), 300) : 150;
    const q = String(searchParams.get("q") || "").trim();

    const where: {
      schoolId: string;
      kind?: string;
      action?: string;
      createdAt?: { gte: Date };
      OR?: {
        targetLabel?: { contains: string };
        actorName?: { contains: string };
        actorRole?: { contains: string };
        summary?: { contains: string };
      }[];
    } = { schoolId: session.schoolId };

    if (kind === "student" || kind === "marks") where.kind = kind;
    if (action && ["update", "deactivate", "activate", "delete"].includes(action)) {
      where.action = action;
    }
    if (Number.isFinite(daysParam) && daysParam > 0 && daysParam <= 365) {
      where.createdAt = {
        gte: new Date(Date.now() - daysParam * 24 * 60 * 60 * 1000),
      };
    }
    if (q) {
      where.OR = [
        { targetLabel: { contains: q } },
        { actorName: { contains: q } },
        { actorRole: { contains: q } },
        { summary: { contains: q } },
      ];
    }

    const [rows, totalCount, studentCount, marksCount] = await Promise.all([
      prisma.changeLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.changeLog.count({ where: { schoolId: session.schoolId } }),
      prisma.changeLog.count({ where: { schoolId: session.schoolId, kind: "student" } }),
      prisma.changeLog.count({ where: { schoolId: session.schoolId, kind: "marks" } }),
    ]);

    return NextResponse.json({
      summary: {
        total: totalCount,
        student: studentCount,
        marks: marksCount,
      },
      changes: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        actorName: row.actorName,
        actorRole: row.actorRole,
        kind: row.kind,
        action: row.action,
        targetId: row.targetId,
        targetLabel: row.targetLabel,
        summary: row.summary,
        details: parseDetailJson(row.detailJson),
      })),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "Failed to load change log" }, { status: 500 });
  }
}
