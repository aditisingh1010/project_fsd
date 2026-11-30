import mongoose from 'mongoose';

const metroDisruptionReportSchema = new mongoose.Schema({
  category: {
    type: String,
    enum: ['unexpected_delay', 'crowding', 'service_interruption', 'station_access', 'other'],
    required: true
  },
  station: { type: String, required: true, trim: true, maxlength: 100 },
  details: { type: String, required: true, trim: true, maxlength: 800 },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'removed'],
    default: 'pending',
    index: true
  },
  moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  moderatedAt: { type: Date, default: null },
  moderationNote: { type: String, trim: true, maxlength: 300, default: '' },
  isVerified: { type: Boolean, default: false },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verifiedAt: { type: Date, default: null }
}, { timestamps: true });

metroDisruptionReportSchema.index({ status: 1, createdAt: -1 });
metroDisruptionReportSchema.index({ station: 1, category: 1, status: 1 });
metroDisruptionReportSchema.index({ submittedBy: 1, createdAt: -1 });

const MetroDisruptionReport = mongoose.models.MetroDisruptionReport
  || mongoose.model('MetroDisruptionReport', metroDisruptionReportSchema);

export default MetroDisruptionReport;
