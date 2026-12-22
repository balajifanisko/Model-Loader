"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Copy, Table2 } from "lucide-react";
import type { ApprovedModelItem } from "@/lib/types";
import {
  SHEET_HEADERS,
  buildSheetRows,
  sheetRowsToTsv,
} from "@/lib/sheet-export";
import { useToast } from "@/hooks/use-toast";

const DEFAULT_START_NUMBER = 172;

/**
 * Copies the approved list as tab-separated rows
 * (# / Date / Ethnicity / Gender / Skin Tone / Age / Model Name)
 * so it can be pasted straight into Google Sheets.
 */
export function ApprovedSheetExport({
  items,
}: {
  items: ApprovedModelItem[];
}) {
  const { toast } = useToast();
  const [startNumber, setStartNumber] = useState<number>(DEFAULT_START_NUMBER);
  const [sinceDate, setSinceDate] = useState<string>("");
  const [includeHeader, setIncludeHeader] = useState<boolean>(false);
  const [showPreview, setShowPreview] = useState<boolean>(true);

  const rows = useMemo(
    () => buildSheetRows(items, startNumber, sinceDate || undefined),
    [items, startNumber, sinceDate]
  );

  const handleCopy = async () => {
    if (rows.length === 0) {
      toast({
        variant: "destructive",
        title: "Nothing to copy",
        description: "No approved models match the current filters.",
      });
      return;
    }
    try {
      await navigator.clipboard.writeText(sheetRowsToTsv(rows, includeHeader));
      toast({
        title: "Copied for Google Sheets",
        description: `${rows.length} row${rows.length === 1 ? "" : "s"} copied. Click a cell in your sheet and paste.`,
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Copy failed",
        description: "Could not access the clipboard. Check browser permissions.",
      });
    }
  };

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Table2 className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-slate-100">
            Copy list for Google Sheets
          </h3>
          <span className="text-[11px] text-slate-500">
            {rows.length} row{rows.length === 1 ? "" : "s"} · oldest first ·
            follows the filters above
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
          <label className="flex items-center gap-1.5">
            Start #
            <input
              type="number"
              value={startNumber}
              onChange={(e) => setStartNumber(Number(e.target.value) || 1)}
              className="w-20 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
          <label className="flex items-center gap-1.5">
            Created since
            <input
              type="date"
              value={sinceDate}
              onChange={(e) => setSinceDate(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeHeader}
              onChange={(e) => setIncludeHeader(e.target.checked)}
            />
            Header row
          </label>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
          >
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="text-slate-400 hover:text-slate-200 flex items-center gap-1"
          >
            {showPreview ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            Preview
          </button>
        </div>
      </div>

      {showPreview && (
        <div className="max-h-64 overflow-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-900 text-slate-400">
              <tr>
                {SHEET_HEADERS.map((h) => (
                  <th key={h} className="px-3 py-1.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-slate-200">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={SHEET_HEADERS.length}
                    className="px-3 py-4 text-center text-slate-500"
                  >
                    No rows match the current filters.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.number}
                    className="border-t border-slate-800/60 hover:bg-slate-900/60"
                  >
                    <td className="px-3 py-1.5 text-slate-400">{row.number}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{row.date}</td>
                    <td className="px-3 py-1.5">{row.ethnicity}</td>
                    <td className="px-3 py-1.5">{row.gender}</td>
                    <td className="px-3 py-1.5">{row.skinTone}</td>
                    <td className="px-3 py-1.5">{row.age}</td>
                    <td className="px-3 py-1.5 font-medium">{row.name}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
