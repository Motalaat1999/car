import crypto from 'crypto';

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, value: string): Buffer {
  return crypto.createHmac('sha256', key).update(value, 'utf8').digest();
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

export interface PresignResult {
  configured: boolean;
  fileKey: string;
  uploadUrl: string | null;
  publicUrl: string;
  expiresIn: number;
}

/**
 * Generates an AWS SigV4 presigned PUT URL compatible with Cloudflare R2 / S3
 * with zero external SDK dependencies.
 */
export function createPresignedUploadUrl(params: {
  folder: string;
  filename: string;
  contentType: string;
  expiresInSeconds?: number;
}): PresignResult {
  const safeName = params.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileKey = `${params.folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
  const expiresIn = params.expiresInSeconds ?? 900;

  const endpoint = process.env.S3_ENDPOINT?.replace(/\/+$/, '');
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  const region = process.env.S3_REGION?.trim() || 'auto';
  const publicBase = process.env.S3_PUBLIC_URL?.replace(/\/+$/, '');

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return {
      configured: false,
      fileKey,
      uploadUrl: null,
      publicUrl: `/uploads/${fileKey}`,
      expiresIn,
    };
  }

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const host = new URL(endpoint).host;
  const canonicalUri = `/${bucket}/${fileKey.split('/').map(encodeRfc3986).join('/')}`;

  const queryParams: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresIn),
    'X-Amz-SignedHeaders': 'host',
  };

  const canonicalQueryString = Object.keys(queryParams)
    .sort()
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(queryParams[k])}`)
    .join('&');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQueryString,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const uploadUrl = `${endpoint}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
  const publicUrl = publicBase ? `${publicBase}/${fileKey}` : `${endpoint}${canonicalUri}`;

  return {
    configured: true,
    fileKey,
    uploadUrl,
    publicUrl,
    expiresIn,
  };
}
