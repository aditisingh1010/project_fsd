import mongoose from 'mongoose';

const metroStatusSchema = new mongoose.Schema({
  line: { type: String, enum: ['Purple Line'], required: true, unique: true, default: 'Purple Line' },
  status: {
    type: String,
    enum: ['unknown', 'normal', 'minor_delay', 'major_disruption', 'suspended'],
    required: true,
    default: 'unknown'
  },
  details: { type: String, trim: true, maxlength: 500, default: '' },
  source: { type: String, enum: ['official', 'administrator'], required: true, default: 'administrator' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  firstTrainTime: { type: String, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/, default: null },
  lastTrainTime: { type: String, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/, default: null },
  timetableSource: { type: String, trim: true, maxlength: 200, default: '' },
  timetableVerifiedAt: { type: Date, default: null }
}, { timestamps: true });

const MetroStatus = mongoose.models.MetroStatus
  || mongoose.model('MetroStatus', metroStatusSchema);

export default MetroStatus;
