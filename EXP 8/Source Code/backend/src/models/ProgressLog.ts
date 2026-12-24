import mongoose, { Schema, type Model } from 'mongoose'
import { addLocalDateTimezoneValidation, localDateFields, sourceIdentityFields, type LegacyDataRecord } from './shared.js'

export interface ProgressLogRecord {
  firebaseUid: string
  weight: number
  bodyFatPercentage?: number
  waist?: number
  chest?: number
  notes?: string
  recordedAt?: Date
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

const progressLogSchema = new Schema<ProgressLogRecord>({
  firebaseUid: { type: String, required: true, trim: true, maxlength: 128 },
  weight: { type: Number, required: true, min: 20, max: 500 },
  bodyFatPercentage: { type: Number, min: 0, max: 100 },
  waist: { type: Number, min: 20, max: 500 },
  chest: { type: Number, min: 20, max: 500 },
  notes: { type: String, trim: true, maxlength: 2000 },
  recordedAt: Date,
  ...localDateFields,
  ...sourceIdentityFields,
}, { timestamps: true })
addLocalDateTimezoneValidation(progressLogSchema)

progressLogSchema.index({ firebaseUid: 1, recordedAt: -1 })
progressLogSchema.index({ firebaseUid: 1, localDate: -1 })
progressLogSchema.index({ firebaseUid: 1, sourceRecordKey: 1 }, { unique: true, partialFilterExpression: { sourceRecordKey: { $type: 'string' } } })

export const ProgressLog = (mongoose.models.ProgressLog as Model<ProgressLogRecord> | undefined)
  ?? mongoose.model<ProgressLogRecord>('ProgressLog', progressLogSchema)

export default ProgressLog
