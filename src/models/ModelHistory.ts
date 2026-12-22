import mongoose from 'mongoose';

const ThreeAngleSchema = new mongoose.Schema(
  {
    straight: { type: String, required: true },
    left: { type: String, required: true },
    right: { type: String, required: true },
  },
  { _id: false }
);

const ModelHistorySchema = new mongoose.Schema(
  {
    seed: { type: String, required: false },
    name: { type: String, required: false, default: '' },
    source: {
      type: String,
      enum: ['single', 'batch', 'legacy'],
      default: 'single',
    },
    formData: { type: mongoose.Schema.Types.Mixed, required: true },
    prompts: {
      straightPrompt: { type: String, required: false },
      leftPrompt: { type: String, required: false },
      rightPrompt: { type: String, required: false },
    },
    imageResults: {
      imagen: { type: ThreeAngleSchema, required: false },
      openai: { type: ThreeAngleSchema, required: false },
    },
    studioId: { type: String, required: false },
    approvedId: { type: String, required: false },
  },
  { timestamps: true }
);

export const ModelHistoryModel =
  mongoose.models.ModelHistory ||
  mongoose.model('ModelHistory', ModelHistorySchema, 'model_histories');
