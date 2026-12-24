import { Router } from 'express'
import { getMeals, getWaterIntake, patchMeal, postMeal, putWaterIntake, removeMeal } from '../controllers/trackerController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

const nutritionRouter = Router()

nutritionRouter.get('/nutrition/meals', verifyFirebaseToken, getMeals)
nutritionRouter.post('/nutrition/meals', verifyFirebaseToken, postMeal)
nutritionRouter.patch('/nutrition/meals/:id', verifyFirebaseToken, patchMeal)
nutritionRouter.delete('/nutrition/meals/:id', verifyFirebaseToken, removeMeal)
nutritionRouter.get('/nutrition/water', verifyFirebaseToken, getWaterIntake)
nutritionRouter.put('/nutrition/water', verifyFirebaseToken, putWaterIntake)

export default nutritionRouter
