import mongoose from 'mongoose';

const StudioModelSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    imageUrls: { type: [String], default: [] },
    ethnicity: { type: String, required: true },
    gender: { type: String, required: true },
    skinTone: { type: String, required: true },
    age: { type: String, required: true },
    sortOrder: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    createdAt: { type: String, default: () => new Date().toISOString() },
    updatedAt: { type: String, default: () => new Date().toISOString() },
  },
  { versionKey: false, strict: true }
);

StudioModelSchema.pre('save', function () {
  const now = new Date().toISOString();
  if (!this.createdAt) this.createdAt = now;
  this.updatedAt = now;
});

export const StudioModel =
  mongoose.models.StudioModel ||
  mongoose.model('StudioModel', StudioModelSchema, 'studio_models');
