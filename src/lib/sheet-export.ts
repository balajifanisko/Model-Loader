import type { ApprovedModelItem } from "@/lib/types";

/** Column order matches the team's Google Sheet. */
export const SHEET_HEADERS = [
  "#",
  "Date",
  "Ethnicity",
  "Gender",
  "Skin Tone",
  "Age",
  "Model Name",
] as const;

/** The sheet uses "MENA"; the studio_models collection stores "Middle Eastern". */
const SHEET_ETHNICITY_LABELS: Record<string, string> = {
  "Middle Eastern": "MENA",
};

export type SheetRow = {
  number: number;
  date: string;
  ethnicity: string;
  gender: string;
  skinTone: string;
  age: string;
  name: string;
};

function cleanCell(value: string | undefined | null): string {
  return (value ?? "").replace(/[\t\r\n]+/g, " ").trim();
}

function createdTime(item: ApprovedModelItem): number {
  const t = new Date(item.createdAt).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Builds sheet rows oldest-first so numbering runs in creation order.
 * The date is shown only on the first row of each calendar day (blank after),
 * matching how the sheet groups models by batch date.
 */
export function buildSheetRows(
  items: ApprovedModelItem[],
  startNumber: number,
  sinceDate?: string
): SheetRow[] {
  let sinceMs = 0;
  if (sinceDate) {
    const parsed = new Date(`${sinceDate}T00:00:00`).getTime();
    if (!Number.isNaN(parsed)) sinceMs = parsed;
  }

  const sorted = items
    .filter((item) => createdTime(item) >= sinceMs)
    .sort((a, b) => createdTime(a) - createdTime(b));

  let lastDayKey = "";
  return sorted.map((item, index) => {
    const created = new Date(item.createdAt);
    const valid = !Number.isNaN(created.getTime());
    const dayKey = valid ? created.toDateString() : "";
    const date =
      valid && dayKey !== lastDayKey
        ? created.toLocaleDateString("en-US", { month: "short", day: "numeric" })
        : "";
    if (valid) lastDayKey = dayKey;

    const ethnicity = item.ethnicity || "";
    return {
      number: startNumber + index,
      date,
      ethnicity: SHEET_ETHNICITY_LABELS[ethnicity] ?? ethnicity,
      gender: item.studioGender || "",
      skinTone: item.studioSkinTone || "",
      age: item.studioAge || "",
      name: item.name || "",
    };
  });
}

/** Tab-separated text; pastes into Google Sheets as separate columns. */
export function sheetRowsToTsv(
  rows: SheetRow[],
  includeHeader: boolean
): string {
  const lines = rows.map((row) =>
    [
      String(row.number),
      row.date,
      row.ethnicity,
      row.gender,
      row.skinTone,
      row.age,
      row.name,
    ]
      .map(cleanCell)
      .join("\t")
  );
  if (includeHeader) lines.unshift(SHEET_HEADERS.join("\t"));
  return lines.join("\n");
}
