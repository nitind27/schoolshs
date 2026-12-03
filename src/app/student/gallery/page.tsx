"use client";

import { useEffect, useState } from "react";
import { Images, ArrowLeft, Calendar, X, ChevronLeft, ChevronRight } from "lucide-react";
import {
  useStudentData,
  StudentLoading,
  StudentError,
  StudentPageHeader,
  StudentSection,
  StudentEmptyState,
} from "@/components/student-portal/student-portal-ui";

type GalleryMedia = {
  id: string;
  url: string;
  kind: "image" | "video";
  originalName: string | null;
};

type GalleryEventSummary = {
  id: string;
  activityName: string;
  eventDate: string;
  titleCount: number;
  imageCount: number;
  coverUrl: string | null;
};

type GalleryEventDetail = {
  id: string;
  activityName: string;
  eventDate: string;
  titles: {
    id: string;
    title: string;
    images: GalleryMedia[];
  }[];
};

export default function StudentGalleryPage() {
  const { loading: ctxLoading, error: ctxError } = useStudentData();
  const [enabled, setEnabled] = useState(true);
  const [events, setEvents] = useState<GalleryEventSummary[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<GalleryEventDetail | null>(null);
  const [fetching, setFetching] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const [lightboxList, setLightboxList] = useState<GalleryMedia[]>([]);
  const [lightboxIdx, setLightboxIdx] = useState<number>(-1);

  useEffect(() => {
    const id = window.setTimeout(async () => {
      setFetching(true);
      try {
        const res = await fetch("/api/student-portal/gallery", { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          setEnabled(json.enabled !== false);
          setEvents(json.events || []);
        }
      } finally {
        setFetching(false);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const openEvent = async (eventId: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/api/student-portal/gallery?eventId=${encodeURIComponent(eventId)}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const json = await res.json();
        setSelectedEvent(json.event || null);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  if (ctxLoading) return <StudentLoading />;
  if (ctxError) return <StudentError message={ctxError} />;

  const activeLightbox = lightboxIdx >= 0 ? lightboxList[lightboxIdx] : null;

  return (
    <div className="space-y-6 max-w-6xl pb-10">
      <StudentPageHeader
        backHref="/student"
        backLabel="ડેશબોર્ડ / Dashboard"
        icon={Images}
        title="શાળા ફોટો ગેલેરી / School Gallery"
        subtitle="વાર્ષિક ઉત્સવ, રમતગમત, પ્રવાસ અને શાળાકીય કાર્યક્રમોની યાદગાર તસવીરો"
        action={
          selectedEvent ? (
            <button
              type="button"
              onClick={() => setSelectedEvent(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              બધા આલ્બમ જુઓ
            </button>
          ) : null
        }
      />

      {!enabled ? (
        <StudentSection title="શાળા ગેલેરી" icon={Images}>
          <StudentEmptyState
            icon={Images}
            title="આ શાળા માટે ગેલેરી સુવિધા સક્રિય નથી"
            description="શાળા એડમિન દ્વારા ગેલેરી ચાલુ કરવામાં આવે ત્યારે ફોટા અહીં દેખાશે."
          />
        </StudentSection>
      ) : fetching || detailLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          ફોટો ગેલેરી લોડ થઈ રહી છે...
        </div>
      ) : selectedEvent ? (
        <StudentSection
          title={selectedEvent.activityName}
          description={`તારીખ: ${selectedEvent.eventDate}`}
          icon={Images}
        >
          {selectedEvent.titles.length === 0 ? (
            <StudentEmptyState
              icon={Images}
              title="આ કાર્યક્રમમાં હજી કોઈ ફોટા નથી"
            />
          ) : (
            <div className="space-y-6">
              {selectedEvent.titles.map((grp) => (
                <div key={grp.id}>
                  <h3 className="mb-3 text-sm font-extrabold text-teal-800">
                    {grp.title} ({grp.images.length})
                  </h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {grp.images.map((media, idx) => (
                      <div
                        key={media.id}
                        className="group relative aspect-square overflow-hidden rounded-2xl border border-slate-200 bg-slate-100"
                      >
                        {media.kind === "video" ? (
                          <video
                            src={media.url}
                            controls
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const imgs = grp.images.filter((m) => m.kind === "image");
                              const pos = imgs.findIndex((m) => m.id === media.id);
                              setLightboxList(imgs);
                              setLightboxIdx(pos >= 0 ? pos : idx);
                            }}
                            className="h-full w-full block"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={media.url}
                              alt={media.originalName || grp.title}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </StudentSection>
      ) : events.length === 0 ? (
        <StudentSection title="શાળા ફોટો આલ્બમ" icon={Images}>
          <StudentEmptyState
            icon={Images}
            title="હજી કોઈ ફોટો આલ્બમ અપલોડ થયો નથી"
            description="શાળાના કાર્યક્રમોના ફોટા અપલોડ થશે એટલે અહીં દેખાશે."
          />
        </StudentSection>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => void openEvent(ev.id)}
              className="group overflow-hidden rounded-3xl border border-slate-200 bg-white text-left shadow-xs transition hover:border-teal-300 hover:shadow-md"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                {ev.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={ev.coverUrl}
                    alt={ev.activityName}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-300">
                    <Images className="h-12 w-12" />
                  </div>
                )}
              </div>
              <div className="p-4">
                <h3 className="font-extrabold text-slate-900 group-hover:text-teal-700">
                  {ev.activityName}
                </h3>
                <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {ev.eventDate}
                  </span>
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-bold text-teal-800">
                    {ev.imageCount} ફોટા
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {activeLightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <button
            type="button"
            onClick={() => setLightboxIdx(-1)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
            aria-label="Close lightbox"
          >
            <X className="h-5 w-5" />
          </button>

          {lightboxList.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setLightboxIdx((i) => (i - 1 + lightboxList.length) % lightboxList.length)
              }
              className="absolute left-3 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25"
              aria-label="Previous photo"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeLightbox.url}
            alt={activeLightbox.originalName || "Gallery photo"}
            className="max-h-[85vh] max-w-full rounded-2xl object-contain"
          />

          {lightboxList.length > 1 && (
            <button
              type="button"
              onClick={() => setLightboxIdx((i) => (i + 1) % lightboxList.length)}
              className="absolute right-3 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25"
              aria-label="Next photo"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
