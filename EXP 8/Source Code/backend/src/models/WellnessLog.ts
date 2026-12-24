import mongoose, { Schema, type Model } from 'mongoose'
import { addLocalDateTimezoneValidation, localDateFields, sourceIdentityFields, type LegacyDataRecord } from './shared.js'

export const wellnessActivityTypes = ['meditation', 'breathing', 'yoga', 'other'] as const

export interface WellnessLogRecord {
  firebaseUid: string
  meditationDuration?: number
  activityType?: typeof wellnessActivityTypes[number]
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

const wellnessLogSchema = new Schema<WellnessLogRecord>({
  firebaseUid: { type: String, required: true, trim: true, maxlength: 128 },
  meditationDuration: { type: Number, min: 0, max: 1440 },
  activityType: { type: String, enum: wellnessActivityTypes },
  notes: { type: String, trim: true, maxlength: 2000 },
  recordedAt: Date,
  ...localDateFields,
  ...sourceIdentityFields,
}, { timestamps: true })
addLocalDateTimezoneValidation(wellnessLogSchema)

wellnessLogSchema.index({ firebaseUid: 1, recordedAt: -1 })
wellnessLogSchema.index({ firebaseUid: 1, localDate: -1 })
wellnessLogSchema.index({ firebaseUid: 1, sourceRecordKey: 1 }, { unique: true, partialFilterExpression: { sourceRecordKey: { $type: 'string' } } })

export const WellnessLog = (mongoose.models.WellnessLog as Model<WellnessLogRecord> | undefined)
  ?? mongoose.model<WellnessLogRecord>('WellnessLog', wellnessLogSchema)

export default WellnessLog
