import mongoose from 'mongoose';

const metroTicketSchema = new mongoose.Schema({
  ticketId: { type: String, required: true, unique: true, immutable: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  origin: { type: String, required: true, trim: true, maxlength: 100 },
  destination: { type: String, required: true, trim: true, maxlength: 100 },
  fareType: { type: String, enum: ['token', 'smartcard'], required: true },
  passengerCount: { type: Number, required: true, min: 1, max: 6 },
  unitFarePaise: { type: Number, required: true, min: 1 },
  totalFarePaise: { type: Number, required: true, min: 1 },
  purchaseRequestHash: { type: String, required: true, select: false },
  idempotencyKey: { type: String, required: true, select: false },
  qrNonce: { type: String, required: true, select: false },
  status: { type: String, enum: ['active', 'redeemed', 'expired'], default: 'active', index: true },
  purchasedAt: { type: Date, required: true, default: Date.now },
  expiresAt: { type: Date, required: true, index: true },
  redeemedAt: { type: Date, default: null },
  redeemedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

metroTicketSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
metroTicketSchema.index({ userId: 1, purchasedAt: -1 });
metroTicketSchema.index({ status: 1, expiresAt: 1 });

const MetroTicket = mongoose.models.MetroTicket
  || mongoose.model('MetroTicket', metroTicketSchema);

export default MetroTicket;
