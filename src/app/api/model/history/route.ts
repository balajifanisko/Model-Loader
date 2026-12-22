import { NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { ModelHistoryModel } from '@/models/ModelHistory';
import { persistImageResultsAsDraft } from '@/lib/storage';
import { serializeDoc } from '@/lib/model-persistence-utils';

export async function GET() {
  try {
    await connectToDatabase();
    const history = await ModelHistoryModel.find({
      source: { $ne: 'legacy' },
    })
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json(history.map(serializeDoc));
  } catch (error) {
    console.error('Error reading model history:', error);
    return NextResponse.json(
      { error: 'Failed to fetch model history' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await connectToDatabase();
    const body = await req.json();
    const { seed, name, source = 'single', formData, prompts, imageResults } = body;

    if (!seed || !formData || !prompts || !imageResults) {
      return NextResponse.json(
        { error: 'Missing required fields (seed, formData, prompts, imageResults)' },
        { status: 400 }
      );
    }

    const persistedImages = await persistImageResultsAsDraft(imageResults, seed);

    const doc = await ModelHistoryModel.create({
      seed,
      name: typeof name === 'string' ? name.trim() : '',
      source,
      formData,
      prompts,
      imageResults: persistedImages,
    });

    return NextResponse.json({
      success: true,
      item: serializeDoc(doc),
    });
  } catch (error: any) {
    console.error('Error creating model history item:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to save model history' },
      { status: 500 }
    );
  }
}
