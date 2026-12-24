import { Router } from 'express'
import { deleteChat, getChat, postChat } from '../controllers/trackerController.js'
import { verifyFirebaseToken } from '../middleware/verifyFirebaseToken.js'

const chatRouter = Router()

chatRouter.get('/chat', verifyFirebaseToken, getChat)
chatRouter.post('/chat', verifyFirebaseToken, postChat)
chatRouter.delete('/chat', verifyFirebaseToken, deleteChat)

export default chatRouter
