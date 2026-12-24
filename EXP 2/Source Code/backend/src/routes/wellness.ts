import { Router } from 'express'
import { getRecoveryHistory, postRecoveryEntry } from '../controllers/trackerController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

const wellnessRouter = Router()

wellnessRouter.get('/wellness/recovery', verifyFirebaseToken, getRecoveryHistory)
wellnessRouter.post('/wellness/recovery', verifyFirebaseToken, postRecoveryEntry)

export default wellnessRouter
