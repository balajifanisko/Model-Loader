import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { ModelHistoryModel } from '@/models/ModelHistory';
import { StudioModel } from '@/models/StudioModel';
import { promoteImageResultsToGCS } from '@/lib/storage';
import {
  generateUniqueStudioId,
  serializeDoc,
} from '@/lib/model-persistence-utils';
import { imageResultsToStudioUrls } from '@/lib/studio-model-mapper';

export async function POST(req: NextRequest) {
  try {
    const { id, name } = await req.json();
    if (!id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    }

    await connectToDatabase();
    const doc = await ModelHistoryModel.findById(id);
    if (!doc) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    let studioId: string | undefined = doc.studioId;
    if (!studioId && doc.approvedId) {
      const existingApproved = await StudioModel.findById(doc.approvedId, {
        id: 1,
      }).lean();
      if ((existingApproved as any)?.id) {
        studioId = (existingApproved as any).id;
      }
    }

    if (!studioId) {
      const baseName =
        (typeof name === 'string' && name.trim()) ||
        doc.name?.trim() ||
        doc.formData?.subGroup ||
        doc.seed ||
        doc._id.toString();
      studioId = await generateUniqueStudioId(baseName);
    }

    const prefix = `studio-models/catalog/${studioId}`;
    const promoted = await promoteImageResultsToGCS(doc.imageResults, prefix);

    if (promoted) {
      doc.imageResults = promoted;
      doc.studioId = studioId;
      doc.markModified('imageResults');
      await doc.save();

      if (doc.approvedId) {
        const imageUrls = imageResultsToStudioUrls(promoted);
        if (imageUrls.length > 0) {
          await StudioModel.updateOne(
            { _id: doc.approvedId },
            { $set: { imageUrls } }
          ).catch(() => {});
        }
      }
    }

    return NextResponse.json({
      success: true,
      studioId,
      item: serializeDoc(doc),
      imageResults: doc.imageResults,
    });
  } catch (error: any) {
    console.error('Error in /api/model/push-gcp:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to push to GCP' },
      { status: 500 }
    );
  }
}
