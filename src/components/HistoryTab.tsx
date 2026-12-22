"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Maximize2,
  RefreshCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import {
  ENGINE_LABELS,
  HISTORY_UPDATED_EVENT,
  getActiveEngineKeys,
  hasDraftImageResults,
  type ModelHistoryItem,
} from "@/lib/types";
import { GENDERS, getRegionLabel, regionEthnicityOptions } from "@/lib/constants";
import { toConfigurationTraits } from "@/lib/constants";
import { downloadModelZip } from "@/lib/download-utils";
import { useConfigurationTracker } from "@/hooks/useConfigurationTracker";
import { useToast } from "@/hooks/use-toast";
import { ModelTurnaroundModal } from "@/components/ModelTurnaroundModal";

export function HistoryTab({
  refreshTrigger,
  onApproved,
}: {
  refreshTrigger: number;
  onApproved?: () => void;
}) {
  const { approveModelWithAssets } = useConfigurationTracker();
  const { toast } = useToast();

  const [history, setHistory] = useState<ModelHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedItem, setExpandedItem] = useState<ModelHistoryItem | null>(
    null
  );
  const [selectedGender, setSelectedGender] = useState<string>("All");
  const [selectedRegion, setSelectedRegion] = useState<string>("All");
  const [selectedSource, setSelectedSource] = useState<string>("All");
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [pushingId, setPushingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [regeneratingAngleKey, setRegeneratingAngleKey] = useState<
    string | null
  >(null);
  const [promptJsonMap, setPromptJsonMap] = useState<Record<string, string>>({});

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/model/history", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as ModelHistoryItem[];
        setHistory(data);
        const nextMap: Record<string, string> = {};
        data.forEach((item) => {
          nextMap[item.id] = JSON.stringify(item.prompts, null, 2);
        });
        setPromptJsonMap(nextMap);
      }
    } catch (e) {
      console.error("Failed to fetch history:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory, refreshTrigger]);

  const filteredHistory = useMemo(() => {
    return history.filter((item) => {
      if (selectedGender !== "All" && item.formData?.gender !== selectedGender) {
        return false;
      }
      if (
        selectedRegion !== "All" &&
        item.formData?.regionEthnicity !== selectedRegion
      ) {
        return false;
      }
      if (selectedSource !== "All" && item.source !== selectedSource) {
        return false;
      }
      return true;
    });
  }, [history, selectedGender, selectedRegion, selectedSource]);

  const handleNameChange = (id: string, name: string) => {
    setHistory((prev) =>
      prev.map((item) => (item.id === id ? { ...item, name } : item))
    );
    if (expandedItem?.id === id) {
      setExpandedItem((prev) => (prev ? { ...prev, name } : null));
    }
  };

  const handleSave = async (item: ModelHistoryItem) => {
    setSavingId(item.id);
    try {
      const rawPromptJson = promptJsonMap[item.id];
      let parsedPrompts = item.prompts;
      if (rawPromptJson) {
        try {
          parsedPrompts = JSON.parse(rawPromptJson);
        } catch {
          toast({
            variant: "destructive",
            title: "Invalid JSON",
            description: "Prompts JSON must be valid JSON before saving.",
          });
          setSavingId(null);
          return;
        }
      }

      const res = await fetch(`/api/model/history/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: item.name ?? "",
          prompts: parsedPrompts,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setHistory((prev) =>
          prev.map((h) => (h.id === item.id ? data.item : h))
        );
        toast({
          title: "Saved",
          description: "History record updated in MongoDB.",
        });
      } else {
        throw new Error(data.error || "Failed to save");
      }
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Save failed",
        description: e.message || "Could not update history item.",
      });
    } finally {
      setSavingId(null);
    }
  };

  const handlePushToGCP = async (item: ModelHistoryItem) => {
    setPushingId(item.id);
    try {
      const res = await fetch("/api/model/push-gcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to push to GCP");
      }

      setHistory((prev) =>
        prev.map((h) =>
          h.id === item.id
            ? { ...h, imageResults: data.imageResults ?? h.imageResults }
            : h
        )
      );
      if (expandedItem?.id === item.id) {
        setExpandedItem((prev) =>
          prev
            ? { ...prev, imageResults: data.imageResults ?? prev.imageResults }
            : null
        );
      }
      toast({
        title: "Pushed to GCP",
        description: "Turnaround images promoted to permanent GCS storage.",
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Push to GCP failed",
        description: e.message || "Unknown error",
      });
    } finally {
      setPushingId(null);
    }
  };

  const handleApprove = async (item: ModelHistoryItem) => {
    const defaultName =
      item.name?.trim() ||
      `${getRegionLabel(item.formData.regionEthnicity)} ${item.formData.gender.split("/")[0].trim()} - ${item.seed.slice(-4)}`;

    const chosenName = window.prompt(
      "Enter a unique profile identity name for this approved model:",
      defaultName
    );
    if (chosenName === null) return;

    const finalName = chosenName.trim() || defaultName;
    setApprovingId(item.id);

    const submitApproval = async (allowDuplicateTraits: boolean) => {
      const approved = await approveModelWithAssets({
        historyId: item.id,
        name: finalName,
        seed: item.seed,
        traits: toConfigurationTraits(item.formData),
        marketingArchetype: item.formData.marketingArchetype,
        prompts: item.prompts,
        imageResults: item.imageResults,
        allowDuplicateTraits,
      });

      setHistory((prev) =>
        prev.map((h) =>
          h.id === item.id
            ? {
                ...h,
                name: finalName,
                approvedId: approved.id,
                imageResults: approved.imageResults ?? h.imageResults,
              }
            : h
        )
      );
      if (expandedItem?.id === item.id) {
        setExpandedItem((prev) =>
          prev
            ? {
                ...prev,
                name: finalName,
                approvedId: approved.id,
                imageResults: approved.imageResults ?? prev.imageResults,
              }
            : null
        );
      }

      toast({
        title: "Model Approved",
        description: `"${finalName}" promoted to GCS and saved to Approved Models.`,
      });
      window.dispatchEvent(new CustomEvent(HISTORY_UPDATED_EVENT));
      onApproved?.();
    };

    try {
      await submitApproval(false);
    } catch (e: any) {
      if (e?.code === "DUPLICATE_TRAITS" || e?.status === 409) {
        const forceApprove = window.confirm(
          `${e.message}\n\nDo you want to approve this generated model as an additional visual variant anyway?`
        );
        if (forceApprove) {
          try {
            await submitApproval(true);
            return;
          } catch (retryErr: any) {
            toast({
              variant: "destructive",
              title: "Approval failed",
              description: retryErr.message || "Unknown error",
            });
            return;
          }
        }
      } else {
        toast({
          variant: "destructive",
          title: "Approval failed",
          description: e.message || "Unknown error",
        });
      }
    } finally {
      setApprovingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this generated model from History?")) return;
    try {
      const res = await fetch(`/api/model/history/${id}`, { method: "DELETE" });
      if (res.ok) {
        setHistory((prev) => prev.filter((item) => item.id !== id));
        if (expandedItem?.id === id) setExpandedItem(null);
        window.dispatchEvent(new CustomEvent(HISTORY_UPDATED_EVENT));
      }
    } catch (e) {
      console.error("Failed to delete history item:", e);
    }
  };

  const handleDownloadZip = async (item: ModelHistoryItem) => {
    try {
      const safeName = (item.name || item.seed)
        .replace(/[^\w\s-]/g, "")
        .trim()
        .replace(/\s+/g, "_")
        .slice(0, 40);
      await downloadModelZip({
        seed: item.seed,
        images: item.imageResults,
        prompts: item.prompts,
        zipFilename: `model_${safeName || item.seed}.zip`,
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Download failed",
        description: e.message || "Could not prepare ZIP.",
      });
    }
  };

  const handleRegenerateAngle = async (
    item: ModelHistoryItem,
    engineKey: "imagen" | "openai",
    angle: "straight" | "left" | "right"
  ) => {
    const engineImages = item.imageResults?.[engineKey];
    if (!engineImages) return;

    let parsedPrompts = item.prompts;
    const rawPromptJson = promptJsonMap[item.id];
    if (rawPromptJson) {
      try {
        parsedPrompts = JSON.parse(rawPromptJson);
      } catch {
        // fallback to saved item.prompts
      }
    }

    const promptKey = `${angle}Prompt` as
      | "straightPrompt"
      | "leftPrompt"
      | "rightPrompt";
    const promptToUse = parsedPrompts?.[promptKey] || item.prompts[promptKey];
    const key = `${item.id}:${engineKey}:${angle}`;

    setRegeneratingAngleKey(key);
    try {
      const res = await fetch("/api/model/regenerate-angle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          historyId: item.id,
          angle,
          engine: engineKey,
          prompt: promptToUse,
          straightReferenceUrl: engineImages.straight,
          seed: item.seed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Failed to regenerate ${angle} image.`);
      }

      const updatedItem: ModelHistoryItem = data.item ?? {
        ...item,
        imageResults: {
          ...item.imageResults,
          [engineKey]: {
            ...engineImages,
            [angle]: data.imageUrl,
          },
        },
        prompts: {
          ...item.prompts,
          [promptKey]: data.prompt ?? promptToUse,
        },
      };

      setHistory((prev) =>
        prev.map((h) => (h.id === item.id ? updatedItem : h))
      );
      if (expandedItem?.id === item.id) {
        setExpandedItem(updatedItem);
      }
      setPromptJsonMap((prev) => ({
        ...prev,
        [item.id]: JSON.stringify(updatedItem.prompts, null, 2),
      }));

      toast({
        title: "Angle regenerated",
        description: `Updated ${angle} view for ${item.name || item.seed}.`,
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Regeneration failed",
        description: e.message || "Could not regenerate angle.",
      });
    } finally {
      setRegeneratingAngleKey(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64 text-slate-400">
        <RefreshCcw className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-slate-400 space-y-3">
        <p className="text-lg font-medium">No generated models yet.</p>
        <p className="text-sm text-slate-500">
          Head to the Generator tab to create your first 3-angle model turnaround.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
          Generated Models
          <span className="bg-slate-800 text-sm px-3 py-1 rounded-full text-slate-300 font-medium">
            {filteredHistory.length} total
          </span>
        </h2>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl">
            <label className="text-xs text-slate-400 font-medium">Gender:</label>
            <select
              className="bg-transparent text-slate-200 outline-none text-xs cursor-pointer"
              value={selectedGender}
              onChange={(e) => setSelectedGender(e.target.value)}
            >
              <option value="All" className="bg-slate-900">
                All
              </option>
              {GENDERS.map((g) => (
                <option key={g} value={g} className="bg-slate-900">
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl">
            <label className="text-xs text-slate-400 font-medium">Region:</label>
            <select
              className="bg-transparent text-slate-200 outline-none text-xs cursor-pointer"
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
            >
              <option value="All" className="bg-slate-900">
                All Regions
              </option>
              {regionEthnicityOptions.map((r) => (
                <option key={r.value} value={r.value} className="bg-slate-900">
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl">
            <label className="text-xs text-slate-400 font-medium">Source:</label>
            <select
              className="bg-transparent text-slate-200 outline-none text-xs cursor-pointer"
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value)}
            >
              <option value="All" className="bg-slate-900">
                All
              </option>
              <option value="single" className="bg-slate-900">
                Single
              </option>
              <option value="batch" className="bg-slate-900">
                Batch
              </option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {filteredHistory.map((item) => {
          const engineKeys = getActiveEngineKeys(item.imageResults);
          const primaryEngine = engineKeys[0];
          const primaryImages = primaryEngine
            ? item.imageResults[primaryEngine]
            : undefined;
          const isDraft = hasDraftImageResults(item.imageResults);
          const isApproved = Boolean(item.approvedId);

          return (
            <div
              key={item.id}
              className="bg-slate-950 rounded-xl border border-slate-800 p-6 flex flex-col lg:flex-row gap-6 hover:border-slate-700 transition"
            >
              {/* Left: 3-angle preview strip + action buttons */}
              <div className="w-full lg:w-5/12 flex-shrink-0 flex flex-col gap-3">
                {primaryImages && primaryEngine && (
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: "straight" as const, label: "Straight", url: primaryImages.straight },
                        { key: "left" as const, label: "Left", url: primaryImages.left },
                        { key: "right" as const, label: "Right", url: primaryImages.right },
                      ] as const
                    ).map((angle) => {
                      const isThisRegen =
                        regeneratingAngleKey ===
                        `${item.id}:${primaryEngine}:${angle.key}`;
                      return (
                        <div
                          key={angle.label}
                          onClick={() => setExpandedItem(item)}
                          className="relative aspect-[3/4] bg-slate-900 rounded-lg overflow-hidden border border-slate-800 cursor-pointer group"
                        >
                          <span className="absolute top-1.5 left-1.5 bg-black/70 text-[10px] text-slate-200 px-1.5 py-0.5 rounded z-10">
                            {angle.label}
                          </span>
                          {!isApproved && (
                            <button
                              type="button"
                              disabled={Boolean(regeneratingAngleKey)}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRegenerateAngle(
                                  item,
                                  primaryEngine,
                                  angle.key
                                );
                              }}
                              title={`Regenerate only ${angle.label}`}
                              className="absolute bottom-1.5 right-1.5 z-10 bg-black/80 hover:bg-amber-600 text-amber-300 hover:text-white p-1.5 rounded-md opacity-0 group-hover:opacity-100 disabled:opacity-50 transition"
                            >
                              <RefreshCcw
                                className={`w-3 h-3 ${
                                  isThisRegen ? "animate-spin" : ""
                                }`}
                              />
                            </button>
                          )}
                          <img
                            src={angle.url}
                            alt={angle.label}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                          {isThisRegen && (
                            <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-1 z-20">
                              <RefreshCcw className="w-5 h-5 animate-spin text-amber-400" />
                              <span className="text-[10px] text-slate-200">
                                Regenerating…
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandedItem(item)}
                    className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 transition"
                  >
                    <Maximize2 className="w-3.5 h-3.5" /> Expand
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDownloadZip(item)}
                    className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5" /> Download ZIP
                  </button>

                  {isDraft && (
                    <button
                      type="button"
                      onClick={() => void handlePushToGCP(item)}
                      disabled={pushingId === item.id}
                      className="py-2 px-3 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 transition"
                    >
                      {pushingId === item.id ? (
                        <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {pushingId === item.id ? "Pushing..." : "Push to GCP"}
                    </button>
                  )}

                  {isApproved ? (
                    <span className="py-2 px-3 bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold rounded-lg flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5" /> Approved
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleApprove(item)}
                      disabled={approvingId === item.id}
                      className="py-2 px-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                    >
                      {approvingId === item.id ? (
                        <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      {approvingId === item.id ? "Approving..." : "Approve"}
                    </button>
                  )}
                </div>
              </div>

              {/* Right: metadata + editable name & prompts */}
              <div className="w-full lg:w-7/12 flex flex-col gap-3 min-w-0">
                <div className="flex justify-between items-start gap-3">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>{new Date(item.createdAt).toLocaleString()}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        Seed: {item.seed}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 uppercase text-[10px] font-semibold">
                        {item.source}
                      </span>
                      {engineKeys.map((k) => (
                        <span
                          key={k}
                          className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]"
                        >
                          {ENGINE_LABELS[k]}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={item.name ?? ""}
                        onChange={(e) => handleNameChange(item.id, e.target.value)}
                        placeholder="Optional model name..."
                        className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                      {[
                        item.formData?.gender,
                        item.formData?.ageGroup,
                        getRegionLabel(item.formData?.regionEthnicity ?? ""),
                        item.formData?.subGroup,
                        item.formData?.skinTone,
                        item.formData?.bodyType,
                        item.formData?.hairStyle,
                        item.formData?.hairColor,
                        item.formData?.facialHair,
                        item.formData?.marketingArchetype,
                      ]
                        .filter(Boolean)
                        .map((trait, idx) => (
                          <span
                            key={idx}
                            className="bg-slate-900 border border-slate-800 text-slate-300 px-2 py-0.5 rounded-md"
                          >
                            {trait}
                          </span>
                        ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="text-slate-500 hover:text-red-400 transition flex-shrink-0 p-1"
                    title="Delete from History"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>

                {/* Editable Prompts JSON */}
                <div className="flex-1 bg-slate-900 rounded-lg border border-slate-800 flex flex-col overflow-hidden min-h-[200px]">
                  <div className="flex justify-between items-center px-3 py-2 border-b border-slate-800 bg-slate-950/60">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Turnaround Prompts (JSON)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSave(item)}
                        disabled={savingId === item.id}
                        className="text-emerald-400 hover:text-emerald-300 disabled:opacity-50 flex items-center gap-1 text-xs px-2 py-1 bg-emerald-950/40 rounded transition"
                      >
                        {savingId === item.id ? (
                          <RefreshCcw className="w-3 h-3 animate-spin" />
                        ) : (
                          <Save className="w-3 h-3" />
                        )}
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            promptJsonMap[item.id] ??
                              JSON.stringify(item.prompts, null, 2)
                          );
                          toast({ title: "Copied prompts JSON" });
                        }}
                        className="text-slate-400 hover:text-white flex items-center gap-1 text-xs px-2 py-1"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={
                      promptJsonMap[item.id] ??
                      JSON.stringify(item.prompts, null, 2)
                    }
                    onChange={(e) =>
                      setPromptJsonMap((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    className="w-full flex-1 min-h-[170px] bg-slate-950 p-3 border-0 text-xs text-emerald-400 font-mono resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <ModelTurnaroundModal
        open={Boolean(expandedItem)}
        onClose={() => setExpandedItem(null)}
        title={expandedItem?.name || `Seed ${expandedItem?.seed ?? ""}`}
        subtitle={
          expandedItem
            ? `${expandedItem.formData.gender} · ${expandedItem.formData.ageGroup} · ${getRegionLabel(expandedItem.formData.regionEthnicity)} · ${expandedItem.formData.subGroup}`
            : undefined
        }
        seed={expandedItem?.seed}
        imageResults={expandedItem?.imageResults}
        prompts={expandedItem?.prompts}
        isDraft={hasDraftImageResults(expandedItem?.imageResults)}
        isApproved={Boolean(expandedItem?.approvedId)}
        approving={Boolean(expandedItem && approvingId === expandedItem.id)}
        pushing={Boolean(expandedItem && pushingId === expandedItem.id)}
        regeneratingAngleKey={
          expandedItem &&
          regeneratingAngleKey?.startsWith(`${expandedItem.id}:`)
            ? regeneratingAngleKey.slice(expandedItem.id.length + 1)
            : null
        }
        onRegenerateAngle={
          expandedItem
            ? (engine, angle) =>
                void handleRegenerateAngle(expandedItem, engine, angle)
            : undefined
        }
        onApprove={
          expandedItem ? () => void handleApprove(expandedItem) : undefined
        }
        onPushToGCP={
          expandedItem ? () => void handlePushToGCP(expandedItem) : undefined
        }
        onBulkDownload={
          expandedItem ? () => void handleDownloadZip(expandedItem) : undefined
        }
      />
    </div>
  );
}
