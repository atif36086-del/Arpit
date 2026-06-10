import { Router, type IRouter, type Request, type Response } from "express";
import { z } from "zod";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middleware/adminAuth";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

const RequestUploadUrlBody = z.object({
  name: z.string(),
  size: z.number(),
  contentType: z.string(),
});

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB

/**
 * POST /api/storage/uploads/request-url
 * Admin-only. Returns a presigned GCS URL for direct upload.
 */
router.post(
  "/storage/uploads/request-url",
  requireAdmin,
  async (req: Request, res: Response) => {
    const parsed = RequestUploadUrlBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Missing or invalid required fields (name, size, contentType)" });
      return;
    }

    const { name, size, contentType } = parsed.data;

    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      res.status(400).json({ error: "Only image files are allowed (JPEG, PNG, WebP, GIF)" });
      return;
    }

    if (size > MAX_IMAGE_SIZE) {
      res.status(400).json({ error: "File too large. Maximum size is 10MB." });
      return;
    }

    try {
      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);

      logger.info({ name, size, contentType, objectPath }, "Admin requested upload URL");

      res.json({ uploadURL, objectPath, metadata: { name, size, contentType } });
    } catch (error) {
      logger.error({ error }, "Error generating upload URL");
      res.status(500).json({ error: "Failed to generate upload URL" });
    }
  }
);

/**
 * GET /api/storage/objects/uploads/:objectId
 * Serves stored product images (admin-uploaded).
 */
router.get("/storage/objects/uploads/:objectId", async (req: Request, res: Response) => {
  const objectPath = "/objects/uploads/" + req.params.objectId;

  try {
    const file = await objectStorageService.getObjectEntityFile(objectPath);
    const response = await objectStorageService.downloadObject(file, 86400); // 24h cache

    res.setHeader("Content-Type", response.headers.get("Content-Type") || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=86400");

    if (!response.body) {
      res.status(404).json({ error: "Object not found" });
      return;
    }

    const { Readable } = await import("stream");
    const readable = Readable.fromWeb(response.body as any);
    readable.pipe(res);
  } catch (err) {
    if (err instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Image not found" });
    } else {
      logger.error({ err, objectPath }, "Error serving object");
      res.status(500).json({ error: "Failed to serve image" });
    }
  }
});

export default router;
