import { Router } from 'express'
import { getWorkouts, patchWorkout, postWorkout, putWorkoutPlan, removeWorkout } from '../controllers/trackerController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

const workoutsRouter = Router()

workoutsRouter.get('/workouts', verifyFirebaseToken, getWorkouts)
workoutsRouter.post('/workouts', verifyFirebaseToken, postWorkout)
workoutsRouter.put('/workouts/plan', verifyFirebaseToken, putWorkoutPlan)
workoutsRouter.patch('/workouts/:id', verifyFirebaseToken, patchWorkout)
workoutsRouter.delete('/workouts/:id', verifyFirebaseToken, removeWorkout)

export default workoutsRouter
