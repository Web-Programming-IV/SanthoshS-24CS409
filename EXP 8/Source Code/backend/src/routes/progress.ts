import { Router } from 'express'
import { getWeightHistory, postWeightEntry } from '../controllers/trackerController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

const progressRouter = Router()

progressRouter.get('/progress/weight', verifyFirebaseToken, getWeightHistory)
progressRouter.post('/progress/weight', verifyFirebaseToken, postWeightEntry)

export default progressRouter
