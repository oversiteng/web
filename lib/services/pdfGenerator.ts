import PDFDocument from "pdfkit";
import fs from "node:fs";
import path from "node:path";

function resolveWatermarkLogoPath(): string | null {
  const candidates = [
    path.join(process.cwd(), "public", "assets", "app-icons", "oversite_logo.png"),
    path.join(process.cwd(), "public", "assets", "app-icons", "oversite_icon180x180.png"),
    path.join(process.cwd(), "public", "assets", "images", "logo", "app-logo.png"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ p)) return p;
  }
  return null;
}

async function resolvePdfImageBuffer(url: string): Promise<Buffer | null> {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (/\.pdf($|\?)/i.test(trimmed)) return null;

  try {
    if (trimmed.startsWith("data:image/")) {
      const base64 = trimmed.split(",")[1];
      return base64 ? Buffer.from(base64, "base64") : null;
    }

    if (trimmed.startsWith("/")) {
      const localPath = path.join(process.cwd(), "public", trimmed.replace(/^\/+/, ""));
      if (fs.existsSync(localPath)) {
        return fs.readFileSync(localPath);
      }
      return null;
    }

    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(trimmed, { signal: controller.signal });
        if (!res.ok) return null;
        const ct = res.headers.get("content-type") || "";
        if (!ct.includes("image/")) return null;
        return Buffer.from(await res.arrayBuffer());
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    return null;
  }
  return null;
}

export interface PdfMilestoneInput {
  title: string;
  status: string;
  completionPct: number;
  description?: string | null;
  agentNote?: string | null;
  structuredData?: Record<string, string>;
  mediaUrls?: string[];
}

