import type { ConfigurationTraits } from '@/hooks/useConfigurationTracker';
import type {
  ApprovedModelItem,
  ModelImageResults,
  ThreeAngleImages,
} from '@/lib/types';

export const STUDIO_ETHNICITIES = [
  'Asian',
  'South Asian',
  'Caucasian',
  'African',
  'Middle Eastern',
  'Hispanic',
  'Indigenous',
  'Mixed',
] as const;

export const STUDIO_GENDERS = ['Female', 'Male'] as const;

export const STUDIO_AGES = [
  'Young Adult',
  'Adult',
  'Middle-Aged',
  'Senior',
] as const;

export const STUDIO_SKIN_TONES = [
  'Pale',
  'Fair',
  'Medium',
  'Olive',
  'Brown',
  'Dark',
] as const;

export function toStudioGender(gender: string): string {
  const lower = (gender || '').toLowerCase();
  if (lower.includes('male') && !lower.includes('female')) return 'Male';
  return 'Female';
}

export function fromStudioGender(studioGender: string): string {
  return (studioGender || '').toLowerCase() === 'male'
    ? 'Male / Man'
    : 'Female / Woman';
}

export function toStudioAge(ageGroup: string): string {
  const lower = (ageGroup || '').toLowerCase();
  if (lower.includes('senior') || lower.includes('60+')) return 'Senior';
  if (lower.includes('middle-aged') || lower.includes('46')) return 'Middle-Aged';
  if (lower.includes('adult (30') || lower === 'adult') return 'Adult';
  return 'Young Adult';
}

export function fromStudioAge(studioAge: string): string {
  switch (studioAge) {
    case 'Senior':
      return 'Senior / Mature (60+ years)';
    case 'Middle-Aged':
      return 'Middle-Aged (46–60 years)';
    case 'Adult':
      return 'Adult (30–45 years)';
    case 'Young Adult':
    default:
      return 'Young Adult (20–29 years)';
  }
}

export function toStudioEthnicity(regionEthnicity: string): string {
  switch (regionEthnicity) {
    case 'african_black':
      return 'African';
    case 'east_asian':
    case 'southeast_asian':
      return 'Asian';
    case 'south_asian':
      return 'South Asian';
    case 'mena':
      return 'Middle Eastern';
    case 'caucasian_white':
      return 'Caucasian';
    case 'hispanic_latin':
      return 'Hispanic';
    case 'indigenous':
      return 'Indigenous';
    case 'mixed_multiracial':
      return 'Mixed';
    default:
      return regionEthnicity || 'Mixed';
  }
}

export function fromStudioEthnicity(studioEthnicity: string): string {
  switch (studioEthnicity) {
    case 'African':
      return 'african_black';
    case 'Asian':
      return 'east_asian';
    case 'South Asian':
      return 'south_asian';
    case 'Middle Eastern':
      return 'mena';
    case 'Caucasian':
      return 'caucasian_white';
    case 'Hispanic':
      return 'hispanic_latin';
    case 'Indigenous':
      return 'indigenous';
    case 'Mixed':
    default:
      return 'mixed_multiracial';
  }
}

export function toStudioSkinTone(skinTone: string): string {
  const lower = (skinTone || '').toLowerCase();
  if (lower.includes('type 1') || lower.includes('pale') || lower.includes('porcelain')) {
    return 'Pale';
  }
  if (lower.includes('type 2') || lower.includes('fair') || lower.includes('light')) {
    return 'Fair';
  }
  if (lower.includes('type 4') || lower.includes('olive') || lower.includes('tan')) {
    return 'Olive';
  }
  if (lower.includes('type 5') || lower.includes('bronze') || lower.includes('brown')) {
    return 'Brown';
  }
  if (lower.includes('type 6') || lower.includes('dark') || lower.includes('mahogany') || lower.includes('espresso')) {
    return 'Dark';
  }
  return 'Medium';
}

