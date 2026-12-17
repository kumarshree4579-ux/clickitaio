import { Schema, model, Document } from 'mongoose';

export interface ISearchEvent extends Document {
  eventId: string;
  query: string;
  normalizedQuery: string;
  resultCount: number;
  createdAt: Date;
}

const SearchEventSchema = new Schema<ISearchEvent>({
  eventId: { type: String, required: true, unique: true },
  query: { type: String, required: true, maxlength: 100 },
  normalizedQuery: { type: String, required: true },
  resultCount: { type: Number, required: true, min: 0 },
}, { timestamps: true });

SearchEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const SearchEvent = model<ISearchEvent>('SearchEvent', SearchEventSchema);
