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

  async storePrivateSupabaseDocument(key: string, body: Buffer, contentType = 'application/pdf'): Promise<void> {
    if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
    if (!/^[0-9a-f-]{36}\/candidates\/[1-9][0-9]{0,15}\/[0-9a-f-]{36}$/.test(key)) throw new Error('Invalid private document key.');
    // The tenant document signer currently resolves only the private Supabase bucket.
    // Fail closed if an unrelated S3 upload configuration is enabled.
    if (this.isConfigured()) throw new Error('Private document storage provider is not supported for this route.');
    try {
      const { data, error } = await supabase.storage.from('documents').upload(key, body, { contentType, upsert: false });
      if (error || !data) throw new Error();
    } catch {
      throw new Error('Private document storage is unavailable.');
    }
  }

  async deletePrivateSupabaseDocument(key: string): Promise<void> {
    if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
    if (!/^[0-9a-f-]{36}\/candidates\/[1-9][0-9]{0,15}\/[0-9a-f-]{36}$/.test(key)) throw new Error('Invalid private document key.');
    try {
      const { error } = await supabase.storage.from('documents').remove([key]);
      if (error) throw new Error();
    } catch {
      throw new Error('Private document cleanup failed.');
    }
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

      } catch {
        throw new Error('Private document storage is unavailable.');
      }
      try {
        const url = await getSignedUrl(
          this.s3Client,
          new GetObjectCommand({ Bucket: this.bucketName, Key: key }),
          { expiresIn: 900 }
        );
        return { key, url, provider: 's3' };
      } catch {
        try { await this.s3Client.send(new DeleteObjectCommand({ Bucket: this.bucketName, Key: key })); }
        catch { throw new Error('Private document cleanup failed.'); }
        throw new Error('Private document storage is unavailable.');
      }
    }

    // 2. Fallback: Supabase Storage
    const storage = supabase.storage.from('documents');
    let uploaded = false;
    try {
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

  async getPresignedDownloadUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    if (!legacyOperationsAvailable()) throw new Error('Document storage is restricted pending workspace authorization.');
    if (this.s3Client && process.env.AWS_S3_BUCKET_NAME) {
      try {
        return await getSignedUrl(
          this.s3Client,
          new GetObjectCommand({ Bucket: this.bucketName, Key: key }),
          { expiresIn: Math.min(expiresInSeconds, 900) }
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
