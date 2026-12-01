import "server-only";

import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PutObjectCommand } from "@aws-sdk/client-s3";

let client: S3Client | null = null;

function getB2Config() {
  const endpoint = process.env.B2_ENDPOINT;
  const region = process.env.B2_REGION;
  const bucket = process.env.B2_BUCKET;
  const accessKeyId = process.env.B2_KEY_ID;
  const secretAccessKey = process.env.B2_APPLICATION_KEY;
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("Backblaze B2 is not configured. Set the B2 server environment variables.");
  }
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

export function getB2Client() {
  if (client) return client;
  const config = getB2Config();
  client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    forcePathStyle: true
  });
  return client;
}

export async function createMerchantUploadUrl(uid: string, filename: string, contentType: string, size: number) {
  const config = getB2Config();
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "upload";
  const key = `merchants/${uid}/assets/${crypto.randomUUID()}-${safeName}`;
  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ContentType: contentType,
    ContentLength: size,
    Metadata: { "merchant-uid": uid }
  });
  const uploadUrl = await getSignedUrl(getB2Client(), command, { expiresIn: 300 });
  return { uploadUrl, key, expiresIn: 300 };
}

export async function verifyMerchantObject(uid: string, key: string, expectedSize: number, expectedType: string) {
  const config = getB2Config();
  const result = await getB2Client().send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
  if (result.Metadata?.["merchant-uid"] !== uid) throw new Error("Uploaded object ownership could not be verified.");
  if (result.ContentLength !== expectedSize || result.ContentType !== expectedType) throw new Error("Uploaded object metadata does not match the requested upload.");
  return { size: result.ContentLength, contentType: result.ContentType };
}
