export interface GenerationEngines {
  imagen: boolean;
  openai: boolean;
}

export interface FormDataType {
  gender: string;
  ageGroup: string;
  regionEthnicity: string;
  subGroup: string;
  skinTone: string;
  hairStyle: string;
  hairColor: string;
  marketingArchetype: string;
  bodyType: string;
  /** Male models only */
  facialHair?: string;
  engines: GenerationEngines;
}

/** Alias for form data used in the generator sidebar */
export type GeneratorFormData = FormDataType;

export interface ThreeAngleImages {
  straight: string;
  left: string;
  right: string;
}

export interface ModelImageResults {
  imagen?: ThreeAngleImages;
  openai?: ThreeAngleImages;
}

export interface ModelPrompts {
  straightPrompt: string;
  leftPrompt: string;
  rightPrompt: string;
}

export interface ModelData {
  id?: string;
  name?: string;
  seed: string;
  imageResults: ModelImageResults;
  prompts: ModelPrompts;
  formData: FormDataType;
  approvedId?: string;
  createdAt?: string;
}

export interface ModelHistoryItem {
  id: string;
  seed: string;
  name?: string;
  source: 'single' | 'batch';
  formData: FormDataType;
  prompts: ModelPrompts;
  imageResults: ModelImageResults;
  approvedId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ApprovedModelItem {
  id: string;
  studioId?: string;
  name: string;
  seed?: string;
  approvalStatus: 'Draft' | 'Pending Finalization' | 'Approved & Locked';
  active?: boolean;
  sortOrder?: number;
  isLegacy?: boolean;
  ethnicity?: string;
  studioGender?: string;
  studioAge?: string;
  studioSkinTone?: string;
  imageUrls?: string[];
  gender: string;
  ageGroup: string;
  regionEthnicity: string;
  subGroup: string;
  skinTone: string;
  bodyType: string;
  hairStyle: string;
  hairColor: string;
  facialHair?: string;
  marketingArchetype?: string;
  prompts?: ModelPrompts;
  imageResults?: ModelImageResults;
  historyId?: string;
  createdAt: string;
  updatedAt?: string;
}

export const HISTORY_UPDATED_EVENT = 'kotoor-history-updated';

export const ENGINE_LABELS = {
  imagen: 'Imagen 4',
  openai: 'GPT Image 2',
} as const;

export type EngineKey = keyof typeof ENGINE_LABELS;

export function getActiveEngineKeys(
  results: ModelImageResults | undefined | null
): EngineKey[] {
  if (!results) return [];
  const keys: EngineKey[] = [];
  if (results.imagen) keys.push('imagen');
  if (results.openai) keys.push('openai');
  return keys;
}

export function hasMultipleEngines(
  results: ModelImageResults | undefined | null
): boolean {
  return getActiveEngineKeys(results).length > 1;
}

export function isDraftAssetUrl(url?: string): boolean {
  return Boolean(
    url &&
      (url.includes('/temp-assets/') ||
        url.includes('/temp-drafts/') ||
        url.includes('/model-turnarounds/'))
  );
}

export function hasDraftImageResults(
  results?: ModelImageResults | null
): boolean {
  if (!results) return false;
  for (const key of getActiveEngineKeys(results)) {
    const set = results[key];
    if (!set) continue;
    if (
      isDraftAssetUrl(set.straight) ||
      isDraftAssetUrl(set.left) ||
      isDraftAssetUrl(set.right)
    ) {
      return true;
    }
  }
  return false;
}