export interface PdfMediaInput {
  url: string;
  caption?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface ReportPdfInput {
  reportId: string;
  watermarkCode: string;
  taskTitle: string;
  moduleType: string;
  locationAddress: string;
  operativeCode: string;
  status: string;
  severity: string;
  completionPct: number;
  summary: string | null;
  findings: string | null;
  officialNotes: string | null;
  measurements: unknown;
  checklist: unknown;
  compiledAt: string;
  milestones?: PdfMilestoneInput[];
  media?: PdfMediaInput[];
}

export async function generateWatermarkedReportPdf(
  input: ReportPdfInput
): Promise<Buffer> {
  // Pre-resolve all milestone & report images asynchronously before PDFKit sync drawing
  const milestoneImages = new Map<string, Buffer>();
  const allUrls = new Set<string>();
  for (const ms of input.milestones || []) {
    for (const u of ms.mediaUrls || []) allUrls.add(u);
  }
  for (const m of input.media || []) {
    if (m.url) allUrls.add(m.url);
  }

  await Promise.all(
    Array.from(allUrls).map(async (u) => {
      const buf = await resolvePdfImageBuffer(u);
      if (buf) milestoneImages.set(u, buf);
    })
  );

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 48,
      info: {
        Title: `Oversite Inspection Report - ${input.taskTitle}`,
        Author: "Oversite.ng",
        Subject: `Report ${input.watermarkCode}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const logoPath = resolveWatermarkLogoPath();

    const drawWatermark = () => {
      doc.save();
      doc.rotate(-35, { origin: [297, 421] });
      if (logoPath) {
        try {
          doc.opacity(0.08);
          doc.image(logoPath, 197, 290, { fit: [200, 90], align: "center", valign: "center" });
        } catch {}
      }
      doc.fillColor("#94a3b8").opacity(0.12);
      doc.fontSize(30).font("Helvetica-Bold");
      doc.text(`OVERSITE VERIFIED · ${input.watermarkCode}`, 40, 395, {
        align: "center",
        width: 520,
      });
      doc.restore();
      doc.opacity(1).fillColor("#0f172a");
    };

    drawWatermark();
    doc.on("pageAdded", drawWatermark);

    const ensureSpace = (neededHeight: number) => {
      if (doc.y + neededHeight > doc.page.height - 64) {
        doc.addPage();
      }
    };

    // Header
    doc.rect(48, 44, 499, 54).fill("#0b1410");
    doc.fillColor("#10b981").fontSize(18).font("Helvetica-Bold");
    doc.text("OVERSITE.NG", 64, 58, { continued: true });
    doc.fillColor("#ffffff").fontSize(12).font("Helvetica");
    doc.text("  |  VERIFIED INSPECTION REPORT", { align: "left" });

    doc.fillColor("#cbd5e1").fontSize(9);
    doc.text(
      `Report ID: ${input.watermarkCode}   ·   Published: ${input.compiledAt}`,
      64,
      80
    );

    doc.moveDown(2.2);
    doc.fillColor("#0f172a");

    // Task Metadata
    doc.fontSize(16).font("Helvetica-Bold").text(input.taskTitle, 48, 120);
    doc.moveDown(0.5);

    doc.fontSize(10).font("Helvetica").fillColor("#475569");
    doc.text(
      `Module: ${input.moduleType}   |   Status: ${input.status}   |   Completion: ${input.completionPct}%`
    );
    doc.text(`Location: ${input.locationAddress}`);
    doc.text(
      `Assigned Agent: ${input.operativeCode}   |   Risk / Severity: ${input.severity}`
    );

    doc.moveDown(0.8);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor("#e2e8f0").stroke();
    doc.moveDown(0.8);

    const writeSection = (heading: string, content: string | null) => {
      if (!content) return;
      ensureSpace(60);
      doc.fillColor("#0f172a").fontSize(12).font("Helvetica-Bold").text(heading);
      doc.moveDown(0.25);
      doc.fillColor("#334155").fontSize(10).font("Helvetica").text(content, {
        lineGap: 3,
      });
      doc.moveDown(0.8);
    };

    writeSection("Summary", input.summary || "Field verification completed.");
    writeSection("Field Findings", input.findings);
    writeSection("Oversite Review Notes", input.officialNotes);

    // Structured Inputs / Measurements (formatted cleanly)
    if (
      input.measurements &&
      typeof input.measurements === "object" &&
      Object.keys(input.measurements as Record<string, unknown>).length > 0
    ) {
      ensureSpace(70);
      doc.fillColor("#0f172a").fontSize(12).font("Helvetica-Bold").text("Recorded Field Data & Measurements");
      doc.moveDown(0.3);
      doc.fontSize(9.5).font("Helvetica").fillColor("#334155");
      for (const [key, val] of Object.entries(input.measurements as Record<string, unknown>)) {
        const label = key.replace(/([A-Z])/g, " $1").replace(/_/g, " ").trim();
        const displayVal = typeof val === "object" ? JSON.stringify(val) : String(val ?? "");
        doc.text(`• ${label}: ${displayVal}`);
      }
      doc.moveDown(0.8);
    }

    // Milestones Section (with field notes, structured data & embedded photos)
    if (Array.isArray(input.milestones) && input.milestones.length > 0) {
      ensureSpace(80);
      doc.fillColor("#0f172a").fontSize(13).font("Helvetica-Bold").text("Milestone Submissions & Evidence");
      doc.moveDown(0.4);

      for (let i = 0; i < input.milestones.length; i++) {
        const ms = input.milestones[i];
        ensureSpace(90);

        doc.fillColor("#0f172a").fontSize(11).font("Helvetica-Bold").text(
          `${i + 1}. ${ms.title}  [${ms.status} · ${ms.completionPct}%]`
        );
        doc.moveDown(0.2);

        if (ms.description) {
          doc.fillColor("#475569").fontSize(9.5).font("Helvetica").text(ms.description, { lineGap: 2 });
        }
        if (ms.agentNote) {
          doc.fillColor("#065f46").fontSize(9.5).font("Helvetica-Bold").text(`Field Note: `, { continued: true });
          doc.fillColor("#334155").font("Helvetica").text(ms.agentNote, { lineGap: 2 });
        }
        if (ms.structuredData && Object.keys(ms.structuredData).length > 0) {
          doc.moveDown(0.15);
          doc.fontSize(9).font("Helvetica").fillColor("#334155");
          for (const [k, v] of Object.entries(ms.structuredData)) {
            if (v) doc.text(`   - ${k}: ${v}`);
          }
        }

        const validImgs = (ms.mediaUrls || [])
          .map((u) => ({ url: u, buf: milestoneImages.get(u) }))
          .filter((x): x is { url: string; buf: Buffer } => Boolean(x.buf));

        if (validImgs.length > 0) {
          doc.moveDown(0.35);
          ensureSpace(130);
          const startY = doc.y;
          let x = 48;
          for (let j = 0; j < Math.min(validImgs.length, 3); j++) {
            try {
              doc.image(validImgs[j].buf, x, startY, { fit: [155, 110] });
              x += 168;
            } catch {}
          }
          doc.y = startY + 118;
        }

        doc.moveDown(0.6);
      }
    }

    // Checklist — crisp vector checkboxes & checkmarks (never raw Unicode glyphs #35)
    if (Array.isArray(input.checklist) && input.checklist.length > 0) {
      ensureSpace(60);
      doc.fillColor("#0f172a").fontSize(12).font("Helvetica-Bold").text("Inspection Checklist");
      doc.moveDown(0.35);
      for (const item of input.checklist) {
        ensureSpace(22);
        const label =
          typeof item === "string"
            ? item
            : (item as any)?.label || (item as any)?.title || JSON.stringify(item);
        const isChecked =
          typeof item === "object" &&
          Boolean((item as any)?.checked || (item as any)?.completed || (item as any)?.done);

        const rowY = doc.y;
        const boxX = 48;
        const boxSize = 10.5;
        doc.save();
        if (isChecked) {
          doc
            .roundedRect(boxX, rowY + 1, boxSize, boxSize, 2)
            .fillAndStroke("#10b981", "#059669");
          doc
            .moveTo(boxX + 2.3, rowY + 6.2)
            .lineTo(boxX + 4.4, rowY + 8.4)
            .lineTo(boxX + 8.3, rowY + 3.6)
            .lineWidth(1.6)
            .lineCap("round")
            .lineJoin("round")
            .stroke("#ffffff");
        } else {
          doc
            .roundedRect(boxX, rowY + 1, boxSize, boxSize, 2)
            .lineWidth(1)
            .strokeColor("#94a3b8")
            .stroke();
        }
        doc.restore();

        doc
          .fontSize(10)
          .font("Helvetica")
          .fillColor(isChecked ? "#0f172a" : "#475569")
          .text(String(label), boxX + boxSize + 8, rowY, {
            width: 500 - boxSize - 8,
            lineGap: 2,
          });
        doc.moveDown(0.25);
      }
      doc.moveDown(0.6);
    }

    // Final Report Photographic Evidence
    const reportImgs = (input.media || [])
      .map((m) => ({ ...m, buf: milestoneImages.get(m.url) }))
      .filter((x): x is PdfMediaInput & { buf: Buffer } => Boolean(x.buf));

    if (reportImgs.length > 0) {
      ensureSpace(150);
      doc.fillColor("#0f172a").fontSize(12).font("Helvetica-Bold").text("Verified Photographic Evidence");
      doc.moveDown(0.4);

      for (let i = 0; i < reportImgs.length; i += 2) {
        ensureSpace(145);
        const rowY = doc.y;
        const pair = reportImgs.slice(i, i + 2);
        pair.forEach((img, col) => {
          const x = 48 + col * 255;
          try {
            doc.image(img.buf, x, rowY, { fit: [240, 125] });
            const gps =
              img.lat && img.lng ? ` (${Number(img.lat).toFixed(4)}, ${Number(img.lng).toFixed(4)})` : "";
            doc
              .fontSize(8)
              .fillColor("#64748b")
              .text(`${img.caption || `Evidence ${i + col + 1}`}${gps}`, x, rowY + 128, {
                width: 240,
              });
          } catch {}
        });
        doc.y = rowY + 148;
      }
    }

    // Footer
    ensureSpace(30);
    doc.moveDown(0.5);
    doc
      .fontSize(8.5)
      .fillColor("#64748b")
      .text(
        `Issued by Oversite Technologies Nigeria Limited · Watermark ID: ${input.watermarkCode}`,
        48,
        doc.y,
        { align: "center", width: 499 }
      );

    doc.end();
  });
}
