import mongoose from 'mongoose';

const savedMetroRouteSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  fromStation: { type: String, required: true, trim: true, maxlength: 100 },
  toStation: { type: String, required: true, trim: true, maxlength: 100 },
  label: { type: String, trim: true, maxlength: 60, default: '' }
}, { timestamps: true });

savedMetroRouteSchema.index(
  { userId: 1, fromStation: 1, toStation: 1 },
  { unique: true }
);

const SavedMetroRoute = mongoose.models.SavedMetroRoute
  || mongoose.model('SavedMetroRoute', savedMetroRouteSchema);

export default SavedMetroRoute;
