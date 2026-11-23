import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import crypto from "node:crypto";
import sharp from "sharp";
import { withAuth } from "@/lib/auth/middleware";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface CachedMediaEntry {
  buffer: Buffer;
  contentType: string;
  etag: string;
  expiresAt: number;
}

const CACHE_MAX_ENTRIES = 80;
const CACHE_TTL_MS = 15 * 60 * 1000;

const globalForMedia = globalThis as unknown as {
  __oversiteS3Client?: S3Client;
  __oversiteMediaCache?: Map<string, CachedMediaEntry>;
};

function getS3Client(): S3Client {
  if (globalForMedia.__oversiteS3Client) {
    return globalForMedia.__oversiteS3Client;
  }

  const region = process.env.AWS_REGION || "eu-west-2";
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("AWS credentials missing in environment");
  }

  const client = new S3Client({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });
  globalForMedia.__oversiteS3Client = client;
  return client;
}

function getMediaCache(): Map<string, CachedMediaEntry> {
  if (!globalForMedia.__oversiteMediaCache) {
    globalForMedia.__oversiteMediaCache = new Map();
  }
  return globalForMedia.__oversiteMediaCache;
}

function setCachedMedia(cacheKey: string, entry: CachedMediaEntry) {
  const cache = getMediaCache();
  if (cache.has(cacheKey)) {
    cache.delete(cacheKey);
  }
  cache.set(cacheKey, entry);
  if (cache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
}

export const GET = withAuth(async (req: NextRequest) => {
  try {
    const { searchParams } = new URL(req.url);
    let key = searchParams.get("key") || searchParams.get("url") || "";

    // If a full S3 URL was passed, extract the object key
    if (key.includes(".amazonaws.com/")) {
      key = decodeURIComponent(key.split(".amazonaws.com/")[1]);
    }

    if (!key || key.includes("..")) {
      return NextResponse.json(
        { error: "Missing or invalid key parameter" },
        { status: 400 }
      );
    }

    const bucket =
      searchParams.get("bucket") ||
      process.env.AWS_S3_MEDIA_BUCKET ||
      "oversite-storage-bucket";

    const rawWidth = parseInt(searchParams.get("w") || "0", 10);
    const targetWidth =
      Number.isFinite(rawWidth) && rawWidth > 0
        ? Math.min(1920, Math.max(64, rawWidth))
        : 0;
    const acceptsWebp = (req.headers.get("accept") || "").includes("image/webp");
    const cacheKey = `${bucket}:${key}:w${targetWidth}:webp${acceptsWebp ? 1 : 0}`;
    const cache = getMediaCache();
    const cached = cache.get(cacheKey);

    if (cached && cached.expiresAt > Date.now()) {
      const ifNoneMatch = req.headers.get("if-none-match");
      if (ifNoneMatch && ifNoneMatch === cached.etag) {
        return new NextResponse(null, {
          status: 304,
          headers: {
            ETag: cached.etag,
            "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
          },
        });
      }
      return new NextResponse(cached.buffer as unknown as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": cached.contentType,
          ETag: cached.etag,
          "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
          Vary: "Accept",
        },
      });
    }

    const s3 = getS3Client();
    const command = new GetObjectCommand({ Bucket: bucket, Key: key });
    const response = await s3.send(command);

    if (!response.Body) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    let contentType = response.ContentType || "image/jpeg";
    const byteArray = await response.Body.transformToByteArray();
    let buffer: Buffer = Buffer.from(byteArray);

    const isRasterImage =
      contentType.startsWith("image/") &&
      !contentType.includes("svg") &&
      !contentType.includes("gif");

    if (isRasterImage) {
      try {
        let pipeline = sharp(buffer).rotate();
        if (targetWidth > 0) {
          pipeline = pipeline.resize({
            width: targetWidth,
            withoutEnlargement: true,
            fit: "inside",
          });
        } else if (buffer.length > 150_000) {
          pipeline = pipeline.resize({
            width: 1600,
            withoutEnlargement: true,
            fit: "inside",
          });
        }

        if (acceptsWebp) {
          buffer = await pipeline.webp({ quality: targetWidth > 0 && targetWidth <= 500 ? 74 : 80 }).toBuffer();
          contentType = "image/webp";
        } else {
          buffer = await pipeline.jpeg({ quality: 80, mozjpeg: true }).toBuffer();
          contentType = "image/jpeg";
        }
      } catch {
        // Serve original buffer if sharp fails on an unusual format
      }
    }

    const etag = `"${crypto.createHash("sha1").update(buffer).digest("hex").slice(0, 16)}"`;
    setCachedMedia(cacheKey, {
      buffer,
      contentType,
      etag,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    const ifNoneMatch = req.headers.get("if-none-match");
    if (ifNoneMatch && ifNoneMatch === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
        },
      });
    }

    return new NextResponse(buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        ETag: etag,
        "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
        Vary: "Accept",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to fetch media" },
      { status: 500 }
    );
  }
});
