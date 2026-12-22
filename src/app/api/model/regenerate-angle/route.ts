import { NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { ModelHistoryModel } from '@/models/ModelHistory';
import { StudioModel } from '@/models/StudioModel';
import {
  generateProfileImage,
  generateStraightImage,
} from '@/ai/flows/generate-model-images';
import { deleteFromGCS, saveDataUriAsDraft } from '@/lib/storage';
import { serializeDoc } from '@/lib/model-persistence-utils';
import type { EngineKey, ThreeAngleImages } from '@/lib/types';

type AngleKey = keyof ThreeAngleImages;

const VALID_ANGLES: AngleKey[] = ['straight', 'left', 'right'];

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      historyId,
      angle,
      engine = 'imagen',
      prompt,
      straightReferenceUrl,
      seed: passedSeed,
    } = body as {
      historyId?: string;
      angle: AngleKey;
      engine?: EngineKey;
      prompt?: string;
      straightReferenceUrl?: string;
      seed?: string;
    };

    if (!VALID_ANGLES.includes(angle)) {
      return NextResponse.json(
        { error: 'Invalid angle. Must be straight, left, or right.' },
        { status: 400 }
      );
    }

    await connectToDatabase();

    let historyDoc: any = null;
    if (historyId) {
      historyDoc = await ModelHistoryModel.findById(historyId);
    }

    const seed = historyDoc?.seed || passedSeed || `${Date.now()}`;
    const promptKey = `${angle}Prompt` as
      | 'straightPrompt'
      | 'leftPrompt'
      | 'rightPrompt';
    const effectivePrompt =
      (typeof prompt === 'string' && prompt.trim()) ||
      historyDoc?.prompts?.[promptKey] ||
      '';

    if (!effectivePrompt) {
      return NextResponse.json(
        { error: `Missing prompt for ${angle} angle.` },
        { status: 400 }
      );
    }

    let generatedDataUri: string;
    if (angle === 'straight') {
      generatedDataUri = await generateStraightImage(effectivePrompt);
    } else {
      const refUrl =
        straightReferenceUrl ||
        historyDoc?.imageResults?.[engine]?.straight ||
        historyDoc?.imageResults?.imagen?.straight;

      if (!refUrl) {
        return NextResponse.json(
          {
            error:
              'Missing straight reference image required to regenerate profile angle.',
          },
          { status: 400 }
        );
      }

      generatedDataUri = await generateProfileImage(effectivePrompt, refUrl);
    }

    const persistedUrl = await saveDataUriAsDraft(
      generatedDataUri,
      `${angle}_${engine}_${seed}`,
      'model-turnarounds'
    );

    if (historyDoc) {
      const oldUrl = historyDoc.imageResults?.[engine]?.[angle];

      if (!historyDoc.imageResults) historyDoc.imageResults = {};
      if (!historyDoc.imageResults[engine]) {
        historyDoc.imageResults[engine] = {
          straight: '',
          left: '',
          right: '',
        };
      }
      historyDoc.imageResults[engine][angle] = persistedUrl;
      historyDoc.markModified('imageResults');

      if (!historyDoc.prompts) historyDoc.prompts = {};
      historyDoc.prompts[promptKey] = effectivePrompt;
      historyDoc.markModified('prompts');

      await historyDoc.save();

      if (oldUrl && oldUrl !== persistedUrl) {
        const usedInStudio = await StudioModel.exists({ imageUrls: oldUrl });
        if (!usedInStudio) {
          await deleteFromGCS(oldUrl).catch(() => {});
        }
      }
    }

    return NextResponse.json({
      success: true,
      angle,
      engine,
      imageUrl: persistedUrl,
      prompt: effectivePrompt,
      item: historyDoc ? serializeDoc(historyDoc) : undefined,
    });
  } catch (error: any) {
    console.error('Regenerate angle error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to regenerate angle' },
      { status: 500 }
    );
  }
}
