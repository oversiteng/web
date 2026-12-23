import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/middleware";
import { PaginatedResponse } from "@/lib/types/api";
import { getDb } from "@/lib/db/client";
import { tasks, taskReports, dueDiligenceDossiers, mediaAssets } from "@/db/schema";
import { eq } from "drizzle-orm";

const db = getDb();

export interface VaultDocItem {
  id: string;
  name: string;
  category: "reports" | "documents" | "diligence";
  type: "PDF" | "DOCUMENT";
  source: "Received" | "Submitted";
  fileUrl: string;
  taskId?: string;
  taskTitle?: string;
  createdAt: string;
}

function isDocumentMimeOrUrl(mime?: string | null, url?: string | null): boolean {
  const m = String(mime || "").toLowerCase();
  const u = String(url || "").toLowerCase();
  if (m.startsWith("image/") || m.startsWith("video/") || m.startsWith("audio/")) return false;
  if (/\.(jpg|jpeg|png|gif|webp|svg|bmp|mp4|mov|webm|ogg|mp3)(\?|$)/i.test(u)) return false;
  return (
    m.includes("pdf") ||
    m.includes("document") ||
    m.includes("word") ||
    m.includes("text") ||
    /\.(pdf|doc|docx|xls|xlsx|txt)(\?|$)/i.test(u)
  );
}

export const GET = withAuth(async (req: NextRequest, { user }) => {
  try {
    const searchParams = req.nextUrl.searchParams;
    const category = searchParams.get("category");
    const limit = parseInt(searchParams.get("limit") || "50", 10);

    const vaultDocs: VaultDocItem[] = [];

    // 1. Fetch user's tasks
    const userTasks = await db
      .select()
      .from(tasks)
      .where(eq(tasks.userId, user.sub));

    for (const task of userTasks) {
      // 2. Generated / Received Final Report PDFs (no inspection images/videos)
      const reports = await db
        .select()
        .from(taskReports)
        .where(eq(taskReports.taskId, task.id));

      for (const r of reports) {
        vaultDocs.push({
          id: `rpt-${r.id}`,
          name: `${task.title} - Final Report.pdf`,
          category: task.moduleType === "DUE_DILIGENCE" ? "diligence" : "reports",
          type: "PDF",
          source: "Received",
          fileUrl: `/api/v1/reports/${r.id}/pdf`,
          taskId: task.id,
          taskTitle: task.title,
          createdAt: r.createdAt.toISOString(),
        });
      }

      // 3. Due Diligence Dossier PDFs
      const dossiers = await db
        .select()
        .from(dueDiligenceDossiers)
        .where(eq(dueDiligenceDossiers.taskId, task.id));

      for (const d of dossiers) {
        if (d.dossierPdfS3Key) {
          vaultDocs.push({
            id: `dos-${d.id}`,
            name: `${task.title} - Due Diligence Report.pdf`,
            category: "diligence",
            type: "PDF",
            source: "Received",
            fileUrl: `/api/v1/diligence/${d.id}/dossier`,
            taskId: task.id,
            taskTitle: task.title,
            createdAt: d.createdAt.toISOString(),
          });
        }
      }

      // 4. User-submitted documents attached in task formData (PDF/doc URLs only)
      const fd = (task.formData && typeof task.formData === "object"
        ? task.formData
        : {}) as Record<string, any>;
      const attachedUrls: string[] = [];
      if (Array.isArray(fd.documentUrls)) {
        fd.documentUrls.forEach((u: any) => typeof u === "string" && attachedUrls.push(u));
      }
      if (typeof fd.documentUrl === "string" && fd.documentUrl) {
        attachedUrls.push(fd.documentUrl);
      }
      attachedUrls.forEach((url, idx) => {
        if (!isDocumentMimeOrUrl(null, url)) return;
        const isPdf = /\.pdf(\?|$)/i.test(url);
        vaultDocs.push({
          id: `sub-${task.id}-${idx}`,
          name: fd.fileName || `${task.title} - Document ${idx + 1}${isPdf ? ".pdf" : ""}`,
          category: "documents",
          type: isPdf ? "PDF" : "DOCUMENT",
          source: "Submitted",
          fileUrl: url,
          taskId: task.id,
          taskTitle: task.title,
          createdAt: task.createdAt.toISOString(),
        });
      });
    }

    // 5. User-uploaded non-image document files from media_assets
    const uploadedAssets = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.ownerId, user.sub));

    for (const asset of uploadedAssets) {
      if (!isDocumentMimeOrUrl(null, asset.objectKey)) continue;
      const fileName = asset.objectKey.split("/").pop() || "Uploaded Document.pdf";
      const isPdf = fileName.toLowerCase().endsWith(".pdf");
      vaultDocs.push({
        id: `ast-${asset.id}`,
        name: fileName,
        category: "documents",
        type: isPdf ? "PDF" : "DOCUMENT",
        source: "Submitted",
        fileUrl: `/api/v1/media/file?key=${encodeURIComponent(asset.objectKey)}`,
        createdAt: asset.createdAt.toISOString(),
      });
    }

    // Sort descending by date
    vaultDocs.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const filtered = category && category !== "all"
      ? vaultDocs.filter((d) => d.category === category)
      : vaultDocs;

    return NextResponse.json<PaginatedResponse<VaultDocItem>>({
      success: true,
      data: filtered.slice(0, limit),
      pagination: {
        page: 1,
        limit,
        total: filtered.length,
        totalPages: 1,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "INTERNAL_ERROR", message: (error as Error).message },
      },
      { status: 500 }
    );
  }
});
