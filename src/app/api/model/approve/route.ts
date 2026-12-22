import { NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { StudioModel } from '@/models/StudioModel';
import { ModelHistoryModel } from '@/models/ModelHistory';
import { normalizeConfigurationTraits } from '@/lib/config-schema';
import { promoteImageResultsToGCS } from '@/lib/storage';
import {
  buildTraitHash,
  generateUniqueStudioId,
  getNextSortOrder,
} from '@/lib/model-persistence-utils';
import {
  imageResultsToStudioUrls,
  serializeStudioModel,
  toKebabSlug,
  toStudioFields,
} from '@/lib/studio-model-mapper';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      historyId,
      name,
      seed,
      traits,
      marketingArchetype,
      prompts,
      imageResults,
      allowDuplicateTraits = false,
      active,
    } = body;

    if (!traits || !traits.subGroup?.trim()) {
      return NextResponse.json(
        {
          error:
            'Sub-group required: select a specific demographic profile before approval.',
        },
        { status: 400 }
      );
    }

    await connectToDatabase();

    const normalized = normalizeConfigurationTraits(traits);
    const newHash = buildTraitHash(normalized);

    if (!allowDuplicateTraits) {
      const approvedHistories = await ModelHistoryModel.find(
        {
          approvedId: { $exists: true, $ne: '' },
          'formData.subGroup': { $exists: true, $ne: '' },
        },
        { formData: 1 }
      ).lean();

      const duplicate = approvedHistories.find(
        (h: any) => buildTraitHash(h.formData) === newHash
      );
      if (duplicate) {
        return NextResponse.json(
          {
            error:
              'Duplicate Configuration Detected: A model profile with these exact traits already exists in studio_models.',
            code: 'DUPLICATE_TRAITS',
          },
          { status: 409 }
        );
      }
    }

    const finalName =
      (typeof name === 'string' && name.trim()) ||
      `Model Profile - ${new Date().toLocaleDateString()}`;

    let historyDoc: any = null;
    if (historyId) {
      historyDoc = await ModelHistoryModel.findById(historyId).catch(() => null);
    }

    const desiredSlug = `builtin-${toKebabSlug(finalName)}`;
    let studioId: string;
    if (
      historyDoc?.studioId &&
      historyDoc.studioId.startsWith(desiredSlug) &&
      !(await StudioModel.exists({ id: historyDoc.studioId }))
    ) {
      studioId = historyDoc.studioId;
    } else {
      studioId = await generateUniqueStudioId(finalName);
    }

    const sortOrder = await getNextSortOrder();
    const prefix = `studio-models/catalog/${studioId}`;
    const promotedImages = await promoteImageResultsToGCS(imageResults, prefix);
    const imageUrls = imageResultsToStudioUrls(promotedImages);
    const studioFields = toStudioFields(normalized);
    const nowIso = new Date().toISOString();

    // Write ONLY the exact 11 standard studio_models fields
    const studioDoc = await StudioModel.create({
      id: studioId,
      name: finalName,
      imageUrls,
      ethnicity: studioFields.ethnicity,
      gender: studioFields.gender,
      skinTone: studioFields.skinTone,
      age: studioFields.age,
      sortOrder,
      active: typeof active === 'boolean' ? active : imageUrls.length > 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    if (historyDoc) {
      try {
        if (promotedImages) {
          historyDoc.imageResults = promotedImages;
        }
        if (!historyDoc.name?.trim()) {
          historyDoc.name = finalName;
        }
        historyDoc.studioId = studioId;
        historyDoc.approvedId = studioDoc._id.toString();
        historyDoc.markModified('imageResults');
        await historyDoc.save();
      } catch (histErr) {
        console.warn('Could not sync history doc on approval:', histErr);
      }
    } else {
      // Trait-only approval from ModelLibraryManager / LegacyModelImporter: store extended traits in model_histories
      try {
        historyDoc = await ModelHistoryModel.create({
          seed: seed || undefined,
          name: finalName,
          source: 'legacy',
          formData: {
            ...normalized,
            ...(marketingArchetype ? { marketingArchetype } : {}),
            engines: { imagen: true, openai: false },
          },
          prompts: prompts || undefined,
          imageResults: promotedImages || undefined,
          studioId,
          approvedId: studioDoc._id.toString(),
        });
      } catch (histCreateErr) {
        console.warn('Could not create linked history doc on approval:', histCreateErr);
      }
    }

    return NextResponse.json({
      success: true,
      item: serializeStudioModel(studioDoc, historyDoc),
      imageResults: promotedImages,
    });
  } catch (error: any) {
    console.error('Approve Studio Model Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to approve model' },
      { status: 500 }
    );
  }
}
