import mongoose, { Schema, type Model } from 'mongoose'
import { addLocalDateTimezoneValidation, localDateFields, sourceIdentityFields, type LegacyDataRecord } from './shared.js'

export const waterRecordKinds = ['snapshot', 'entry'] as const

export interface WaterLogRecord {
  firebaseUid: string
  recordKind: typeof waterRecordKinds[number]
  glassCount?: number
  millilitres?: number
  snapshotKey?: 'singleton'
  localDate?: string
  timezone?: string
  timezoneStatus?: 'known' | 'unknown'
  sourceDeviceId?: string
  sourceRecordId?: string
  sourceRecordKey?: string
  legacyData?: LegacyDataRecord
  createdAt?: Date
  updatedAt?: Date
}

const waterLogSchema = new Schema<WaterLogRecord>({
  firebaseUid: { type: String, required: true, trim: true, maxlength: 128 },
  recordKind: { type: String, required: true, enum: waterRecordKinds },
  glassCount: { type: Number, min: 0, max: 8, validate: Number.isInteger },
  millilitres: { type: Number, min: 0, validate: Number.isInteger },
  snapshotKey: { type: String, enum: ['singleton'] },
  ...localDateFields,
  ...sourceIdentityFields,
}, { timestamps: true })
addLocalDateTimezoneValidation(waterLogSchema)

waterLogSchema.pre('validate', function validateWaterRecord() {
  if (this.recordKind === 'snapshot') {
    if (this.localDate) this.invalidate('localDate', 'An undated water snapshot cannot have a localDate.')
    if (this.timezone) this.invalidate('timezone', 'An undated water snapshot cannot have a timezone.')
    if (this.snapshotKey !== 'singleton') this.invalidate('snapshotKey', 'A scalar water snapshot uses the stable singleton key.')
  } else {
    if (!this.localDate) this.invalidate('localDate', 'A dated water entry requires localDate.')
    if (this.snapshotKey !== undefined) this.invalidate('snapshotKey', 'A dated entry cannot use the snapshot key.')
  }
  if (this.glassCount === undefined && this.millilitres === undefined) {
    this.invalidate('glassCount', 'Provide a glass count or millilitres.')
  }
  if (this.glassCount !== undefined && this.millilitres !== undefined
    && this.millilitres !== this.glassCount * 250) {
    this.invalidate('millilitres', 'Current application water units must equal 250 ml per glass.')
  }
})

waterLogSchema.index({ firebaseUid: 1, localDate: -1 })
waterLogSchema.index({ firebaseUid: 1, snapshotKey: 1 }, {
  unique: true,
  partialFilterExpression: { recordKind: 'snapshot', snapshotKey: 'singleton' },
})
waterLogSchema.index({ firebaseUid: 1, sourceRecordKey: 1 }, {
  unique: true,
  partialFilterExpression: { sourceRecordKey: { $type: 'string' } },
})

export const WaterLog = (mongoose.models.WaterLog as Model<WaterLogRecord> | undefined)
  ?? mongoose.model<WaterLogRecord>('WaterLog', waterLogSchema)

export default WaterLog
