"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useConfigurationTracker,
  type ConfigurationTraits,
} from "@/hooks/useConfigurationTracker";
import {
  AGE_GROUPS,
  GENDERS,
  regionEthnicityOptions,
  toConfigurationTraits,
} from "@/lib/constants";
import {
  ALL_REGIONS_COVERAGE_KEY,
  countIntersectionMatches,
  countLibraryProfilesForView,
  getCoverageSubGroupRows,
} from "@/lib/config-schema";
import {
  STUDIO_AGES,
  STUDIO_ETHNICITIES,
  STUDIO_GENDERS,
} from "@/lib/studio-model-mapper";
import { HISTORY_UPDATED_EVENT, type ModelHistoryItem } from "@/lib/types";
import { Check, Clock, X } from "lucide-react";

type MatrixViewMode = "catalog" | "subgroups";

export function CoverageMatrix({
  defaultView = "catalog",
}: {
  defaultView?: MatrixViewMode;
}) {
  const { savedConfigs, approvedModels, isHydrated } =
    useConfigurationTracker();

  const [viewMode, setViewMode] = useState<MatrixViewMode>(defaultView);

  // Sub-groups view state
  const [selectedRegion, setSelectedRegion] = useState(
    ALL_REGIONS_COVERAGE_KEY
  );
  const [selectedGender, setSelectedGender] = useState(GENDERS[0]);
  const [historyItems, setHistoryItems] = useState<ModelHistoryItem[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  // Studio Catalog view state
  const [studioGender, setStudioGender] = useState<string>("All");
  const [studioStatusFilter, setStudioStatusFilter] = useState<
    "active" | "all"
  >("active");

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/model/history", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as ModelHistoryItem[];
        setHistoryItems(data);
      }
    } catch (err) {
      console.error("CoverageMatrix failed to fetch history:", err);
    } finally {
      setHistoryLoaded(true);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
    const handleRefresh = () => {
      void fetchHistory();
    };
    window.addEventListener(HISTORY_UPDATED_EVENT, handleRefresh);
    return () =>
      window.removeEventListener(HISTORY_UPDATED_EVENT, handleRefresh);
  }, [fetchHistory]);

  const historyTraits = useMemo<ConfigurationTraits[]>(
    () =>
      historyItems
        .filter((item) => !item.approvedId && item.formData)
        .map((item) => toConfigurationTraits(item.formData)),
    [historyItems]
  );

  // Sub-groups matrix (Approved studio_models + pending model_histories)
  const subGroupMatrixData = useMemo(() => {
    const rows = getCoverageSubGroupRows(selectedRegion);
    let approvedCovered = 0;
    let historyOnlyCovered = 0;
    const total = rows.length * AGE_GROUPS.length;

    const matrix: Record<
      string,
      Record<string, { approvedCount: number; historyCount: number }>
    > = {};

    rows.forEach((row) => {
      matrix[row.id] = {};
      AGE_GROUPS.forEach((age) => {
        const target = {
          gender: selectedGender,
          regionKey: row.regionKey,
          subGroupValue: row.subGroupValue,
          ageGroup: age,
        };
        const approvedCount = countIntersectionMatches(savedConfigs, target);
        const historyCount = countIntersectionMatches(historyTraits, target);

        matrix[row.id][age] = { approvedCount, historyCount };
        if (approvedCount > 0) {
          approvedCovered += 1;
        } else if (historyCount > 0) {
          historyOnlyCovered += 1;
        }
      });
    });

    const approvedInView = countLibraryProfilesForView(savedConfigs, {
      regionFilter: selectedRegion,
      gender: selectedGender,
    });
    const historyInView = countLibraryProfilesForView(historyTraits, {
      regionFilter: selectedRegion,
      gender: selectedGender,
    });

    return {
      rows,
      matrix,
      approvedCovered,
      historyOnlyCovered,
      total,
      approvedInView,
      historyInView,
    };
  }, [savedConfigs, historyTraits, selectedRegion, selectedGender]);

  // Studio Catalog matrix (studio_models ethnicity × age)
  const catalogMatrixData = useMemo(() => {
    const filteredModels = approvedModels.filter((m) => {
      if (studioStatusFilter === "active" && m.active === false) return false;
      if (studioGender !== "All" && m.studioGender !== studioGender) {
        return false;
      }
      return true;
    });

    const counts: Record<string, Record<string, number>> = {};
    let covered = 0;
    const total = STUDIO_ETHNICITIES.length * STUDIO_AGES.length;

    STUDIO_ETHNICITIES.forEach((eth) => {
      counts[eth] = {};
      STUDIO_AGES.forEach((age) => {
        const count = filteredModels.filter(
          (m) => m.ethnicity === eth && m.studioAge === age
        ).length;
        counts[eth][age] = count;
        if (count > 0) covered += 1;
      });
    });

    return {
      counts,
      covered,
      total,
      matchingCount: filteredModels.length,
    };
  }, [approvedModels, studioGender, studioStatusFilter]);

  const subGroupCombined =
    subGroupMatrixData.approvedCovered + subGroupMatrixData.historyOnlyCovered;
  const subGroupPct =
    subGroupMatrixData.total > 0
      ? Math.round((subGroupCombined / subGroupMatrixData.total) * 100)
      : 0;
  const catalogPct =
    catalogMatrixData.total > 0
      ? Math.round((catalogMatrixData.covered / catalogMatrixData.total) * 100)
      : 0;

  return (
    <div className="mt-6 space-y-6 rounded-xl border bg-card p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h3 className="text-lg font-bold">Demographic Coverage Matrix</h3>
          {viewMode === "catalog" ? (
            <>
              <p className="text-xs text-muted-foreground">
                Live coverage of <code className="text-emerald-400">studio_models</code>{" "}
                by ethnicity and age bracket.
              </p>
              {isHydrated && (
                <p className="mt-1 text-xs font-medium text-muted-foreground">
                  {catalogMatrixData.covered}/{catalogMatrixData.total}{" "}
                  intersections covered ({catalogPct}%) ·{" "}
                  {catalogMatrixData.matchingCount} of {approvedModels.length}{" "}
                  studio models match this view
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Detailed sub-group heatmap combining{" "}
                <code className="text-emerald-400">studio_models</code>{" "}
                (Approved) and{" "}
                <code className="text-amber-400">model_histories</code>{" "}
                (Pending Approval).
              </p>
              {isHydrated && historyLoaded && (
                <p className="mt-1 text-xs font-medium text-muted-foreground">
                  Approved: {subGroupMatrixData.approvedCovered}/
                  {subGroupMatrixData.total} · In History:{" "}
                  {subGroupMatrixData.historyOnlyCovered} · Total Covered:{" "}
                  {subGroupCombined}/{subGroupMatrixData.total} ({subGroupPct}%)
                </p>
              )}
            </>
          )}
        </div>

        {/* Mode Toggle */}
        <div className="inline-flex rounded-lg border bg-background p-1 self-start">
          <button
            type="button"
            onClick={() => setViewMode("catalog")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              viewMode === "catalog"
                ? "bg-blue-600 text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Studio Catalog (Ethnicity × Age)
          </button>
          <button
            type="button"
            onClick={() => setViewMode("subgroups")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              viewMode === "subgroups"
                ? "bg-blue-600 text-white"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Sub-Groups (History + Approved)
          </button>
        </div>
      </div>

      {viewMode === "catalog" ? (
        <>
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="space-y-2 sm:flex-1">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Studio Gender
              </Label>
              <Select value={studioGender} onValueChange={setStudioGender}>
                <SelectTrigger>
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Genders</SelectItem>
                  {STUDIO_GENDERS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 sm:flex-1">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Catalog Status
              </Label>
              <Select
                value={studioStatusFilter}
                onValueChange={(v) =>
                  setStudioStatusFilter(v as "active" | "all")
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active in App Only</SelectItem>
                  <SelectItem value="all">All Studio Models</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {!isHydrated ? (
            <p className="text-sm text-muted-foreground">
              Loading studio_models…
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="min-w-[180px] p-2 font-semibold">
                      Ethnicity
                    </th>
                    {STUDIO_AGES.map((age) => (
                      <th
                        key={age}
                        className="p-2 text-center text-xs font-semibold"
                      >
                        {age}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {STUDIO_ETHNICITIES.map((eth) => (
                    <tr
                      key={eth}
                      className="border-b last:border-0 hover:bg-muted/50"
                    >
                      <td className="p-2 text-xs font-medium">{eth}</td>
                      {STUDIO_AGES.map((age) => {
                        const count = catalogMatrixData.counts[eth]?.[age] ?? 0;
                        return (
                          <td key={age} className="p-2 text-center align-middle">
                            {count > 0 ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                                title={`${count} approved model(s)`}
                              >
                                <Check className="h-3 w-3" />
                                {count}
                              </span>
                            ) : (
                              <span
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-destructive/10 text-destructive"
                                title="Missing"
                              >
                                <X className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="space-y-2 sm:flex-1">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Region
              </Label>
              <Select value={selectedRegion} onValueChange={setSelectedRegion}>
                <SelectTrigger>
                  <SelectValue placeholder="Select region" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_REGIONS_COVERAGE_KEY}>
                    All Subcategories
                  </SelectItem>
                  {regionEthnicityOptions.map((region) => (
                    <SelectItem key={region.value} value={region.value}>
                      {region.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 sm:flex-1">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                Gender
              </Label>
              <Select value={selectedGender} onValueChange={setSelectedGender}>
                <SelectTrigger>
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  {GENDERS.map((gender) => (
                    <SelectItem key={gender} value={gender}>
                      {gender}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                <Check className="h-3 w-3" />
              </span>
              Approved in studio_models ({subGroupMatrixData.approvedInView} in view)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
                <Clock className="h-3 w-3" />
              </span>
              In History / Pending Approval ({subGroupMatrixData.historyInView} in view)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <X className="h-3 w-3" />
              </span>
              Missing
            </span>
          </div>

          {!isHydrated || !historyLoaded ? (
            <p className="text-sm text-muted-foreground">
              Loading history &amp; approved library…
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="min-w-[180px] p-2 font-semibold">
                      Sub-Group
                    </th>
                    {AGE_GROUPS.map((age) => (
                      <th
                        key={age}
                        className="max-w-[100px] truncate p-2 text-center text-xs font-semibold"
                        title={age}
                      >
                        {age.split(" ")[0]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {subGroupMatrixData.rows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b last:border-0 hover:bg-muted/50"
                    >
                      <td className="p-2 text-xs font-medium">{row.label}</td>
                      {AGE_GROUPS.map((age) => {
                        const cell = subGroupMatrixData.matrix[row.id]?.[age];
                        const approvedCount = cell?.approvedCount ?? 0;
                        const historyCount = cell?.historyCount ?? 0;

                        if (approvedCount > 0) {
                          return (
                            <td
                              key={age}
                              className="p-2 text-center align-middle"
                            >
                              <span
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400"
                                title={`Approved (${approvedCount})${
                                  historyCount > 0
                                    ? ` · ${historyCount} pending in History`
                                    : ""
                                }`}
                              >
                                <Check className="h-3 w-3" />
                                {approvedCount > 1 ? approvedCount : null}
                              </span>
                            </td>
                          );
                        }

                        if (historyCount > 0) {
                          return (
                            <td
                              key={age}
                              className="p-2 text-center align-middle"
                            >
                              <span
                                className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-400"
                                title={`${historyCount} model(s) in History pending approval`}
                              >
                                <Clock className="h-3 w-3" />
                                {historyCount > 1 ? historyCount : null}
                              </span>
                            </td>
                          );
                        }

                        return (
                          <td
                            key={age}
                            className="p-2 text-center align-middle"
                          >
                            <span
                              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-destructive/10 text-destructive"
                              title="Missing"
                            >
                              <X className="h-3.5 w-3.5" />
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
