"use client";

import { useState, useCallback, useRef } from "react";
import { generateModelTurnaroundPrompts } from "@/ai/flows/generate-model-turnaround-prompts";
import {
  generateStraightImage,
  generateProfileImage,
} from "@/ai/flows/generate-model-images";
import {
  getBatchDisplayName,
  getRecordString,
  normalizeConfigurationTraits,
  parseBatchPromptInput,
  toConfigurationTraitsFromRecord,
} from "@/lib/config-schema";
import {
  useConfigurationTracker,
  type ConfigurationTraits,
} from "@/hooks/useConfigurationTracker";
import type { FormDataType } from "@/lib/types";

/** Tier 1: 10 IPM → 3 models × 3 images = 9 images per wave. */
const BATCH_WAVE_SIZE = 3;
const TIER1_THROTTLE_MS = 20_000;

export type BatchItemStatus =
  | "Pending"
  | "Generating Prompts"
  | "Generating Images"
  | "Review"
  | "Approved"
  | "Failed";

export interface BatchItem {
  id: string;
  historyId?: string;
  displayName: string;
  config: Record<string, unknown>;
  status: BatchItemStatus;
  seed?: string;
  prompts?: {
    straightPrompt: string;
    leftPrompt: string;
    rightPrompt: string;
  };
  images?: { straight: string; left: string; right: string };
  error?: string;
}

export interface SkippedBatchItem {
  name: string;
  reasons: string[];
  matchedIn: string[];
}

export interface LoadBatchResult {
  queued: number;
  skipped: SkippedBatchItem[];
}

type BatchPrompts = NonNullable<BatchItem["prompts"]>;

function clientTraitHash(traits: ConfigurationTraits): string {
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
    normalized.facialHair ?? "",
  ].join("|");
}