export function fromStudioSkinTone(studioSkinTone: string): string {
  switch (studioSkinTone) {
    case 'Pale':
      return 'type 1 very light pale porcelain';
    case 'Fair':
      return 'type 2 light fair';
    case 'Olive':
      return 'type 4 olive warm tan caramel undertone';
    case 'Brown':
      return 'type 5 rich bronze medium-dark warm brown undertone';
    case 'Dark':
      return 'type 6 deep dark mahogany rich espresso brown warm undertone';
    case 'Medium':
    default:
      return 'type 3 medium wheatish light olive warm undertone';
  }
}

export function toKebabSlug(name: string): string {
  const slug = (name || 'model')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `model-${Date.now()}`;
}

export function imageResultsToStudioUrls(
  imageResults?: ModelImageResults | null
): string[] {
  if (!imageResults) return [];
  const primary = imageResults.imagen ?? imageResults.openai;
  if (!primary) return [];
  return [primary.straight, primary.left, primary.right].filter(Boolean);
}

export function studioUrlsToThreeAngle(
  imageUrls?: string[] | null
): ThreeAngleImages | undefined {
  if (!Array.isArray(imageUrls) || imageUrls.length === 0) return undefined;
  const straight = imageUrls[0];
  const left = imageUrls[1] ?? straight;
  const right = imageUrls[2] ?? straight;
  if (!straight) return undefined;
  return { straight, left, right };
}

export function serializeStudioModel(
  doc: any,
  linkedHistory?: any
): ApprovedModelItem {
  const obj = typeof doc?.toObject === 'function' ? doc.toObject() : doc;
  const hist =
    linkedHistory && typeof linkedHistory?.toObject === 'function'
      ? linkedHistory.toObject()
      : linkedHistory;
  const histTraits = hist?.formData ?? {};

  const imageUrls: string[] = Array.isArray(obj.imageUrls) ? obj.imageUrls : [];
  const threeAngle = studioUrlsToThreeAngle(imageUrls);

  return {
    id: obj._id.toString(),
    studioId: obj.id,
    name: obj.name || 'Untitled',
    seed: hist?.seed,
    approvalStatus: 'Approved & Locked',
    active: obj.active ?? true,
    sortOrder: typeof obj.sortOrder === 'number' ? obj.sortOrder : 0,
    isLegacy: imageUrls.length === 0 || hist?.source === 'legacy',
    ethnicity: obj.ethnicity || '',
    studioGender: obj.gender || '',
    studioAge: obj.age || '',
    studioSkinTone: obj.skinTone || '',
    imageUrls,
    gender: histTraits.gender || fromStudioGender(obj.gender),
    ageGroup: histTraits.ageGroup || fromStudioAge(obj.age),
    regionEthnicity:
      histTraits.regionEthnicity || fromStudioEthnicity(obj.ethnicity),
    subGroup: histTraits.subGroup || '',
    skinTone: histTraits.skinTone || fromStudioSkinTone(obj.skinTone),
    bodyType: histTraits.bodyType || '',
    hairStyle: histTraits.hairStyle || '',
    hairColor: histTraits.hairColor || '',
    facialHair: histTraits.facialHair,
    marketingArchetype: histTraits.marketingArchetype,
    prompts: hist?.prompts,
    imageResults: threeAngle ? { imagen: threeAngle } : undefined,
    historyId: hist?._id ? hist._id.toString() : undefined,
    createdAt: obj.createdAt
      ? new Date(obj.createdAt).toISOString()
      : new Date().toISOString(),
    updatedAt: obj.updatedAt
      ? new Date(obj.updatedAt).toISOString()
      : undefined,
  };
}

export function toStudioFields(traits: ConfigurationTraits) {
  return {
    gender: toStudioGender(traits.gender),
    age: toStudioAge(traits.ageGroup),
    ethnicity: toStudioEthnicity(traits.regionEthnicity),
    skinTone: toStudioSkinTone(traits.skinTone),
  };
}
