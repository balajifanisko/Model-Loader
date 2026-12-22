import { Storage } from '@google-cloud/storage';
import path from 'path';
import type { EngineKey, ModelImageResults, ThreeAngleImages } from '@/lib/types';

const GCS_BUCKET = process.env.GCS_BUCKET || 'kotoor-assets-test';
const keyFilename = process.env.GOOGLE_APPLICATION_CREDENTIALS || 'service-account.json';

export const storage = new Storage({
  keyFilename: path.resolve(process.cwd(), keyFilename),
});

export const bucket = storage.bucket(GCS_BUCKET);

function getExtensionFromMime(mimeType: string): string {
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/jpeg') return '.jpg';
  if (mimeType === 'image/webp') return '.webp';
  return '.png';
}

function getMimeFromUrl(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

function getExtFromUrl(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.jpg')) return '.jpg';
  if (lower.endsWith('.jpeg')) return '.jpeg';
  if (lower.endsWith('.webp')) return '.webp';
  if (lower.endsWith('.png')) return '.png';
  return '.png';
}

/**
 * Uploads a buffer to GCS and returns the public URL.
 */
export async function uploadBufferToGCS(
  buffer: Buffer,
  destination: string,
  contentType: string
): Promise<string> {
  const file = bucket.file(destination);

  await file.save(buffer, {
    metadata: {
      contentType,
    },
  });

  try {
    await file.makePublic();
  } catch (e) {
    console.warn('Failed to make public (might be bucket policy):', e);
  }

  return `https://storage.googleapis.com/${GCS_BUCKET}/${destination}`;
}

/**
 * Saves a draft buffer to GCS under temp-drafts/<folder>/
 * with an automatic fallback to local disk (public/temp-assets/) if GCS is unavailable.
 */
export async function saveDraftBuffer(
  buffer: Buffer,
  filename: string,
  mimeType: string,
  folder = 'model-turnarounds'
): Promise<string> {
  const safeFilename = filename.split('/').pop()?.split('\\').pop() || `${Date.now()}.bin`;
  const expectedExt = getExtensionFromMime(mimeType);
  const ext = safeFilename.includes('.') ? '' : expectedExt;

  const finalFilename = `${Date.now()}-${safeFilename}${ext}`;
  const gcsDestination = `temp-drafts/${folder}/${finalFilename}`;

  try {
    return await uploadBufferToGCS(buffer, gcsDestination, mimeType);
  } catch (gcsErr) {
    console.warn(
      `[storage] Failed to upload draft to GCS (${gcsDestination}), falling back to local:`,
      gcsErr
    );

    const { promises: fs } = await import('fs');
    const assetsDir = path.join(process.cwd(), 'public', 'temp-assets');
    await fs.mkdir(assetsDir, { recursive: true });
    const localFilePath = path.join(assetsDir, finalFilename);
    await fs.writeFile(localFilePath, buffer);

    return `/temp-assets/${finalFilename}`;
  }
}

/**
 * Saves a base64 data URI as a draft asset; returns existing URLs untouched.
 */
export async function saveDataUriAsDraft(
  dataUriOrUrl: string,
  filenameBase: string,
  folder = 'model-turnarounds'
): Promise<string> {
  if (!dataUriOrUrl || !dataUriOrUrl.startsWith('data:')) {
    return dataUriOrUrl;
  }

  const match = dataUriOrUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error(`Invalid image data URI for ${filenameBase}`);
  }

  const mimeType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  return saveDraftBuffer(buffer, filenameBase, mimeType, folder);
}

/**
 * Moves/promotes an asset (data URI, GCS temp-drafts/, GCS model-turnarounds/,
 * another GCS path, or local /temp-assets/) to `<targetPrefix>/<targetFilename>` on GCS.
 */
