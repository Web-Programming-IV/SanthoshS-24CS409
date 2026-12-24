import mongoose, { Schema, type Model } from 'mongoose'
import { addLocalDateTimezoneValidation, localDateFields, sourceIdentityFields, type LegacyDataRecord } from './shared.js'

export const mealTypes = ['Breakfast', 'Morning snack', 'Lunch', 'Evening snack', 'Dinner', 'Snack'] as const
export const quantityUnits = ['g', 'ml', 'serving', 'item'] as const

export interface NutritionLogRecord {
  firebaseUid: string
  foodName: string
  quantity?: number
  quantityUnit?: typeof quantityUnits[number]
  calories: number
  protein: number
  carbohydrates: number
  fats: number
  mealType: typeof mealTypes[number]
  loggedAt?: Date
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

const nutritionLogSchema = new Schema<NutritionLogRecord>({
  firebaseUid: { type: String, required: true, trim: true, maxlength: 128 },
  foodName: { type: String, required: true, trim: true, maxlength: 180 },
  quantity: { type: Number, min: Number.EPSILON, max: 100000 },
  quantityUnit: { type: String, enum: quantityUnits },
  calories: { type: Number, required: true, min: 0, max: 100000 },
  protein: { type: Number, required: true, min: 0, max: 10000 },
  carbohydrates: { type: Number, required: true, min: 0, max: 10000 },
  fats: { type: Number, required: true, min: 0, max: 10000 },
  mealType: { type: String, required: true, enum: mealTypes },
  loggedAt: Date,
  ...localDateFields,
  ...sourceIdentityFields,
}, { timestamps: true })
addLocalDateTimezoneValidation(nutritionLogSchema)

nutritionLogSchema.index({ firebaseUid: 1, loggedAt: -1 })
nutritionLogSchema.index({ firebaseUid: 1, sourceRecordKey: 1 }, { unique: true, partialFilterExpression: { sourceRecordKey: { $type: 'string' } } })
nutritionLogSchema.index({ firebaseUid: 1, localDate: -1 })

export const NutritionLog = (mongoose.models.NutritionLog as Model<NutritionLogRecord> | undefined)
  ?? mongoose.model<NutritionLogRecord>('NutritionLog', nutritionLogSchema)

export default NutritionLog
