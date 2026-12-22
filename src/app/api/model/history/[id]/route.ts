import { NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { ModelHistoryModel } from '@/models/ModelHistory';
import {
  deleteUnreferencedUrlsFromHistory,
  serializeDoc,
} from '@/lib/model-persistence-utils';

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const { name, prompts, formData } = body;

    if (name === undefined && !prompts && !formData) {
      return NextResponse.json(
        { error: 'Missing update fields (name, prompts, or formData)' },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const doc = await ModelHistoryModel.findById(id);
    if (!doc) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    if (typeof name === 'string') {
      doc.name = name.trim();
    }
    if (prompts && typeof prompts === 'object') {
      doc.prompts = {
        straightPrompt: prompts.straightPrompt ?? doc.prompts?.straightPrompt ?? '',
        leftPrompt: prompts.leftPrompt ?? doc.prompts?.leftPrompt ?? '',
        rightPrompt: prompts.rightPrompt ?? doc.prompts?.rightPrompt ?? '',
      };
    }
    if (formData && typeof formData === 'object') {
      doc.formData = formData;
      doc.markModified('formData');
    }

    await doc.save();
    return NextResponse.json({ success: true, item: serializeDoc(doc) });
  } catch (error: any) {
    console.error('Failed to update history item:', error);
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

    const doc = await ModelHistoryModel.findById(id);
    if (doc) {
      await deleteUnreferencedUrlsFromHistory(doc.imageResults);
      await ModelHistoryModel.findByIdAndDelete(id);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete history item:', error);
    return NextResponse.json(
      { error: 'Failed to delete history item' },
      { status: 500 }
    );
  }
}
