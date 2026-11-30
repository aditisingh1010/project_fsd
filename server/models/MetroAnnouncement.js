import mongoose from 'mongoose';

const metroAnnouncementSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 1200 },
  category: {
    type: String,
    enum: ['service', 'maintenance', 'station_closure', 'commuter_advisory'],
    required: true
  },
  affectedStations: [{ type: String, trim: true, maxlength: 100 }],
  source: { type: String, enum: ['official', 'administrator'], required: true },
  sourceUrl: { type: String, trim: true, maxlength: 500, default: '' },
  status: { type: String, enum: ['active', 'cancelled'], default: 'active', index: true },
  startsAt: { type: Date, required: true, default: Date.now },
  endsAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

metroAnnouncementSchema.index({ status: 1, category: 1, startsAt: -1 });
metroAnnouncementSchema.index({ affectedStations: 1 });

const MetroAnnouncement = mongoose.models.MetroAnnouncement
  || mongoose.model('MetroAnnouncement', metroAnnouncementSchema);

export default MetroAnnouncement;
