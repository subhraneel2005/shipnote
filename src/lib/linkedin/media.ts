import fs from "node:fs/promises";
import path from "node:path";

import { getMemberUrn, liFetch, liUpload, linkedinError } from "./client";

export function mimeFor(filePath: string): string {
  switch (path.extname(filePath).toLowerCase()) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    case ".pdf":
      return "application/pdf";
    default:
      return "application/octet-stream";
  }
}

interface InitializeResponse {
  value: {
    uploadUrl: string;
    uploadUrlExpiresAt?: number;
    image?: string;
    document?: string;
  };
}

export async function uploadImage(
  filePath: string,
  altText?: string
): Promise<string> {
  const owner = await getMemberUrn();
  const { res, data } = await liFetch<InitializeResponse>(
    "/rest/images?action=initializeUpload",
    {
      method: "POST",
      body: JSON.stringify({ initializeUploadRequest: { owner } })
    }
  );
  if (!res.ok) throw await linkedinError(res);
  const init = data?.value;
  if (!init?.uploadUrl || !init.image) {
    throw new Error("LinkedIn did not return an image upload URL.");
  }

  const bytes = await fs.readFile(filePath);
  await liUpload(init.uploadUrl, bytes, mimeFor(filePath));
  return init.image;
}

export async function uploadDocument(
  filePath: string
): Promise<string> {
  const owner = await getMemberUrn();
  const { res, data } = await liFetch<InitializeResponse>(
    "/rest/documents?action=initializeUpload",
    {
      method: "POST",
      body: JSON.stringify({ initializeUploadRequest: { owner } })
    }
  );
  if (!res.ok) throw await linkedinError(res);
  const init = data?.value;
  if (!init?.uploadUrl || !init.document) {
    throw new Error("LinkedIn did not return a document upload URL.");
  }

  const bytes = await fs.readFile(filePath);
  await liUpload(init.uploadUrl, bytes, "application/pdf");
  return init.document;
}
