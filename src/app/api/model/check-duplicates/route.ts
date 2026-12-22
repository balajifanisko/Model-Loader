import { NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { StudioModel } from '@/models/StudioModel';
import { ModelHistoryModel } from '@/models/ModelHistory';
import { buildTraitHash } from '@/lib/model-persistence-utils';
import type { ConfigurationTraits } from '@/hooks/useConfigurationTracker';

export type DuplicateCheckItemInput = {
  index: number;
  name?: string;
  traits?: ConfigurationTraits;
};

export type DuplicateMatchInfo = {
  index: number;
  name: string;
  reasons: Array<'name' | 'traits'>;
  matchedIn: Array<'approved' | 'history'>;
};

function normalizeName(name?: string): string {
  return (name || '').trim().toLowerCase();
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const items: DuplicateCheckItemInput[] = Array.isArray(body?.items)
      ? body.items
      : [];

    if (items.length === 0) {
      return NextResponse.json({ duplicates: [] });
    }

    await connectToDatabase();

    const [studioDocs, historyDocs] = await Promise.all([
      StudioModel.find({}, { name: 1 }).lean(),
      ModelHistoryModel.find(
        {},
        { name: 1, formData: 1, approvedId: 1, source: 1 }
      ).lean(),
    ]);

    const approvedNames = new Set<string>();
    for (const doc of studioDocs as any[]) {
      const normName = normalizeName(doc.name);
      if (normName) approvedNames.add(normName);
    }

    const approvedTraits = new Set<string>();
    const historyNames = new Set<string>();
    const historyTraits = new Set<string>();

    for (const doc of historyDocs as any[]) {
      const hasSubGroup = Boolean(
        doc.formData?.subGroup && String(doc.formData.subGroup).trim()
      );
      const hash = hasSubGroup ? buildTraitHash(doc.formData) : '';

      if (doc.approvedId) {
        if (hash) approvedTraits.add(hash);
      }
      if (doc.source !== 'legacy') {
        const normName = normalizeName(doc.name);
        if (normName) historyNames.add(normName);
        if (hash) historyTraits.add(hash);
      }
    }

    const duplicates: DuplicateMatchInfo[] = [];

    for (const item of items) {
      const normName = normalizeName(item.name);
      const hasSubGroup = Boolean(item.traits?.subGroup?.trim());
      const traitHash = hasSubGroup ? buildTraitHash(item.traits!) : '';

      const reasons = new Set<'name' | 'traits'>();
      const matchedIn = new Set<'approved' | 'history'>();

      if (normName) {
        if (approvedNames.has(normName)) {
          reasons.add('name');
          matchedIn.add('approved');
        }
        if (historyNames.has(normName)) {
          reasons.add('name');
          matchedIn.add('history');
        }
      }

      if (traitHash) {
        if (approvedTraits.has(traitHash)) {
          reasons.add('traits');
          matchedIn.add('approved');
        }
        if (historyTraits.has(traitHash)) {
          reasons.add('traits');
          matchedIn.add('history');
        }
      }

      if (reasons.size > 0) {
        duplicates.push({
          index: item.index,
          name: item.name || `Model #${item.index + 1}`,
          reasons: Array.from(reasons),
          matchedIn: Array.from(matchedIn),
        });
      }
    }

    return NextResponse.json({ duplicates });
  } catch (error: any) {
    console.error('Duplicate check failed:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to check duplicates' },
      { status: 500 }
    );
  }
}
