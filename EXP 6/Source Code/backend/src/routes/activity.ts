import { Router } from 'express'
import { getStepLogs, postStepLog } from '../controllers/trackerController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

const activityRouter = Router()

activityRouter.get('/activity/steps', verifyFirebaseToken, getStepLogs)
activityRouter.post('/activity/steps', verifyFirebaseToken, postStepLog)

export default activityRouter