export async function promoteToProductionGCS(
  url: string | undefined | null,
  targetPrefix = 'studio-models/catalog',
  mimeType?: string,
  targetFilename?: string
): Promise<string> {
  if (!url) return '';

  const gcsBase = `https://storage.googleapis.com/${GCS_BUCKET}/`;

  // Case 0: Data URI
  if (url.startsWith('data:')) {
    const match = url.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return url;
    const detectedMime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    const ext = getExtensionFromMime(detectedMime);
    const destName =
      targetFilename ||
      `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    const destPath = `${targetPrefix}/${destName}`;
    return uploadBufferToGCS(buffer, destPath, detectedMime);
  }

  // Case 1: Already in GCS
  if (url.startsWith(gcsBase)) {
    try {
      const srcPath = decodeURIComponent(url.substring(gcsBase.length));
      const destName = targetFilename || path.basename(srcPath);
      const destPath = `${targetPrefix}/${destName}`;

      if (srcPath === destPath) {
        return url;
      }

      const srcFile = bucket.file(srcPath);
      const destFile = bucket.file(destPath);
      await srcFile.copy(destFile);

      try {
        await destFile.makePublic();
      } catch {
        // bucket may use uniform bucket-level access
      }

      return `${gcsBase}${destPath}`;
    } catch (err) {
      console.error(`Failed to move GCS asset ${url}:`, err);
      return url;
    }
  }

  // Case 2: On local disk (/temp-assets/)
  if (url.includes('/temp-assets/')) {
    const filename = url.split('/temp-assets/')[1].split('?')[0];
    const localPath = path.join(process.cwd(), 'public', 'temp-assets', filename);
    try {
      const { promises: fs } = await import('fs');
      const buffer = await fs.readFile(localPath);
      const destName = targetFilename || `${Date.now()}-${filename}`;
      const destPath = `${targetPrefix}/${destName}`;
      const prodUrl = await uploadBufferToGCS(
        buffer,
        destPath,
        mimeType || getMimeFromUrl(filename)
      );
      await fs.unlink(localPath).catch(() => {});
      return prodUrl;
    } catch (err) {
      console.error(`Failed to promote local temp asset ${url}:`, err);
      return url;
    }
  }

  // Case 3: Remote HTTP(S) URL
  if (url.startsWith('http://') || url.startsWith('https://')) {
    try {
      const res = await fetch(url);
      if (!res.ok) return url;
      const buffer = Buffer.from(await res.arrayBuffer());
      const contentType =
        res.headers.get('content-type')?.split(';')[0] ||
        mimeType ||
        getMimeFromUrl(url);
      const destName =
        targetFilename ||
        `${Date.now()}-${path.basename(new URL(url).pathname) || 'photo.png'}`;
      const destPath = `${targetPrefix}/${destName}`;
      return await uploadBufferToGCS(buffer, destPath, contentType);
    } catch (err) {
      console.error(`Failed to promote remote asset ${url}:`, err);
      return url;
    }
  }

  return url;
}

/**
 * Deletes a file from GCS (or local /temp-assets/) using its URL.
 */
export async function deleteFromGCS(url: string | undefined | null): Promise<void> {
  if (!url) return;
  try {
    const prefix = `https://storage.googleapis.com/${GCS_BUCKET}/`;
    if (url.startsWith(prefix)) {
      const destination = decodeURIComponent(url.substring(prefix.length));
      await bucket.file(destination).delete({ ignoreNotFound: true });
      return;
    }

    if (url.includes('/temp-assets/')) {
      const filename = url.split('/temp-assets/')[1].split('?')[0];
      const localPath = path.join(process.cwd(), 'public', 'temp-assets', filename);
      const { promises: fs } = await import('fs');
      await fs.unlink(localPath).catch(() => {});
    }
  } catch (e) {
    console.error(`Failed to delete asset: ${url}`, e);
  }
}

const ENGINES: EngineKey[] = ['imagen', 'openai'];
const ANGLES: Array<keyof ThreeAngleImages> = ['straight', 'left', 'right'];

export function collectImageUrls(results?: ModelImageResults | null): string[] {
  if (!results) return [];
  const urls: string[] = [];
  for (const engine of ENGINES) {
    const set = results[engine];
    if (!set) continue;
    for (const angle of ANGLES) {
      if (set[angle]) urls.push(set[angle]);
    }
  }
  return urls;
}

export async function persistImageResultsAsDraft(
  imageResults: ModelImageResults,
  seed: string
): Promise<ModelImageResults> {
  const persisted: ModelImageResults = {};

  for (const engine of ENGINES) {
    const set = imageResults[engine];
    if (!set) continue;

    const [straight, left, right] = await Promise.all(
      ANGLES.map((angle) =>
        saveDataUriAsDraft(set[angle], `${angle}_${engine}_${seed}`, 'model-turnarounds')
      )
    );
    persisted[engine] = { straight, left, right };
  }

  return persisted;
}

export async function promoteImageResultsToGCS(
  imageResults: ModelImageResults | undefined,
  targetPrefix = 'studio-models/catalog'
): Promise<ModelImageResults | undefined> {
  if (!imageResults) return undefined;
  const promoted: ModelImageResults = {};

  const activeEngines = ENGINES.filter((engine) => Boolean(imageResults[engine]));
  const primaryEngine = activeEngines[0];

  for (const engine of activeEngines) {
    const set = imageResults[engine];
    if (!set) continue;

    const [straight, left, right] = await Promise.all(
      ANGLES.map((angle, idx) => {
        const srcUrl = set[angle];
        const ext = srcUrl.startsWith('data:')
          ? getExtensionFromMime(
              srcUrl.match(/^data:([^;]+);/)?.[1] || 'image/png'
            )
          : getExtFromUrl(srcUrl);
        const photoName =
          engine === primaryEngine
            ? `photo-${idx + 1}${ext}`
            : `${engine}-photo-${idx + 1}${ext}`;
        return promoteToProductionGCS(
          srcUrl,
          targetPrefix,
          getMimeFromUrl(srcUrl),
          photoName
        );
      })
    );
    promoted[engine] = { straight, left, right };
  }

  return promoted;
}

export function hasAnyDraftUrl(imageResults?: ModelImageResults | null): boolean {
  return collectImageUrls(imageResults).some(
    (url) =>
      url.includes('/temp-assets/') ||
      url.includes('/temp-drafts/') ||
      url.includes('/model-turnarounds/')
  );
}
