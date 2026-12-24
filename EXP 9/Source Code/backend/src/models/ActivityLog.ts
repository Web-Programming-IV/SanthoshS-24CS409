import mongoose, { Schema, type Model } from 'mongoose'
import { addLocalDateTimezoneValidation, localDateFields, sourceIdentityFields, type LegacyDataRecord } from './shared.js'

export interface ActivityLogRecord {
  firebaseUid: string
  steps?: number
  distance?: number
  activeMinutes?: number
  caloriesBurned?: number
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

const activityLogSchema = new Schema<ActivityLogRecord>({
  firebaseUid: { type: String, required: true, trim: true, maxlength: 128 },
  steps: { type: Number, min: 0, max: 200000, validate: Number.isInteger },
  distance: { type: Number, min: 0, max: 1000 },
  activeMinutes: { type: Number, min: 0, max: 1440 },
  caloriesBurned: { type: Number, min: 0, max: 10000 },
  recordedAt: Date,
  ...localDateFields,
  ...sourceIdentityFields,
}, { timestamps: true })
addLocalDateTimezoneValidation(activityLogSchema)

activityLogSchema.index({ firebaseUid: 1, recordedAt: -1 })
activityLogSchema.index({ firebaseUid: 1, localDate: -1 })
activityLogSchema.index({ firebaseUid: 1, sourceRecordKey: 1 }, { unique: true, partialFilterExpression: { sourceRecordKey: { $type: 'string' } } })
activityLogSchema.pre('validate', function validateActivityMeasurements() {
  if (this.steps === undefined && this.distance === undefined
    && this.activeMinutes === undefined && this.caloriesBurned === undefined) {
    this.invalidate('steps', 'At least one activity measurement is required.')
  }
})

export const ActivityLog = (mongoose.models.ActivityLog as Model<ActivityLogRecord> | undefined)
  ?? mongoose.model<ActivityLogRecord>('ActivityLog', activityLogSchema)

export default ActivityLog
