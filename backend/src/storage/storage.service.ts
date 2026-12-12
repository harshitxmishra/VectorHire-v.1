import { legacyOperationsAvailable } from '@/lib/workspaces/legacy-operations';
import { Injectable, Logger } from '@nestjs/common';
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

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private s3Client: S3Client | null = null;
  private readonly bucketName = process.env.AWS_S3_BUCKET_NAME || 'vectorhire-candidate-documents';

  constructor() {
    const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

    if (accessKeyId && secretAccessKey) {
      this.s3Client = new S3Client({
        region,
        credentials: { accessKeyId, secretAccessKey },
      });
      this.logger.log(`Initialized AWS S3 Client for bucket: ${this.bucketName} (${region})`);
    } else {
      this.logger.log('AWS S3 credentials unset. Operating in local / Supabase fallback storage mode.');
    }
  }

  isConfigured(): boolean {
    return !!(this.s3Client && process.env.AWS_S3_BUCKET_NAME);
  }

  async uploadDocument(
    key: string,
    body: Buffer | Uint8Array | string,
    contentType = 'application/pdf'
  ): Promise<StorageUploadResult> {
    if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);

    // 1. Primary: AWS S3
    if (this.s3Client && process.env.AWS_S3_BUCKET_NAME) {
      try {
        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: this.bucketName,
            Key: key,
            Body: buffer,
            ContentType: contentType,
          })
        );

        const url = await getSignedUrl(
          this.s3Client,
          new GetObjectCommand({ Bucket: this.bucketName, Key: key }),
          { expiresIn: 3600 }
        );

        return { key, url, provider: 's3' };
      } catch {
        throw new Error('Private document storage is unavailable.');
      }
    }

    // 2. Fallback: Supabase Storage
    try {
      const { data, error } = await supabase.storage
        .from('documents')
        .upload(key, buffer, { contentType, upsert: true });

      if (!error && data) {
        const { data: signed, error: signingError } = await supabase.storage.from('documents').createSignedUrl(key, 900);
        if (!signingError && signed?.signedUrl) return { key, url: signed.signedUrl, provider: 'supabase' };
        await supabase.storage.from('documents').remove([key]).catch(() => undefined);
      }
    } catch {
      // No public or inline fallback for candidate documents.
    }

    throw new Error('Private document storage is unavailable.');
  }

  async getPresignedDownloadUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
    if (this.s3Client && process.env.AWS_S3_BUCKET_NAME) {
      try {
        return await getSignedUrl(
          this.s3Client,
          new GetObjectCommand({ Bucket: this.bucketName, Key: key }),
          { expiresIn: expiresInSeconds }
        );
      } catch {
        throw new Error('Private document link is unavailable.');
      }
    }

    // Supabase fallback
    try {
      const { data, error } = await supabase.storage.from('documents').createSignedUrl(key, Math.min(expiresInSeconds, 900));
      if (!error && data?.signedUrl) return data.signedUrl;
    } catch {
      // Return an explicit failure below.
    }

    throw new Error('Private document link is unavailable.');
  }

  async deleteDocument(key: string): Promise<void> {
    if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
    if (this.s3Client && process.env.AWS_S3_BUCKET_NAME) {
      try {
        await this.s3Client.send(
          new DeleteObjectCommand({ Bucket: this.bucketName, Key: key })
        );
        return;
      } catch {
        throw new Error('Private document cleanup failed.');
      }
    }

    const { error } = await supabase.storage.from('documents').remove([key]);
    if (error) throw new Error('Private document cleanup failed.');
  }
}
