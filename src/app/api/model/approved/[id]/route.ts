import { NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { StudioModel } from '@/models/StudioModel';
import { ModelHistoryModel } from '@/models/ModelHistory';
import { deleteUnreferencedUrlsFromStudio } from '@/lib/model-persistence-utils';
import { serializeStudioModel } from '@/lib/studio-model-mapper';

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const {
      name,
      active,
      ethnicity,
      gender,
      age,
      skinTone,
      sortOrder,
      prompts,
    } = body;

    await connectToDatabase();
    const doc = await StudioModel.findById(id);
    if (!doc) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    if (typeof name === 'string' && name.trim()) {
      doc.name = name.trim();
    }
    if (typeof active === 'boolean') {
      doc.active = active;
    }
    if (typeof ethnicity === 'string' && ethnicity.trim()) {
      doc.ethnicity = ethnicity.trim();
    }
    if (typeof gender === 'string' && gender.trim()) {
      doc.gender = gender.trim();
    }
    if (typeof age === 'string' && age.trim()) {
      doc.age = age.trim();
    }
    if (typeof skinTone === 'string' && skinTone.trim()) {
      doc.skinTone = skinTone.trim();
    }
    if (typeof sortOrder === 'number' && Number.isFinite(sortOrder)) {
      doc.sortOrder = sortOrder;
    }

    await doc.save();

    let linkedHistory = await ModelHistoryModel.findOne({ approvedId: id });
    if (prompts && typeof prompts === 'object' && linkedHistory) {
      linkedHistory.prompts = {
        straightPrompt:
          prompts.straightPrompt ?? linkedHistory.prompts?.straightPrompt ?? '',
        leftPrompt:
          prompts.leftPrompt ?? linkedHistory.prompts?.leftPrompt ?? '',
        rightPrompt:
          prompts.rightPrompt ?? linkedHistory.prompts?.rightPrompt ?? '',
      };
      linkedHistory.markModified('prompts');
      await linkedHistory.save();
    }

    return NextResponse.json({
      success: true,
      item: serializeStudioModel(doc, linkedHistory),
    });
  } catch (error: any) {
    console.error('Failed to update studio model:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await connectToDatabase();

    const doc = await StudioModel.findById(id);
    if (doc) {
      await deleteUnreferencedUrlsFromStudio(doc.imageUrls, doc._id);
      await ModelHistoryModel.updateMany(
        { approvedId: id },
        { $unset: { approvedId: '' } }
      ).catch(() => {});
      await StudioModel.findByIdAndDelete(id);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete studio model:', error);
    return NextResponse.json(
      { error: 'Failed to delete studio model' },
      { status: 500 }
    );
  }
}
