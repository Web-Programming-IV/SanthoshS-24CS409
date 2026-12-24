import { Router } from 'express'
import { getCurrentUser } from '../controllers/authController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

const authRouter = Router()

authRouter.get('/auth/me', verifyFirebaseToken, getCurrentUser)

export default authRouter
