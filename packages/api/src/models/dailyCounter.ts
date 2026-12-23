import { Schema, model } from 'mongoose';

// One document per day (key = 'order-DDMMYY'), holds the last used sequence number.
const DailyCounterSchema = new Schema({
  _id: { type: String, required: true }, // e.g. 'order-010125'
  seq: { type: Number, default: 0 },
}, { versionKey: false });

export const DailyCounter = model('DailyCounter', DailyCounterSchema);
