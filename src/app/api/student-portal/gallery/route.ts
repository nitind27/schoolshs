import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireStudentAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { galleryImagePublicUrl, galleryMediaKind } from "@/lib/gallery";
import { schoolHasFeature } from "@/lib/school-feature-access";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** GET /api/student-portal/gallery — read-only school photo/video gallery for students */
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();
    const eventId = (request.nextUrl.searchParams.get("eventId") || "").trim();

    const enabled = await schoolHasFeature(session.schoolId, "gallery");
    if (!enabled) {
      return mobileJson({ enabled: false, events: [] }, undefined, origin);
    }

    if (eventId) {
      const event = await prisma.galleryEvent.findFirst({
        where: { id: eventId, schoolId: session.schoolId },
        include: {
          titles: {
            orderBy: { createdAt: "asc" },
            include: {
              images: {
                orderBy: { createdAt: "asc" },
                select: {
                  id: true,
                  filePath: true,
                  originalName: true,
                  createdAt: true,
                },
              },
            },
          },
        },
      });
      if (!event) {
        return mobileJson({ error: "Gallery event not found" }, { status: 404 }, origin);
      }
      return mobileJson(
        {
          enabled: true,
          event: {
            id: event.id,
            activityName: event.activityName,
            eventDate: event.eventDate,
            titles: event.titles.map((t) => ({
              id: t.id,
              title: t.title,
              images: t.images.map((img) => ({
                id: img.id,
                url: galleryImagePublicUrl(img.filePath),
                kind: galleryMediaKind(img.filePath),
                originalName: img.originalName,
              })),
            })),
          },
        },
        undefined,
        origin,
      );
    }

    const events = await prisma.galleryEvent.findMany({
      where: { schoolId: session.schoolId },
      orderBy: [{ eventDate: "desc" }, { createdAt: "desc" }],
      take: 40,
      include: {
        titles: {
          orderBy: { createdAt: "asc" },
          include: {
            images: {
              orderBy: { createdAt: "asc" },
              take: 8,
              select: { id: true, filePath: true, originalName: true },
            },
            _count: { select: { images: true } },
          },
        },
      },
    });

    return mobileJson(
      {
        enabled: true,
        events: events.map((e) => {
          let coverUrl: string | null = null;
          for (const t of e.titles) {
            const firstImg = t.images.find((i) => galleryMediaKind(i.filePath) === "image");
            if (firstImg) {
              coverUrl = galleryImagePublicUrl(firstImg.filePath);
              break;
            }
          }
          return {
            id: e.id,
            activityName: e.activityName,
            eventDate: e.eventDate,
            titleCount: e.titles.length,
            imageCount: e.titles.reduce((acc, t) => acc + t._count.images, 0),
            coverUrl,
            titles: e.titles.map((t) => ({
              id: t.id,
              title: t.title,
              count: t._count.images,
              previewImages: t.images.map((img) => ({
                id: img.id,
                url: galleryImagePublicUrl(img.filePath),
                kind: galleryMediaKind(img.filePath),
                originalName: img.originalName,
              })),
            })),
          };
        }),
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("student-portal gallery GET:", error);
    return mobileJson({ error: "Failed to load gallery" }, { status: 500 }, origin);
  }
}
