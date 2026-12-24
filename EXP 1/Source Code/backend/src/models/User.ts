import mongoose, { Schema, type Model } from 'mongoose'
import { legacyDataSchema, type LegacyDataRecord } from './shared.js'

export const userGenders = ['Female', 'Male', 'Non-binary', 'Prefer not to say'] as const
export const fitnessGoals = [
  'Weight loss',
  'Muscle gain',
  'Body recomposition',
  'General fitness',
  'Improve endurance',
  'Build strength',
] as const
export const activityLevels = ['Beginner', 'Intermediate', 'Advanced'] as const
export interface UserSettings {
  theme?: 'light' | 'dark'
  preferences?: { workout?: boolean; progress?: boolean; tips?: boolean }
  updatedAt?: Date
  updatedByDeviceId?: string
  revision?: number
}

export interface UserRecord {
  firebaseUid: string
  name?: string
  email?: string
  phoneNumber?: string
  age?: number
  gender?: typeof userGenders[number]
  height?: number
  weight?: number
  fitnessGoal?: typeof fitnessGoals[number]
  activityLevel?: typeof activityLevels[number]
  goal?: string
  experience?: string
  workout?: string
  days?: number
  diet?: string
  profileComplete?: boolean
  settings?: UserSettings
  legacyData?: LegacyDataRecord
  createdAt?: Date
  updatedAt?: Date
}

const userSettingsSchema = new Schema<UserSettings>({
  theme: { type: String, enum: ['light', 'dark'] },
  preferences: {
    workout: Boolean,
    progress: Boolean,
    tips: Boolean,
  },
  updatedAt: Date,
  updatedByDeviceId: { type: String, trim: true, maxlength: 128 },
  revision: { type: Number, min: 0, validate: Number.isInteger },
}, { _id: false, strict: 'throw' })

const userSchema = new Schema<UserRecord>({
  firebaseUid: { type: String, required: true, trim: true, maxlength: 128 },
  name: { type: String, trim: true, maxlength: 120 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254 },
  phoneNumber: { type: String, trim: true, maxlength: 32 },
  age: { type: Number, min: 13, max: 120, validate: Number.isInteger },
  gender: { type: String, enum: userGenders },
  height: { type: Number, min: 70, max: 250 },
  weight: { type: Number, min: 20, max: 500 },
  fitnessGoal: { type: String, enum: fitnessGoals },
  activityLevel: { type: String, enum: activityLevels },
  // Original application fields remain independent of compatibility fields above.
  goal: { type: String, trim: true, maxlength: 160 },
  experience: { type: String, trim: true, maxlength: 80 },
  workout: { type: String, trim: true, maxlength: 120 },
  days: { type: Number, min: 2, max: 6, validate: Number.isInteger },
  diet: { type: String, trim: true, maxlength: 100 },
  profileComplete: Boolean,
  settings: { type: userSettingsSchema, default: undefined },
  legacyData: { type: legacyDataSchema },
}, { timestamps: true })

userSchema.index({ firebaseUid: 1 }, { unique: true })
userSchema.pre('validate', function normalizeBlankProfileStrings() {
  for (const field of ['name', 'email', 'phoneNumber', 'goal', 'experience', 'workout', 'diet'] as const) {
    const value = this.get(field)
    if (typeof value === 'string' && value.trim() === '') this.set(field, undefined)
  }
})

export const User = (mongoose.models.User as Model<UserRecord> | undefined)
  ?? mongoose.model<UserRecord>('User', userSchema)

export default User
