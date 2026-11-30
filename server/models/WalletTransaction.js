import mongoose from 'mongoose';

const walletTransactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: ['opening_credit', 'ticket_purchase'], required: true },
  amountPaise: { type: Number, required: true, min: 1 },
  balanceAfterPaise: { type: Number, required: true, min: 0 },
  ticketId: { type: String, default: null },
  idempotencyKey: { type: String, required: true }
}, { timestamps: true });

walletTransactionSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
walletTransactionSchema.index({ userId: 1, createdAt: -1 });

const WalletTransaction = mongoose.models.WalletTransaction
  || mongoose.model('WalletTransaction', walletTransactionSchema);

export default WalletTransaction;
