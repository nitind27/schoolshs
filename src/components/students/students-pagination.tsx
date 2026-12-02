"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100, 200] as const;

function buildPageNumbers(current: number, totalPages: number): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);

  if (left > 2) pages.push("ellipsis");
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}

export function StudentsPaginationBar({
  page,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
  loading = false,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  loading?: boolean;
}) {
  const [jumpInput, setJumpInput] = useState("");
  const totalPages = Math.max(1, Math.ceil(total / Math.max(pageSize, 1)));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const from = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = total === 0 ? 0 : Math.min(total, safePage * pageSize);
  const pageItems = buildPageNumbers(safePage, totalPages);

  if (total === 0) return null;

  const submitJump = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number.parseInt(jumpInput.trim(), 10);
    if (!Number.isFinite(n)) return;
    const clamped = Math.min(Math.max(1, n), totalPages);
    onPageChange(clamped);
    setJumpInput("");
  };

  return (
    <div className="flex flex-col gap-3 border-t border-slate-200/80 bg-gradient-to-r from-slate-50 via-white to-sky-50/40 px-3 py-3 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
      {/* Left: Range summary + Rows per page */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start sm:gap-4">
        <p className="text-xs font-semibold text-slate-600 tabular-nums">
          કુલ <strong className="text-slate-900">{total.toLocaleString("en-IN")}</strong> માંથી{" "}
          <strong className="text-[#0f294a]">
            {from.toLocaleString("en-IN")}–{to.toLocaleString("en-IN")}
          </strong>{" "}
          બતાવે છે
        </p>

        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <span>પૃષ્ઠ દીઠ:</span>
          <select
            value={pageSize}
            disabled={loading}
            onChange={(e) => onPageSizeChange(Number(e.target.value) || 25)}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-extrabold text-slate-900 outline-none focus:border-teal-600"
            aria-label="Rows per page"
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Right: Responsive Page Buttons + Quick Jump */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          <nav
            aria-label="Pagination"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-2xs"
          >
            <button
              type="button"
              disabled={safePage <= 1 || loading}
              onClick={() => onPageChange(1)}
              aria-label="First page"
              className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none"
            >
              <ChevronsLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={safePage <= 1 || loading}
              onClick={() => onPageChange(safePage - 1)}
              aria-label="Previous page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            {/* Mobile compact indicator */}
            <span className="px-2.5 text-xs font-extrabold text-slate-700 sm:hidden tabular-nums">
              {safePage} / {totalPages}
            </span>

            {/* Tablet / Desktop numbered pills */}
            <div className="hidden sm:flex items-center gap-1">
              {pageItems.map((item, idx) =>
                item === "ellipsis" ? (
                  <span
                    key={`dots-${idx}`}
                    className="px-1.5 text-xs font-bold text-slate-400 select-none"
                  >
                    ...
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    disabled={loading}
                    onClick={() => onPageChange(item)}
                    aria-current={item === safePage ? "page" : undefined}
                    className={cn(
                      "inline-flex h-8 min-w-[2rem] items-center justify-center rounded-lg px-2 text-xs font-extrabold transition tabular-nums",
                      item === safePage
                        ? "bg-gradient-to-r from-[#0f294a] to-[#0d7377] text-white shadow-xs"
                        : "text-slate-700 hover:bg-slate-100",
                    )}
                  >
                    {item}
                  </button>
                ),
              )}
            </div>

            <button
              type="button"
              disabled={safePage >= totalPages || loading}
              onClick={() => onPageChange(safePage + 1)}
              aria-label="Next page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages || loading}
              onClick={() => onPageChange(totalPages)}
              aria-label="Last page"
              className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </nav>

          {totalPages > 4 && (
            <form onSubmit={submitJump} className="inline-flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={totalPages}
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder={`1–${totalPages}`}
                className="h-8 w-16 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-900 outline-none focus:border-teal-600 tabular-nums"
                aria-label="Go to page"
              />
              <button
                type="submit"
                className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-extrabold text-slate-700 hover:border-teal-500 hover:bg-teal-50"
              >
                જાઓ
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
