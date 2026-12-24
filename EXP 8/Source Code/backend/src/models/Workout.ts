import mongoose, { Schema, type Model } from 'mongoose'
import { addLocalDateTimezoneValidation, localDateFields, sourceIdentityFields, type LegacyDataRecord } from './shared.js'

export const workoutDifficulties = ['Beginner', 'Intermediate', 'Advanced', 'All levels'] as const
export const workoutStatuses = ['planned', 'in-progress', 'completed', 'cancelled'] as const

export interface WorkoutExercise {
  exerciseId?: string
  name: string
  sets?: number
  repetitions?: string
  durationMinutes?: number
  restSeconds?: number
}

export interface WorkoutRecord {
  firebaseUid: string
  title: string
  description?: string
  goal?: string
  difficulty?: typeof workoutDifficulties[number]
  exercises?: WorkoutExercise[]
  scheduledDate?: Date
  duration?: number
  status?: typeof workoutStatuses[number]
  category?: string
  scheduledWeekday?: string
  completedAt?: Date
  setsCompleted?: number
  repsTracked?: number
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

const exerciseSchema = new Schema<WorkoutExercise>({
  exerciseId: { type: String, trim: true, maxlength: 120 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  sets: { type: Number, min: 0, max: 100, validate: Number.isInteger },
  repetitions: { type: String, trim: true, maxlength: 40 },
  durationMinutes: { type: Number, min: 0, max: 1440 },
  restSeconds: { type: Number, min: 0, max: 3600, validate: Number.isInteger },
}, { _id: false })

const workoutSchema = new Schema<WorkoutRecord>({
  firebaseUid: { type: String, required: true, trim: true, maxlength: 128 },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 3000 },
  goal: { type: String, trim: true, maxlength: 120 },
  difficulty: { type: String, enum: workoutDifficulties },
  exercises: { type: [exerciseSchema], validate: (items: WorkoutExercise[]) => items.length <= 100 },
  scheduledDate: Date,
  duration: { type: Number, min: 1, max: 1440 },
  status: { type: String, enum: workoutStatuses },
  category: { type: String, trim: true, maxlength: 120 },
  scheduledWeekday: { type: String, enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
  completedAt: Date,
  setsCompleted: { type: Number, min: 0, max: 10000, validate: Number.isInteger },
  repsTracked: { type: Number, min: 0, max: 100000, validate: Number.isInteger },
  ...localDateFields,
  ...sourceIdentityFields,
}, { timestamps: true })
addLocalDateTimezoneValidation(workoutSchema)

workoutSchema.index({ firebaseUid: 1, scheduledDate: -1 })
workoutSchema.index({ firebaseUid: 1, localDate: -1 })
workoutSchema.index({ firebaseUid: 1, scheduledWeekday: 1 })
workoutSchema.index({ firebaseUid: 1, sourceRecordKey: 1 }, { unique: true, partialFilterExpression: { sourceRecordKey: { $type: 'string' } } })

export const Workout = (mongoose.models.Workout as Model<WorkoutRecord> | undefined)
  ?? mongoose.model<WorkoutRecord>('Workout', workoutSchema)

export default Workout
