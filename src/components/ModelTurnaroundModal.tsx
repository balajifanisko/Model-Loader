"use client";

import React from "react";
import { X, Download, Check, Upload, RefreshCcw, Loader2 } from "lucide-react";
import {
  ENGINE_LABELS,
  getActiveEngineKeys,
  type EngineKey,
  type ModelImageResults,
  type ModelPrompts,
} from "@/lib/types";
import { downloadDataUri } from "@/lib/download-utils";

type AngleKey = "straight" | "left" | "right";

type ModelTurnaroundModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  seed?: string;
  imageResults?: ModelImageResults;
  prompts?: ModelPrompts;
  isDraft?: boolean;
  isApproved?: boolean;
  approving?: boolean;
  pushing?: boolean;
  regeneratingAngleKey?: string | null;
  onRegenerateAngle?: (engine: EngineKey, angle: AngleKey) => void;
  onApprove?: () => void;
  onPushToGCP?: () => void;
  onBulkDownload?: () => void;
};

export function ModelTurnaroundModal({
  open,
  onClose,
  title,
  subtitle,
  seed,
  imageResults,
  isDraft,
  isApproved,
  approving,
  pushing,
  regeneratingAngleKey,
  onRegenerateAngle,
  onApprove,
  onPushToGCP,
  onBulkDownload,
}: ModelTurnaroundModalProps) {
  if (!open || !imageResults) return null;

  const engineKeys = getActiveEngineKeys(imageResults);
  if (engineKeys.length === 0) return null;

  const renderEngineSection = (engineKey: EngineKey) => {
    const set = imageResults[engineKey];
    if (!set) return null;

    const angles = [
      { label: "Straight (3/4 Body)", url: set.straight, key: "straight" as const },
      { label: "Left Profile (3/4 Body)", url: set.left, key: "left" as const },
      { label: "Right Profile (3/4 Body)", url: set.right, key: "right" as const },
    ];

    return (
      <div key={engineKey} className="space-y-3">
        {engineKeys.length > 1 && (
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Engine: {ENGINE_LABELS[engineKey]}
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {angles.map((angle) => {
            const isThisRegenerating =
              regeneratingAngleKey === `${engineKey}:${angle.key}`;

            return (
              <div
                key={angle.key}
                className="flex flex-col gap-2 bg-slate-900/90 border border-slate-800 rounded-xl p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-300">
                    {angle.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {onRegenerateAngle && !isApproved && (
                      <button
                        type="button"
                        disabled={Boolean(regeneratingAngleKey)}
                        onClick={() => onRegenerateAngle(engineKey, angle.key)}
                        className="text-xs text-amber-300 hover:text-amber-200 disabled:opacity-50 bg-amber-950/50 hover:bg-amber-900/50 border border-amber-700/40 px-2 py-1 rounded-md flex items-center gap-1 transition"
                        title={`Regenerate only ${angle.label}`}
                      >
                        {isThisRegenerating ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCcw className="w-3.5 h-3.5" />
                        )}
                        Regen
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void downloadDataUri(
                          angle.url,
                          `${angle.key}_${engineKey}_${seed || "model"}.png`
                        )
                      }
                      className="text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-md flex items-center gap-1 transition"
                    >
                      <Download className="w-3.5 h-3.5" /> PNG
                    </button>
                  </div>
                </div>
                <div className="relative w-full aspect-[3/4] bg-black rounded-lg overflow-hidden">
                  <img
                    src={angle.url}
                    alt={angle.label}
                    className="w-full h-full object-contain"
                  />
                  {isThisRegenerating && (
                    <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-2 z-10">
                      <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                      <span className="text-xs text-slate-200 font-medium">
                        Regenerating {angle.key}…
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 md:p-8 overflow-y-auto"
      onClick={onClose}
    >
      <button
        type="button"
        className="fixed top-5 right-5 z-50 text-slate-400 hover:text-white bg-slate-900/80 hover:bg-slate-800 p-2 rounded-full transition"
        onClick={onClose}
      >
        <X className="w-6 h-6" />
      </button>

      <div
        className="max-w-6xl w-full bg-slate-950 border border-slate-800 rounded-2xl p-6 space-y-6 my-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-xl font-bold text-slate-100">{title}</h3>
            {subtitle && (
              <p className="text-xs text-slate-400 mt-1">{subtitle}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onBulkDownload && (
              <button
                type="button"
                onClick={onBulkDownload}
                className="bg-slate-800 hover:bg-slate-700 text-slate-100 px-4 py-2 rounded-lg flex items-center gap-2 text-xs font-semibold transition"
              >
                <Download className="w-4 h-4" /> Download ZIP
              </button>
            )}
            {isDraft && onPushToGCP && (
              <button
                type="button"
                onClick={onPushToGCP}
                disabled={pushing}
                className="bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg flex items-center gap-2 text-xs font-semibold transition"
              >
                {pushing ? (
                  <RefreshCcw className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                {pushing ? "Pushing..." : "Push to GCP"}
              </button>
            )}
            {onApprove && !isApproved && (
              <button
                type="button"
                onClick={onApprove}
                disabled={approving}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg flex items-center gap-2 text-xs font-semibold transition"
              >
                {approving ? (
                  <RefreshCcw className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                {approving ? "Approving..." : "Approve Model"}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-6">{engineKeys.map(renderEngineSection)}</div>
      </div>
    </div>
  );
}
