import { NextRequest, NextResponse } from "next/server";
import { requireAuth, AuthError } from "@/lib/auth";
import {
  GUJARATI_FONT_PROFILES,
  convertLegacyGujarati,
  type GujaratiFontProfile,
} from "@/lib/gujarati-font";
import { convertExcelBuffer } from "@/lib/gujarati-font/excel-convert";

const MAX_BYTES = 15 * 1024 * 1024;
const VALID = new Set(GUJARATI_FONT_PROFILES.map((p) => p.id));

function parseProfile(raw: string | null): GujaratiFontProfile {
  const id = (raw || "auto").toLowerCase() as GujaratiFontProfile;
  return VALID.has(id) ? id : "auto";
}

export async function GET() {
  try {
    await requireAuth(["super_admin"]);
    return NextResponse.json({ profiles: GUJARATI_FONT_PROFILES });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAuth(["super_admin"]);

    const contentType = req.headers.get("content-type") || "";

    // JSON: paste / preview convert
    if (contentType.includes("application/json")) {
      const body = (await req.json()) as {
        text?: string;
        profile?: string;
      };
      const profile = parseProfile(body.profile ?? null);
      const text = String(body.text ?? "");
      const converted = convertLegacyGujarati(text, profile);
      return NextResponse.json({
        profile,
        original: text,
        converted,
        changed: converted !== text,
      });
    }

    const form = await req.formData();
    const profile = parseProfile(String(form.get("profile") || "auto"));
    const file = form.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Excel file required" }, { status: 400 });
    }

    const name = file.name || "upload.xlsx";
    const lower = name.toLowerCase();
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
      return NextResponse.json(
        { error: "Only .xlsx / .xls Excel files are supported" },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "File too large (max 15 MB)" },
        { status: 400 }
      );
    }

    const ab = await file.arrayBuffer();
    const input = Buffer.from(ab);

    // .xls (BIFF) is not supported by exceljs write path — reject clearly
    if (lower.endsWith(".xls") && !lower.endsWith(".xlsx")) {
      return NextResponse.json(
        {
          error:
            "Legacy .xls not supported. Save as .xlsx in Excel, then upload again.",
        },
        { status: 400 }
      );
    }

    const { buffer, stats } = await convertExcelBuffer(input, profile);
    const outName = name.replace(/\.xlsx$/i, "") + "-unicode.xlsx";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${outName}"`,
        "X-Convert-Sheets": String(stats.sheets),
        "X-Convert-Scanned": String(stats.cellsScanned),
        "X-Convert-Changed": String(stats.cellsChanged),
        "X-Convert-Samples": encodeURIComponent(JSON.stringify(stats.samples)),
      },
    });
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("[gujarati-unicode]", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Convert failed" },
      { status: 500 }
    );
  }
}
