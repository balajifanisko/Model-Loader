"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  BulkImportResult,
  ConfigurationTraits,
  ModelConfig,
} from "@/hooks/useConfigurationTracker";
import type {
  ApprovedModelItem,
  ModelImageResults,
  ModelPrompts,
} from "@/lib/types";
import {
  parseLegacyConfigJson,
  normalizeModelConfig,
  normalizeConfigurationTraits,
} from "@/lib/config-schema";

const LEGACY_STORAGE_KEY = "kotoor_saved_configs";
const MIGRATION_DONE_KEY = "kotoor_saved_configs_migrated_v1";
export const CONFIGS_UPDATED_EVENT = "kotoor-configs-updated";

export type ApproveWithAssetsInput = {
  historyId?: string;
  name: string;
  seed?: string;
  traits: ConfigurationTraits;
  marketingArchetype?: string;
  prompts?: ModelPrompts;
  imageResults?: ModelImageResults;
  allowDuplicateTraits?: boolean;
};

type ConfigurationTrackerContextValue = {
  savedConfigs: ModelConfig[];
  approvedModels: ApprovedModelItem[];
  isHydrated: boolean;
  refreshApproved: () => Promise<void>;
  verifyUniqueConfig: (traits: ConfigurationTraits) => boolean;
  finalizeAndApproveConfig: (
    name: string,
    traits: ConfigurationTraits
  ) => Promise<ModelConfig>;
  approveModelWithAssets: (
    input: ApproveWithAssetsInput
  ) => Promise<ApprovedModelItem>;
  deleteApprovedModel: (id: string) => Promise<void>;
  bulkImportLegacyConfigs: (
    entries: Array<{ name: string; traits: ConfigurationTraits }>
  ) => Promise<BulkImportResult>;
  importLegacyFromJson: (jsonString: string) => Promise<BulkImportResult>;
};

const ConfigurationTrackerContext =
  createContext<ConfigurationTrackerContextValue | null>(null);

function toModelConfig(doc: ApprovedModelItem): ModelConfig {
  const createdMs = doc.createdAt ? new Date(doc.createdAt).getTime() : Date.now();
  return normalizeModelConfig({
    id: doc.id,
    name: doc.name,
    gender: doc.gender,
    ageGroup: doc.ageGroup,
    regionEthnicity: doc.regionEthnicity,
    subGroup: doc.subGroup,
    skinTone: doc.skinTone,
    bodyType: doc.bodyType,
    hairStyle: doc.hairStyle,
    hairColor: doc.hairColor,
    facialHair: doc.facialHair,
    approvalStatus: doc.approvalStatus ?? "Approved & Locked",
    createdAt: Number.isFinite(createdMs) ? createdMs : Date.now(),
  });
}

