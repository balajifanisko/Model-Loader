import { NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { StudioModel } from '@/models/StudioModel';
import { ModelHistoryModel } from '@/models/ModelHistory';
import { normalizeConfigurationTraits } from '@/lib/config-schema';
import {
  buildTraitHash,
  generateUniqueStudioId,
  getNextSortOrder,
} from '@/lib/model-persistence-utils';
import {
  serializeStudioModel,
  toStudioFields,
} from '@/lib/studio-model-mapper';

export async function GET() {
  try {
    await connectToDatabase();
    const [models, linkedHistories] = await Promise.all([
      StudioModel.find({}).sort({ createdAt: -1 }).lean(),
      ModelHistoryModel.find({
        approvedId: { $exists: true, $ne: '' },
      }).lean(),
    ]);

    const historyByApprovedId = new Map<string, any>();
    for (const hist of linkedHistories as any[]) {
      if (hist.approvedId) {
        historyByApprovedId.set(String(hist.approvedId), hist);
      }
    }

    return NextResponse.json(
      models.map((m: any) =>
        serializeStudioModel(m, historyByApprovedId.get(m._id.toString()))
      )
    );
  } catch (error) {
    console.error('Failed to fetch studio_models:', error);
    return NextResponse.json(
      { error: 'Failed to fetch studio_models' },
      { status: 500 }
    );
  }
}

/**
 * Bulk / legacy trait-only import: writes clean 11-field doc to studio_models
 * and stores extended traits in model_histories (source: 'legacy').
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const entries: Array<{
      name?: string;
      traits: any;
    }> = Array.isArray(body?.entries) ? body.entries : [body];

    await connectToDatabase();
    const approvedHistories = await ModelHistoryModel.find(
      {
        approvedId: { $exists: true, $ne: '' },
        'formData.subGroup': { $exists: true, $ne: '' },
      },
      { formData: 1 }
    ).lean();
    const hashes = new Set(
      approvedHistories.map((h: any) => buildTraitHash(h.formData))
    );

    let nextOrder = await getNextSortOrder();
    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];
    const createdItems: any[] = [];

    for (const entry of entries) {
      const traits = entry?.traits ?? entry;
      const normalized = normalizeConfigurationTraits(traits);
      const entryName =
        (typeof entry?.name === 'string' && entry.name.trim()) ||
        `Model Profile - ${new Date().toLocaleDateString()}`;

      if (!normalized.subGroup?.trim()) {
        errors.push(`${entryName}: sub-group is required.`);
        continue;
      }

      const hash = buildTraitHash(normalized);
      if (hashes.has(hash)) {
        skipped += 1;
        continue;
      }

      const studioId = await generateUniqueStudioId(entryName);
      const studioFields = toStudioFields(normalized);
      const nowIso = new Date().toISOString();

      const createdStudio = await StudioModel.create({
        id: studioId,
        name: entryName,
        imageUrls: [],
        ethnicity: studioFields.ethnicity,
        gender: studioFields.gender,
        skinTone: studioFields.skinTone,
        age: studioFields.age,
        sortOrder: nextOrder,
        active: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const createdHistory = await ModelHistoryModel.create({
        name: entryName,
        source: 'legacy',
        formData: {
          ...normalized,
          engines: { imagen: true, openai: false },
        },
        studioId,
        approvedId: createdStudio._id.toString(),
      });

      nextOrder += 1;
      hashes.add(hash);
      imported += 1;
      createdItems.push(serializeStudioModel(createdStudio, createdHistory));
    }

    return NextResponse.json({
      success: true,
      imported,
      skipped,
      errors,
      items: createdItems,
    });
  } catch (error: any) {
    console.error('Failed to import studio_models:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to import models' },
      { status: 500 }
    );
  }
}
