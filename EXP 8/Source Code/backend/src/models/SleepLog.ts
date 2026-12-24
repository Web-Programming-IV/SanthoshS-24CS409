import mongoose, { Schema, type Model } from 'mongoose'
import { addLocalDateTimezoneValidation, localDateFields, sourceIdentityFields, type LegacyDataRecord } from './shared.js'

export const sleepQualities = ['poor', 'fair', 'good', 'excellent'] as const

export interface SleepLogRecord {
  firebaseUid: string
  sleepDuration: number
  sleepQuality?: typeof sleepQualities[number]
  bedtime?: Date
  wakeTime?: Date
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

const sleepLogSchema = new Schema<SleepLogRecord>({
  firebaseUid: { type: String, required: true, trim: true, maxlength: 128 },
  sleepDuration: { type: Number, required: true, min: 1, max: 1440 },
  sleepQuality: { type: String, enum: sleepQualities },
  bedtime: Date,
  wakeTime: Date,
  recordedAt: Date,
  ...localDateFields,
  ...sourceIdentityFields,
}, { timestamps: true })
addLocalDateTimezoneValidation(sleepLogSchema)

sleepLogSchema.index({ firebaseUid: 1, recordedAt: -1 })
sleepLogSchema.index({ firebaseUid: 1, localDate: -1 })
sleepLogSchema.index({ firebaseUid: 1, sourceRecordKey: 1 }, { unique: true, partialFilterExpression: { sourceRecordKey: { $type: 'string' } } })

export const SleepLog = (mongoose.models.SleepLog as Model<SleepLogRecord> | undefined)
  ?? mongoose.model<SleepLogRecord>('SleepLog', sleepLogSchema)

export default SleepLog
