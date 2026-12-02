"use client";

import { useMemo, useSyncExternalStore } from "react";
import QRCode from "qrcode";

const LIVE_PUBLIC_APP_URL = "https://school.codeatinfotech.com";

const subscribeNoop = () => () => {};
const getClientOrigin = () =>
  typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";
const getServerOrigin = () => "";

function buildVerifyUrl(token: string, clientOrigin: string): string {
  const path = `/verify/result/${encodeURIComponent(token)}`;
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (configured && !/localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(configured)) {
    return `${configured}${path}`;
  }
  if (
    clientOrigin &&
    !/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|$)/i.test(clientOrigin)
  ) {
    return `${clientOrigin.replace(/\/+$/, "")}${path}`;
  }
  return `${LIVE_PUBLIC_APP_URL}${path}`;
}

function buildQrSvgPath(url: string): { size: number; path: string } | null {
  try {
    const qr = QRCode.create(url, { errorCorrectionLevel: "L" });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const quiet = 1;
    let d = "";
    for (let r = 0; r < count; r += 1) {
      let runStart = -1;
      for (let c = 0; c <= count; c += 1) {
        const dark = c < count ? Boolean(data[r * count + c]) : false;
        if (dark && runStart === -1) {
          runStart = c;
        } else if (!dark && runStart !== -1) {
          d += `M${runStart + quiet} ${r + quiet}h${c - runStart}v1h-${c - runStart}z`;
          runStart = -1;
        }
      }
    }
    return { size: count + quiet * 2, path: d };
  } catch {
    return null;
  }
}

export function ResultVerifyQr({
  token,
  sizeMm = 16,
  color = "#111827",
  caption = "ચકાસણી QR",
  subCaption,
  showCaption = true,
  layout = "vertical",
  className = "",
}: {
  token?: string | null;
  sizeMm?: number;
  color?: string;
  caption?: string;
  subCaption?: string;
  showCaption?: boolean;
  layout?: "vertical" | "horizontal";
  className?: string;
}) {
  const cleanToken = String(token || "").trim();
  const origin = useSyncExternalStore(subscribeNoop, getClientOrigin, getServerOrigin);

  const svgData = useMemo(() => {
    if (!cleanToken) return null;
    return buildQrSvgPath(buildVerifyUrl(cleanToken, origin));
  }, [cleanToken, origin]);

  if (!cleanToken) return null;

  const isHorizontal = layout === "horizontal" && showCaption && Boolean(caption);

  const qrBox = (
    <div
      style={{
        width: `${sizeMm}mm`,
        height: `${sizeMm}mm`,
        padding: "0.55mm",
        background: "#ffffff",
        border: `0.9pt solid ${color}`,
        borderRadius: "1mm",
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        overflow: "hidden",
      }}
    >
      {svgData ? (
        <svg
          viewBox={`0 0 ${svgData.size} ${svgData.size}`}
          style={{ width: "100%", height: "100%", display: "block" }}
          shapeRendering="crispEdges"
          role="img"
          aria-label="Result verification QR"
        >
          <rect width={svgData.size} height={svgData.size} fill="#ffffff" />
          <path d={svgData.path} fill={color} />
        </svg>
      ) : (
        <span style={{ fontSize: "7px", fontWeight: 700, color }}>QR</span>
      )}
    </div>
  );

  if (isHorizontal) {
    return (
      <div
        className={`rc-verify-qr rc-verify-qr-horizontal ${className}`.trim()}
        style={{
          display: "inline-flex",
          flexDirection: "row",
          alignItems: "center",
          gap: "2mm",
          padding: "0.9mm 1.8mm 0.9mm 0.9mm",
          background: "rgba(255, 255, 255, 0.92)",
          border: `0.85pt solid ${color}`,
          borderRadius: "1.4mm",
          boxSizing: "border-box",
          flexShrink: 0,
        }}
        title="Scan with Google Lens or camera to verify official school result"
      >
        {qrBox}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "flex-start",
            gap: "0.5mm",
            textAlign: "left",
          }}
        >
          <span
            style={{
              fontSize: sizeMm >= 18 ? "8.8px" : "7.8px",
              fontWeight: 900,
              lineHeight: 1.15,
              color,
              whiteSpace: "nowrap",
            }}
          >
            {caption}
          </span>
          {subCaption ? (
            <span
              style={{
                fontSize: sizeMm >= 18 ? "7.2px" : "6.5px",
                fontWeight: 700,
                lineHeight: 1.15,
                color,
                opacity: 0.85,
                whiteSpace: "nowrap",
              }}
            >
              {subCaption}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rc-verify-qr ${className}`.trim()}
      style={{
        display: "inline-flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "1.5px",
        flexShrink: 0,
      }}
      title="Scan with Google Lens or camera to verify official school result"
    >
      {qrBox}
      {showCaption && caption ? (
        <span
          style={{
            fontSize: sizeMm <= 14 ? "6.6px" : "7.5px",
            fontWeight: 800,
            lineHeight: 1.1,
            color,
            letterSpacing: "0.01em",
            whiteSpace: "nowrap",
          }}
        >
          {caption}
        </span>
      ) : null}
    </div>
  );
}