export function ConfigurationTrackerProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [approvedModels, setApprovedModels] = useState<ApprovedModelItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  const savedConfigs = useMemo(
    () => approvedModels.map(toModelConfig),
    [approvedModels]
  );

  const refreshApproved = useCallback(async () => {
    try {
      const res = await fetch("/api/model/approved", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as ApprovedModelItem[];
        setApprovedModels(data);
      }
    } catch (error) {
      console.error("Failed to fetch approved models:", error);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      // One-time migration from legacy localStorage to MongoDB
      try {
        const migrated = localStorage.getItem(MIGRATION_DONE_KEY);
        const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (!migrated && raw) {
          const legacyItems = JSON.parse(raw) as ModelConfig[];
          if (Array.isArray(legacyItems) && legacyItems.length > 0) {
            const entries = legacyItems.map((item) => ({
              name: item.name,
              traits: normalizeConfigurationTraits(item),
            }));
            const res = await fetch("/api/model/approved", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ entries }),
            });
            if (res.ok) {
              localStorage.setItem(MIGRATION_DONE_KEY, "true");
            }
          } else {
            localStorage.setItem(MIGRATION_DONE_KEY, "true");
          }
        }
      } catch (migrationErr) {
        console.warn("Legacy localStorage migration skipped:", migrationErr);
      }

      await refreshApproved();
      if (active) {
        setIsHydrated(true);
      }
    }

    void init();

    const handleExternalUpdate = () => {
      void refreshApproved();
    };
    window.addEventListener(CONFIGS_UPDATED_EVENT, handleExternalUpdate);
    return () => {
      active = false;
      window.removeEventListener(CONFIGS_UPDATED_EVENT, handleExternalUpdate);
    };
  }, [refreshApproved]);

  const generateConfigHash = useCallback((config: ConfigurationTraits) => {
    const normalized = normalizeConfigurationTraits(config);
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
  }, []);

  const verifyUniqueConfig = useCallback(
    (newConfig: ConfigurationTraits) => {
      const newHash = generateConfigHash(newConfig);
      return !savedConfigs.some(
        (existing) => generateConfigHash(existing) === newHash
      );
    },
    [generateConfigHash, savedConfigs]
  );

  const approveModelWithAssets = useCallback(
    async (input: ApproveWithAssetsInput): Promise<ApprovedModelItem> => {
      if (!input.traits.subGroup?.trim()) {
        throw new Error(
          "Sub-group required: select a specific demographic profile before approval."
        );
      }

      const res = await fetch("/api/model/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      const data = await res.json();
      if (!res.ok) {
        const err = new Error(data.error || "Failed to approve model");
        (err as any).code = data.code;
        (err as any).status = res.status;
        throw err;
      }

      const created = data.item as ApprovedModelItem;
      setApprovedModels((prev) => [created, ...prev]);
      window.dispatchEvent(new CustomEvent(CONFIGS_UPDATED_EVENT));
      return created;
    },
    []
  );

  const finalizeAndApproveConfig = useCallback(
    async (name: string, traits: ConfigurationTraits): Promise<ModelConfig> => {
      const created = await approveModelWithAssets({
        name,
        traits,
        allowDuplicateTraits: false,
      });
      return toModelConfig(created);
    },
    [approveModelWithAssets]
  );

  const deleteApprovedModel = useCallback(async (id: string) => {
    const res = await fetch(`/api/model/approved/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Failed to delete approved model");
    }
    setApprovedModels((prev) => prev.filter((item) => item.id !== id));
    window.dispatchEvent(new CustomEvent(CONFIGS_UPDATED_EVENT));
  }, []);

  const bulkImportLegacyConfigs = useCallback(
    async (
      entries: Array<{ name: string; traits: ConfigurationTraits }>
    ): Promise<BulkImportResult> => {
      const res = await fetch("/api/model/approved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Bulk import failed.");
      }

      if (Array.isArray(data.items) && data.items.length > 0) {
        await refreshApproved();
        window.dispatchEvent(new CustomEvent(CONFIGS_UPDATED_EVENT));
      }

      return {
        imported: data.imported ?? 0,
        skipped: data.skipped ?? 0,
        errors: data.errors ?? [],
      };
    },
    [refreshApproved]
  );

  const importLegacyFromJson = useCallback(
    async (jsonString: string) => {
      const parsed = parseLegacyConfigJson(jsonString);
      return bulkImportLegacyConfigs(parsed);
    },
    [bulkImportLegacyConfigs]
  );

  const value = useMemo(
    () => ({
      savedConfigs,
      approvedModels,
      isHydrated,
      refreshApproved,
      verifyUniqueConfig,
      finalizeAndApproveConfig,
      approveModelWithAssets,
      deleteApprovedModel,
      bulkImportLegacyConfigs,
      importLegacyFromJson,
    }),
    [
      savedConfigs,
      approvedModels,
      isHydrated,
      refreshApproved,
      verifyUniqueConfig,
      finalizeAndApproveConfig,
      approveModelWithAssets,
      deleteApprovedModel,
      bulkImportLegacyConfigs,
      importLegacyFromJson,
    ]
  );

  return (
    <ConfigurationTrackerContext.Provider value={value}>
      {children}
    </ConfigurationTrackerContext.Provider>
  );
}

export function useConfigurationTracker(): ConfigurationTrackerContextValue {
  const context = useContext(ConfigurationTrackerContext);
  if (!context) {
    throw new Error(
      "useConfigurationTracker must be used within ConfigurationTrackerProvider"
    );
  }
  return context;
}
