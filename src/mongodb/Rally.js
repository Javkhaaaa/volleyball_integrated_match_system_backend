import mongoose from 'mongoose';

// Each event in a rally is an embedded subdocument. The chain of events
// captures every touch from serve through the terminal action that ends
// the rally and awards a point.
const RallyEventSchema = new mongoose.Schema({
  sequence: { type: Number, required: true },
  type: { type: String, required: true },     // SERVE | RECEPTION | SET | ATTACK | BLOCK | DIG | BHE
  result: { type: String, required: true },   // depends on type (see rules.js)
  actorSide: { type: String, required: true, enum: ['HOME', 'AWAY'] },
  playerId: { type: Number, required: true },
  // optional metadata
  receptionQuality: { type: Number, min: 0, max: 3 },
  attackZone: { type: Number },
  notes: { type: String },
  createdAt: { type: Date, default: Date.now },
}, { _id: false });

const RallySchema = new mongoose.Schema({
  matchId: { type: Number, required: true, index: true },
  setNumber: { type: Number, required: true },
  rallyNumber: { type: Number, required: true },
  status: { type: String, enum: ['OPEN', 'CLOSED'], default: 'OPEN' },
  servingSideAtStart: { type: String, enum: ['HOME', 'AWAY'], required: true },
  events: { type: [RallyEventSchema], default: [] },
  winnerSide: { type: String, enum: ['HOME', 'AWAY'] },
  scoreAfter: {
    home: { type: Number },
    away: { type: Number },
  },
  startedAt: { type: Date, default: Date.now },
  endedAt: { type: Date },
}, { collection: 'rallies', timestamps: true });

RallySchema.index({ matchId: 1, setNumber: 1, rallyNumber: 1 }, { unique: true });

export const Rally = mongoose.models.Rally || mongoose.model('Rally', RallySchema);
