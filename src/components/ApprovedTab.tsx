"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  ImageOff,
  Maximize2,
  RefreshCcw,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import {
  getActiveEngineKeys,
  type ApprovedModelItem,
} from "@/lib/types";
import {
  STUDIO_AGES,
  STUDIO_ETHNICITIES,
  STUDIO_GENDERS,
  STUDIO_SKIN_TONES,
} from "@/lib/studio-model-mapper";
import { downloadModelZip } from "@/lib/download-utils";
import { useConfigurationTracker } from "@/hooks/useConfigurationTracker";
import { useToast } from "@/hooks/use-toast";
import { ModelTurnaroundModal } from "@/components/ModelTurnaroundModal";
import { ApprovedSheetExport } from "@/components/ApprovedSheetExport";

type StudioEditState = {
  name: string;
  gender: string;
  ethnicity: string;
  age: string;
  skinTone: string;
  sortOrder: number;
};

export function ApprovedTab({ refreshTrigger }: { refreshTrigger: number }) {
  const {
    approvedModels,
    isHydrated,
    refreshApproved,
    deleteApprovedModel,
  } = useConfigurationTracker();
  const { toast } = useToast();

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedGender, setSelectedGender] = useState<string>("All");
  const [selectedEthnicity, setSelectedEthnicity] = useState<string>("All");
  const [selectedStatus, setSelectedStatus] = useState<string>("All");
  const [sortBy, setSortBy] = useState<
    "createdAt_desc" | "createdAt_asc" | "sortOrder_desc"
  >("createdAt_desc");
  const [expandedItem, setExpandedItem] = useState<ApprovedModelItem | null>(
    null
  );
  const [edits, setEdits] = useState<Record<string, StudioEditState>>({});
  const [promptJsonEdits, setPromptJsonEdits] = useState<
    Record<string, string>
  >({});
  const [jsonViewMap, setJsonViewMap] = useState<
    Record<string, "studio" | "prompts">
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    async function sync() {
      setRefreshing(true);
      await refreshApproved();
      if (active) setRefreshing(false);
    }
    void sync();
    return () => {
      active = false;
    };
  }, [refreshApproved, refreshTrigger]);

  useEffect(() => {
    setEdits((prev) => {
      const next = { ...prev };
      approvedModels.forEach((m) => {
        if (!next[m.id]) {
          next[m.id] = {
            name: m.name,
            gender: m.studioGender || "Female",
            ethnicity: m.ethnicity || "Mixed",
            age: m.studioAge || "Young Adult",
            skinTone: m.studioSkinTone || "Medium",
            sortOrder: m.sortOrder ?? 0,
          };
        }
      });
      return next;
    });
    setPromptJsonEdits((prev) => {
      const next = { ...prev };
      approvedModels.forEach((m) => {
        if (next[m.id] === undefined && m.prompts) {
          next[m.id] = JSON.stringify(m.prompts, null, 2);
        }
      });
      return next;
    });
  }, [approvedModels]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = approvedModels.filter((item) => {
      if (q) {
        const hay = `${item.name} ${item.studioId ?? ""} ${item.subGroup ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (
        selectedGender !== "All" &&
        (item.studioGender || "") !== selectedGender
      ) {
        return false;
      }
      if (
        selectedEthnicity !== "All" &&
        (item.ethnicity || "") !== selectedEthnicity
      ) {
        return false;
      }
      if (selectedStatus === "active" && item.active === false) return false;
      if (selectedStatus === "inactive" && item.active !== false) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "sortOrder_desc") {
        const orderDiff = (b.sortOrder ?? 0) - (a.sortOrder ?? 0);
        if (orderDiff !== 0) return orderDiff;
      }
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return sortBy === "createdAt_asc" ? timeA - timeB : timeB - timeA;
    });
  }, [
    approvedModels,
    searchQuery,
    selectedGender,
    selectedEthnicity,
    selectedStatus,
    sortBy,
  ]);

  const updateEditField = <K extends keyof StudioEditState>(
    id: string,
    field: K,
    value: StudioEditState[K]
  ) => {
    setEdits((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] ?? {
          name: "",
          gender: "Female",
          ethnicity: "Mixed",
          age: "Young Adult",
          skinTone: "Medium",
          sortOrder: 0,
        }),
        [field]: value,
      },
    }));
  };

  const handleToggleActive = async (item: ApprovedModelItem) => {
    setTogglingId(item.id);
    try {
      const nextActive = !(item.active ?? true);
      const res = await fetch(`/api/model/approved/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to toggle active status");
      }
      await refreshApproved();
      toast({
        title: nextActive ? "Model Activated" : "Model Deactivated",
        description: `"${item.name}" is now ${nextActive ? "active" : "inactive"} in studio_models.`,
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Update failed",
        description: e.message || "Could not update active state.",
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleSave = async (item: ApprovedModelItem) => {
    setSavingId(item.id);
    try {
      const edit = edits[item.id];
      const editedName = (edit?.name ?? item.name).trim();
      if (!editedName) {
        toast({
          variant: "destructive",
          title: "Name required",
          description: "Model name cannot be empty.",
        });
        setSavingId(null);
        return;
      }

      let parsedPrompts = item.prompts;
      const rawPrompts = promptJsonEdits[item.id];
      if (rawPrompts) {
        try {
          parsedPrompts = JSON.parse(rawPrompts);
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

      const res = await fetch(`/api/model/approved/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editedName,
          gender: edit?.gender ?? item.studioGender,
          ethnicity: edit?.ethnicity ?? item.ethnicity,
          age: edit?.age ?? item.studioAge,
          skinTone: edit?.skinTone ?? item.studioSkinTone,
          sortOrder: edit?.sortOrder ?? item.sortOrder,
          prompts: parsedPrompts,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update studio model");
      }

      await refreshApproved();
      toast({
        title: "Saved",
        description: "Updated in studio_models collection.",
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Save failed",
        description: e.message || "Could not save changes.",
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (item: ApprovedModelItem) => {
    if (
      !window.confirm(
        `Delete "${item.name}" from studio_models? This removes it from the app catalog.`
      )
    ) {
      return;
    }
    try {
      await deleteApprovedModel(item.id);
      if (expandedItem?.id === item.id) setExpandedItem(null);
      toast({
        title: "Deleted",
        description: `"${item.name}" removed from studio_models.`,
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Delete failed",
        description: e.message || "Could not delete model.",
      });
    }
  };

  const handleDownloadZip = async (item: ApprovedModelItem) => {
    if (!item.imageResults) return;
    try {
      const safeName = item.name
        .replace(/[^\w\s-]/g, "")
        .trim()
        .replace(/\s+/g, "_")
        .slice(0, 40);
      await downloadModelZip({
        seed: item.seed || item.studioId || item.id,
        images: item.imageResults,
        prompts: item.prompts,
        zipFilename: `studio_${safeName || item.id}.zip`,
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Download failed",
        description: e.message || "Could not prepare ZIP.",
      });
    }
  };

  if (!isHydrated || (refreshing && approvedModels.length === 0)) {
    return (
      <div className="flex justify-center items-center h-64 text-slate-400">
        <RefreshCcw className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (approvedModels.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-slate-400 space-y-3">
        <p className="text-lg font-medium">No models in studio_models yet.</p>
        <p className="text-sm text-slate-500">
          Head to the Generator or History tab and approve a model!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-3">
            Approved Studio Models
            <span className="bg-slate-800 text-sm px-3 py-1 rounded-full text-slate-300 font-medium">
              {filteredList.length} / {approvedModels.length}
            </span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Synced directly with <code className="text-emerald-400">studio_models</code> collection in MongoDB
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or id..."
              className="bg-transparent text-slate-200 outline-none text-xs w-40"
            />
          </div>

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
              {STUDIO_GENDERS.map((g) => (
                <option key={g} value={g} className="bg-slate-900">
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl">
            <label className="text-xs text-slate-400 font-medium">
              Ethnicity:
            </label>
            <select
              className="bg-transparent text-slate-200 outline-none text-xs cursor-pointer"
              value={selectedEthnicity}
              onChange={(e) => setSelectedEthnicity(e.target.value)}
            >
              <option value="All" className="bg-slate-900">
                All
              </option>
              {STUDIO_ETHNICITIES.map((eth) => (
                <option key={eth} value={eth} className="bg-slate-900">
                  {eth}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl">
            <label className="text-xs text-slate-400 font-medium">Status:</label>
            <select
              className="bg-transparent text-slate-200 outline-none text-xs cursor-pointer"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
            >
              <option value="All" className="bg-slate-900">
                All
              </option>
              <option value="active" className="bg-slate-900">
                Active Only
              </option>
              <option value="inactive" className="bg-slate-900">
                Inactive Only
              </option>
            </select>
          </div>

          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl">
            <label className="text-xs text-slate-400 font-medium">Sort:</label>
            <select
              className="bg-transparent text-slate-200 outline-none text-xs cursor-pointer"
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as
                    | "createdAt_desc"
                    | "createdAt_asc"
                    | "sortOrder_desc"
                )
              }
            >
              <option value="createdAt_desc" className="bg-slate-900">
                Newest (createdAt)
              </option>
              <option value="createdAt_asc" className="bg-slate-900">
                Oldest (createdAt)
              </option>
              <option value="sortOrder_desc" className="bg-slate-900">
                Sort Order
              </option>
            </select>
          </div>
        </div>
      </div>

      <ApprovedSheetExport items={filteredList} />

      <div className="grid grid-cols-1 gap-6">
        {filteredList.map((item) => {
          const engineKeys = getActiveEngineKeys(item.imageResults);
          const primaryEngine = engineKeys[0];
          const primaryImages = primaryEngine
            ? item.imageResults?.[primaryEngine]
            : undefined;
          const edit = edits[item.id];
          const isActive = item.active ?? true;

          const activeJsonView =
            item.prompts && jsonViewMap[item.id] === "prompts"
              ? "prompts"
              : "studio";

          const studioJsonPreview = {
            id: item.studioId,
            name: edit?.name ?? item.name,
            gender: edit?.gender ?? item.studioGender,
            ethnicity: edit?.ethnicity ?? item.ethnicity,
            age: edit?.age ?? item.studioAge,
            skinTone: edit?.skinTone ?? item.studioSkinTone,
            sortOrder: edit?.sortOrder ?? item.sortOrder,
            active: isActive,
            imageUrls: item.imageUrls ?? [],
            createdAt: item.createdAt,
            ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
          };

          return (
            <div
              key={item.id}
              className="bg-slate-950 rounded-xl border border-slate-800 p-6 flex flex-col lg:flex-row gap-6 hover:border-slate-700 transition"
            >
              {/* Left: 3-angle images or Legacy placeholder */}
              <div className="w-full lg:w-5/12 flex-shrink-0 flex flex-col gap-3">
                {primaryImages ? (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { label: "Photo 1", url: primaryImages.straight },
                          { label: "Photo 2", url: primaryImages.left },
                          { label: "Photo 3", url: primaryImages.right },
                        ] as const
                      ).map((angle) => (
                        <div
                          key={angle.label}
                          onClick={() => setExpandedItem(item)}
                          className="relative aspect-[3/4] bg-slate-900 rounded-lg overflow-hidden border border-slate-800 cursor-pointer group"
                        >
                          <span className="absolute top-1.5 left-1.5 bg-black/70 text-[10px] text-slate-200 px-1.5 py-0.5 rounded z-10">
                            {angle.label}
                          </span>
                          <img
                            src={angle.url}
                            alt={`${item.name} ${angle.label}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        </div>
                      ))}
                    </div>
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
                        className="py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                      >
                        <Download className="w-3.5 h-3.5" /> Download ZIP
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(item)}
                        disabled={togglingId === item.id}
                        className={`py-2 px-3 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition ${
                          isActive
                            ? "bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40"
                            : "bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                        }`}
                      >
                        {togglingId === item.id ? (
                          <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                        ) : isActive ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                        {isActive ? "Active in App" : "Inactive"}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center min-h-[180px] gap-2">
                    <ImageOff className="w-10 h-10 text-slate-500" />
                    <span className="text-xs font-semibold text-slate-300">
                      Trait-Only Entry (No Images)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Inactive in studio_models until images are attached
                    </span>
                  </div>
                )}
              </div>

              {/* Right: studio_models metadata & editor */}
              <div className="w-full lg:w-7/12 flex flex-col gap-3 min-w-0">
                <div className="flex justify-between items-start gap-3">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>{new Date(item.createdAt).toLocaleString()}</span>
                      {item.studioId && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                          {item.studioId}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 ${
                          isActive
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                            : "bg-slate-800 text-slate-400 border border-slate-700"
                        }`}
                      >
                        <Check className="w-3 h-3" />
                        {isActive ? "Active" : "Inactive"}
                      </span>
                      {item.seed && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                          Seed: {item.seed}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={edit?.name ?? item.name}
                        onChange={(e) =>
                          updateEditField(item.id, "name", e.target.value)
                        }
                        placeholder="Model Name"
                        className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400 whitespace-nowrap">
                          Sort:
                        </span>
                        <input
                          type="number"
                          value={edit?.sortOrder ?? item.sortOrder ?? 0}
                          onChange={(e) =>
                            updateEditField(
                              item.id,
                              "sortOrder",
                              Number(e.target.value) || 0
                            )
                          }
                          className="w-24 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>

                    {/* Editable studio_models fields */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <select
                        value={edit?.gender ?? item.studioGender ?? "Female"}
                        onChange={(e) =>
                          updateEditField(item.id, "gender", e.target.value)
                        }
                        className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 outline-none"
                      >
                        {STUDIO_GENDERS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>

                      <select
                        value={edit?.ethnicity ?? item.ethnicity ?? "Mixed"}
                        onChange={(e) =>
                          updateEditField(item.id, "ethnicity", e.target.value)
                        }
                        className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 outline-none"
                      >
                        {STUDIO_ETHNICITIES.map((eth) => (
                          <option key={eth} value={eth}>
                            {eth}
                          </option>
                        ))}
                      </select>

                      <select
                        value={edit?.age ?? item.studioAge ?? "Young Adult"}
                        onChange={(e) =>
                          updateEditField(item.id, "age", e.target.value)
                        }
                        className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 outline-none"
                      >
                        {STUDIO_AGES.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>

                      <select
                        value={edit?.skinTone ?? item.studioSkinTone ?? "Medium"}
                        onChange={(e) =>
                          updateEditField(item.id, "skinTone", e.target.value)
                        }
                        className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 outline-none"
                      >
                        {STUDIO_SKIN_TONES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    className="text-slate-500 hover:text-red-400 transition flex-shrink-0 p-1"
                    title="Delete from studio_models"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>

                {/* Studio Model JSON (default) or Prompts toggle */}
                <div className="flex-1 bg-slate-900 rounded-lg border border-slate-800 flex flex-col overflow-hidden min-h-[175px]">
                  <div className="flex justify-between items-center px-3 py-2 border-b border-slate-800 bg-slate-950/60 gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        {activeJsonView === "prompts"
                          ? "Approved Prompts (JSON)"
                          : "studio_models Document"}
                      </span>
                      {item.prompts && (
                        <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              setJsonViewMap((prev) => ({
                                ...prev,
                                [item.id]: "studio",
                              }))
                            }
                            className={`px-2 py-0.5 rounded transition ${
                              activeJsonView === "studio"
                                ? "bg-blue-600 text-white font-medium"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            Studio JSON
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setJsonViewMap((prev) => ({
                                ...prev,
                                [item.id]: "prompts",
                              }))
                            }
                            className={`px-2 py-0.5 rounded transition ${
                              activeJsonView === "prompts"
                                ? "bg-blue-600 text-white font-medium"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            Prompts
                          </button>
                        </div>
                      )}
                    </div>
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
                          const content =
                            activeJsonView === "prompts" && item.prompts
                              ? promptJsonEdits[item.id] ??
                                JSON.stringify(item.prompts, null, 2)
                              : JSON.stringify(studioJsonPreview, null, 2);
                          void navigator.clipboard.writeText(content);
                          toast({ title: "Copied JSON" });
                        }}
                        className="text-slate-400 hover:text-white flex items-center gap-1 text-xs px-2 py-1"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    </div>
                  </div>
                  {activeJsonView === "prompts" && item.prompts ? (
                    <textarea
                      value={
                        promptJsonEdits[item.id] ??
                        JSON.stringify(item.prompts, null, 2)
                      }
                      onChange={(e) =>
                        setPromptJsonEdits((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      className="w-full flex-1 min-h-[145px] bg-slate-950 p-3 border-0 text-xs text-emerald-400 font-mono resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  ) : (
                    <pre className="w-full flex-1 min-h-[145px] bg-slate-950 p-3 text-xs text-emerald-400 font-mono overflow-auto">
                      {JSON.stringify(studioJsonPreview, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <ModelTurnaroundModal
        open={Boolean(expandedItem)}
        onClose={() => setExpandedItem(null)}
        title={expandedItem?.name || "Studio Model"}
        subtitle={
          expandedItem
            ? `${expandedItem.studioGender ?? expandedItem.gender} · ${expandedItem.studioAge ?? expandedItem.ageGroup} · ${expandedItem.ethnicity ?? ""} · ${expandedItem.studioSkinTone ?? ""}`
            : undefined
        }
        seed={expandedItem?.seed || expandedItem?.studioId}
        imageResults={expandedItem?.imageResults}
        prompts={expandedItem?.prompts}
        isApproved
        onBulkDownload={
          expandedItem ? () => void handleDownloadZip(expandedItem) : undefined
        }
      />
    </div>
  );
}