function createSeed(): string {
  return Math.floor(1000000000 + Math.random() * 9000000000).toString();
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function generatePromptsForItem(
  item: BatchItem
): Promise<{ id: string; prompts: BatchPrompts } | { id: string; error: string }> {
  try {
    const prompts = await generateModelTurnaroundPrompts(
      parseBatchPromptInput(item.config)
    );
    return { id: item.id, prompts };
  } catch (err) {
    return { id: item.id, error: errorMessage(err) };
  }
}

async function generateHeroForItem(
  id: string,
  prompts: BatchPrompts
): Promise<
  | { id: string; prompts: BatchPrompts; straight: string }
  | { id: string; error: string }
> {
  try {
    const straight = await generateStraightImage(prompts.straightPrompt);
    return { id, prompts, straight };
  } catch (err) {
    return { id, error: errorMessage(err) };
  }
}

async function generateProfilesForItem(
  id: string,
  prompts: BatchPrompts,
  straight: string
): Promise<
  | {
      id: string;
      prompts: BatchPrompts;
      images: { straight: string; left: string; right: string };
    }
  | { id: string; error: string }
> {
  try {
    const [left, right] = await Promise.all([
      generateProfileImage(prompts.leftPrompt, straight),
      generateProfileImage(prompts.rightPrompt, straight),
    ]);
    return {
      id,
      prompts,
      images: { straight, left, right },
    };
  } catch (err) {
    return { id, error: errorMessage(err) };
  }
}

async function saveBatchItemToHistory(params: {
  seed: string;
  name: string;
  config: Record<string, unknown>;
  prompts: BatchPrompts;
  images: { straight: string; left: string; right: string };
}): Promise<{
  historyId?: string;
  images: { straight: string; left: string; right: string };
}> {
  const promptInput = parseBatchPromptInput(params.config);
  const formData: FormDataType = {
    ...promptInput,
    facialHair: promptInput.facialHair ?? undefined,
    engines: { imagen: true, openai: false },
  };

  try {
    const res = await fetch("/api/model/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seed: params.seed,
        name: params.name,
        source: "batch",
        formData,
        prompts: params.prompts,
        imageResults: { imagen: params.images },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return {
        historyId: data.item?.id,
        images: data.item?.imageResults?.imagen ?? params.images,
      };
    }
  } catch (err) {
    console.warn("Failed to persist batch item to history:", err);
  }
  return { images: params.images };
}

export function useBatchProcessor(onHistorySaved?: () => void) {
  const [batchQueue, setBatchQueue] = useState<BatchItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const batchQueueRef = useRef<BatchItem[]>([]);
  const processingRef = useRef(false);
  const { approveModelWithAssets } = useConfigurationTracker();

  const setQueue = useCallback(
    (updater: BatchItem[] | ((prev: BatchItem[]) => BatchItem[])) => {
      setBatchQueue((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        batchQueueRef.current = next;
        return next;
      });
    },
    []
  );

  const updateItem = useCallback(
    (id: string, patch: Partial<BatchItem>) => {
      setQueue((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
    },
    [setQueue]
  );

  const loadJsonBatch = useCallback(
    async (jsonString: string): Promise<LoadBatchResult> => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonString);
      } catch {
        throw new Error("Invalid JSON structure. Please check your formatting.");
      }

      const items = Array.isArray(parsed) ? parsed : [parsed];
      if (items.length === 0) {
        throw new Error("JSON array is empty. Add at least one model config.");
      }

      const parsedEntries = items.map((item, index) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new Error(
            `Invalid entry at index ${index}. Each item must be a JSON object.`
          );
        }
        const config = item as Record<string, unknown>;
        const explicitName = getRecordString(
          config,
          "Model Name",
          "name",
          "modelName"
        );
        const displayName = getBatchDisplayName(config, `Model #${index + 1}`);
        const traits = toConfigurationTraitsFromRecord(config);
        return { index, config, explicitName, displayName, traits };
      });

      // Check against server (studio_models + model_histories)
      const checkRes = await fetch("/api/model/check-duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: parsedEntries.map((entry) => ({
            index: entry.index,
            name: entry.explicitName || undefined,
            traits: entry.traits,
          })),
        }),
      });

      if (!checkRes.ok) {
        const errData = await checkRes.json().catch(() => ({}));
        throw new Error(
          errData.error || "Failed to check existing models in database."
        );
      }

      const checkData = (await checkRes.json()) as {
        duplicates: Array<{
          index: number;
          name: string;
          reasons: Array<"name" | "traits">;
          matchedIn: Array<"approved" | "history">;
        }>;
      };

      const dbDuplicateMap = new Map<
        number,
        { reasons: Array<"name" | "traits">; matchedIn: Array<"approved" | "history"> }
      >();
      for (const dup of checkData.duplicates ?? []) {
        dbDuplicateMap.set(dup.index, {
          reasons: dup.reasons,
          matchedIn: dup.matchedIn,
        });
      }

      // Also guard against duplicates already in the active batch queue or within the pasted JSON
      const seenNames = new Set<string>(
        batchQueueRef.current
          .map((q) =>
            getRecordString(q.config, "Model Name", "name", "modelName")
              .trim()
              .toLowerCase()
          )
          .filter(Boolean)
      );
      const seenTraits = new Set<string>(
        batchQueueRef.current
          .map((q) => {
            const t = toConfigurationTraitsFromRecord(q.config);
            return t.subGroup ? clientTraitHash(t) : "";
          })
          .filter(Boolean)
      );

      const newQueue: BatchItem[] = [];
      const skipped: SkippedBatchItem[] = [];

      for (const entry of parsedEntries) {
        const dbMatch = dbDuplicateMap.get(entry.index);
        const normName = entry.explicitName.trim().toLowerCase();
        const tHash = entry.traits.subGroup ? clientTraitHash(entry.traits) : "";

        const reasons = new Set<string>(dbMatch?.reasons ?? []);
        const matchedIn = new Set<string>(
          (dbMatch?.matchedIn ?? []).map((loc) =>
            loc === "approved" ? "Approved" : "History"
          )
        );

        if (normName && seenNames.has(normName)) {
          reasons.add("name");
          matchedIn.add("Queue");
        }
        if (tHash && seenTraits.has(tHash)) {
          reasons.add("traits");
          matchedIn.add("Queue");
        }

        if (reasons.size > 0) {
          skipped.push({
            name: entry.displayName,
            reasons: Array.from(reasons),
            matchedIn: Array.from(matchedIn),
          });
          continue;
        }

        if (normName) seenNames.add(normName);
        if (tHash) seenTraits.add(tHash);

        newQueue.push({
          id: `batch_${crypto.randomUUID()}`,
          displayName: entry.displayName,
          config: entry.config,
          status: "Pending" as BatchItemStatus,
        });
      }

      if (newQueue.length > 0) {
        setQueue((prev) => [...prev, ...newQueue]);
      }

      return { queued: newQueue.length, skipped };
    },
    [setQueue]
  );

  const processWave = useCallback(
    async (wave: BatchItem[]) => {
      wave.forEach((item) =>
        updateItem(item.id, { status: "Generating Prompts", error: undefined })
      );

      const promptResults = await Promise.all(
        wave.map((item) => generatePromptsForItem(item))
      );

      const readyForHero: Array<{ id: string; prompts: BatchPrompts }> = [];
      for (const result of promptResults) {
        if ("error" in result) {
          updateItem(result.id, { status: "Failed", error: result.error });
        } else {
          readyForHero.push(result);
        }
      }

      if (readyForHero.length === 0) return;

      readyForHero.forEach(({ id }) =>
        updateItem(id, { status: "Generating Images" })
      );

      const heroResults = await Promise.all(
        readyForHero.map(({ id, prompts }) =>
          generateHeroForItem(id, prompts)
        )
      );

      const readyForProfiles: Array<{
        id: string;
        prompts: BatchPrompts;
        straight: string;
      }> = [];
      for (const result of heroResults) {
        if ("error" in result) {
          updateItem(result.id, { status: "Failed", error: result.error });
        } else {
          readyForProfiles.push(result);
        }
      }

      if (readyForProfiles.length === 0) return;

      const profileResults = await Promise.all(
        readyForProfiles.map(({ id, prompts, straight }) =>
          generateProfilesForItem(id, prompts, straight)
        )
      );

      for (const result of profileResults) {
        if ("error" in result) {
          updateItem(result.id, { status: "Failed", error: result.error });
        } else {
          const seed = createSeed();
          const item = batchQueueRef.current.find((i) => i.id === result.id);
          const persisted = await saveBatchItemToHistory({
            seed,
            name: item?.displayName || `Batch Model ${seed}`,
            config: item?.config || {},
            prompts: result.prompts,
            images: result.images,
          });
          if (persisted.historyId) {
            onHistorySaved?.();
          }
          updateItem(result.id, {
            status: "Review",
            historyId: persisted.historyId,
            prompts: result.prompts,
            images: persisted.images,
            seed,
          });
        }
      }
    },
    [onHistorySaved, updateItem]
  );

  const processBatchWaves = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    setIsProcessing(true);

    try {
      while (true) {
        const pending = batchQueueRef.current.filter(
          (item) => item.status === "Pending"
        );
        if (pending.length === 0) break;

        const wave = pending.slice(0, BATCH_WAVE_SIZE);
        await processWave(wave);

        const hasMorePending = batchQueueRef.current.some(
          (item) => item.status === "Pending"
        );
        if (hasMorePending) {
          await new Promise((resolve) => setTimeout(resolve, TIER1_THROTTLE_MS));
        }
      }
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
    }
  }, [processWave]);

  const startBatch = useCallback(() => {
    if (!processingRef.current) {
      void processBatchWaves();
    }
  }, [processBatchWaves]);

  const approveItem = useCallback(
    async (id: string, name: string) => {
      const item = batchQueueRef.current.find((i) => i.id === id);
      if (!item?.images) {
        throw new Error("No images available to approve.");
      }

      const marketingArchetype = getRecordString(
        item.config,
        "marketingArchetype",
        "Marketing Archetype"
      );

      const approved = await approveModelWithAssets({
        historyId: item.historyId,
        name,
        seed: item.seed,
        traits: toConfigurationTraitsFromRecord(item.config),
        marketingArchetype: marketingArchetype || undefined,
        prompts: item.prompts,
        imageResults: { imagen: item.images },
      });

      updateItem(id, {
        status: "Approved",
        images: approved.imageResults?.imagen ?? item.images,
      });
    },
    [approveModelWithAssets, updateItem]
  );

  const regenerateItem = useCallback(
    (id: string) => {
      updateItem(id, {
        status: "Pending",
        historyId: undefined,
        images: undefined,
        prompts: undefined,
        seed: undefined,
        error: undefined,
      });
      if (!processingRef.current) {
        void processBatchWaves();
      }
    },
    [processBatchWaves, updateItem]
  );

  const regenerateAngle = useCallback(
    async (
      id: string,
      angle: "straight" | "left" | "right",
      customPrompt?: string
    ) => {
      const item = batchQueueRef.current.find((i) => i.id === id);
      if (!item?.images || !item?.prompts) {
        throw new Error("Model images are not available yet.");
      }

      const promptKey = `${angle}Prompt` as
        | "straightPrompt"
        | "leftPrompt"
        | "rightPrompt";
      const promptToUse = customPrompt?.trim() || item.prompts[promptKey];

      const res = await fetch("/api/model/regenerate-angle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          historyId: item.historyId,
          angle,
          engine: "imagen",
          prompt: promptToUse,
          straightReferenceUrl: item.images.straight,
          seed: item.seed,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Failed to regenerate ${angle} image.`);
      }

      setQueue((prev) =>
        prev.map((curr) => {
          if (curr.id !== id || !curr.images || !curr.prompts) return curr;
          return {
            ...curr,
            images: {
              ...curr.images,
              [angle]: data.imageUrl,
            },
            prompts: {
              ...curr.prompts,
              [promptKey]: data.prompt ?? promptToUse,
            },
          };
        })
      );

      if (item.historyId) {
        onHistorySaved?.();
      }
    },
    [onHistorySaved, setQueue]
  );

  return {
    batchQueue,
    isProcessing,
    loadJsonBatch,
    startBatch,
    approveItem,
    regenerateItem,
    regenerateAngle,
  };
}
