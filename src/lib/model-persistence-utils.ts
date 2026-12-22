import type { ConfigurationTraits } from '@/hooks/useConfigurationTracker';
import { normalizeConfigurationTraits } from '@/lib/config-schema';
import type { ModelImageResults } from '@/lib/types';
import { collectImageUrls, deleteFromGCS } from '@/lib/storage';
import { ModelHistoryModel } from '@/models/ModelHistory';
import { StudioModel } from '@/models/StudioModel';
import { toKebabSlug } from '@/lib/studio-model-mapper';

export function buildTraitHash(traits: ConfigurationTraits): string {
  const normalized = normalizeConfigurationTraits(traits);
  return [
    normalized.gender,
    normalized.ageGroup,
    normalized.regionEthnicity,
    normalized.subGroup,
    normalized.skinTone,
    normalized.bodyType,
    normalized.hairStyle,
    normalized.hairColor,
    normalized.facialHair ?? '',
  ].join('|');
}

export function serializeDoc(doc: any) {
  const obj = typeof doc?.toObject === 'function' ? doc.toObject() : doc;
  const { _id, __v, ...rest } = obj;
  return {
    ...rest,
    id: _id.toString(),
  };
}

export async function generateUniqueStudioId(name: string): Promise<string> {
  const base = `builtin-${toKebabSlug(name)}`;
  let candidate = base;
  let counter = 2;
  while (await StudioModel.exists({ id: candidate })) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

export async function getNextSortOrder(): Promise<number> {
  const top = await StudioModel.findOne({}, { sortOrder: 1 })
    .sort({ sortOrder: -1 })
    .lean();
  const maxOrder = typeof (top as any)?.sortOrder === 'number' ? (top as any).sortOrder : 0;
  return maxOrder + 1;
}

export async function deleteUnreferencedUrlsFromHistory(
  imageResults: ModelImageResults | undefined | null
): Promise<void> {
  const urls = collectImageUrls(imageResults);
  if (urls.length === 0) return;

  await Promise.all(
    urls.map(async (url) => {
      const stillInStudio = await StudioModel.exists({ imageUrls: url });
      if (!stillInStudio) {
        await deleteFromGCS(url);
      }
    })
  );
}

export async function deleteUnreferencedUrlsFromStudio(
  imageUrls: string[] | undefined | null,
  excludeStudioObjectId?: unknown
): Promise<void> {
  if (!Array.isArray(imageUrls) || imageUrls.length === 0) return;

  await Promise.all(
    imageUrls.map(async (url) => {
      if (!url) return;
      const inHistory = await ModelHistoryModel.exists({
        $or: [
          { 'imageResults.imagen.straight': url },
          { 'imageResults.imagen.left': url },
          { 'imageResults.imagen.right': url },
          { 'imageResults.openai.straight': url },
          { 'imageResults.openai.left': url },
          { 'imageResults.openai.right': url },
        ],
      });
      if (inHistory) return;

      const inOtherStudio = await StudioModel.exists({
        _id: { $ne: excludeStudioObjectId },
        imageUrls: url,
      });
      if (!inOtherStudio) {
        await deleteFromGCS(url);
      }
    })
  );
}
