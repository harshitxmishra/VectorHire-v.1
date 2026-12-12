import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { supabase } from '@/lib/supabase/client';

export interface StorageUploadResult {
  key: string;
  url: string;
  provider: 's3' | 'supabase' | 'local';
}

function getS3Client(): S3Client | null {
  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (accessKeyId && secretAccessKey) {
    return new S3Client({
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  return null;
}

export function isS3Configured(): boolean {
  return !!(
    process.env.AWS_ACCESS_KEY_ID &&
    process.env.AWS_SECRET_ACCESS_KEY &&
    process.env.AWS_S3_BUCKET_NAME
  );
}

export async function uploadDocument(
  key: string,
  body: Buffer | Uint8Array | string,
  contentType = 'application/pdf'
): Promise<StorageUploadResult> {
  if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
  const s3 = getS3Client();
  const bucket = process.env.AWS_S3_BUCKET_NAME;

  // 1. Primary: AWS S3
  if (s3 && bucket) {
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: Buffer.isBuffer(body) ? body : Buffer.from(body),
          ContentType: contentType,
        })
      );

    } catch {
      throw new Error('Private document storage is unavailable.');
    }
    try {
      const downloadUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: bucket, Key: key }),
        { expiresIn: 900 }
      );
      return { key, url: downloadUrl, provider: 's3' };
    } catch {
      try { await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); }
      catch { throw new Error('Private document cleanup failed.'); }
      throw new Error('Private document storage is unavailable.');
    }
  }

  // 2. Fallback: Supabase Storage
  const storage = supabase.storage.from('documents');
  let uploaded = false;
  try {
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const { data, error } = await storage.upload(key, buffer, { contentType, upsert: true });
    if (error || !data) throw new Error();
    uploaded = true;
    const { data: signed, error: signingError } = await storage.createSignedUrl(key, 900);
    if (!signingError && signed?.signedUrl) return { key, url: signed.signedUrl, provider: 'supabase' };
  } catch {
    if (!uploaded) throw new Error('Private document storage is unavailable.');
  }

  try {
    const { error } = await storage.remove([key]);
    if (error) throw new Error();
  } catch {
    throw new Error('Private document cleanup failed.');
  }
  throw new Error('Private document storage is unavailable.');
}

export async function getPresignedDownloadUrl(key: string, expiresIn = 3600): Promise<string> {
    if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
  const s3 = getS3Client();
  const bucket = process.env.AWS_S3_BUCKET_NAME;

  if (s3 && bucket) {
    try {
      return await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: bucket, Key: key }),
        { expiresIn: Math.min(expiresIn, 900) }
      );
    } catch {
      throw new Error('Private document link is unavailable.');
    }
  }

  // Only short-lived private links are allowed.
  try {
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(key, Math.min(expiresIn, 900));
    if (!error && data?.signedUrl) return data.signedUrl;
  } catch {
    // Return an explicit failure below.
  }

  throw new Error('Private document link is unavailable.');
}

export async function deleteDocument(key: string): Promise<void> {
    if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
  const s3 = getS3Client();
  const bucket = process.env.AWS_S3_BUCKET_NAME;

  if (s3 && bucket) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      return;
    } catch {
      throw new Error('Private document cleanup failed.');
    }
  }

  const { error } = await supabase.storage.from('documents').remove([key]);
  if (error) throw new Error('Private document cleanup failed.');
}
