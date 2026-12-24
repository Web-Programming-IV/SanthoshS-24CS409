import cors from 'cors'
import 'dotenv/config'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import activityRouter from './routes/activity.js'
import analyticsRouter from './routes/analytics.js'
import authRouter from './routes/auth.js'
import chatRouter from './routes/chat.js'
import healthRouter from './routes/health.js'
import nutritionRouter from './routes/nutrition.js'
import profileRouter from './routes/profile.js'
import progressRouter from './routes/progress.js'
import wellnessRouter from './routes/wellness.js'
import workoutsRouter from './routes/workouts.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'

const app = express()
export const allowedOrigins = (process.env.CLIENT_URL ?? 'http://localhost:5173')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean)

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
    return callback(Object.assign(new Error('Origin not allowed by CORS.'), { statusCode: 403 }))
  },
}))
app.use(express.json({ limit: '1mb' }))
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
}))

app.get('/', (_request, response) => {
  response.status(200).json({
    status: 'ok',
    service: 'FitLife AI API',
    message: 'API is running. Open the frontend app at http://localhost:5173.',
    endpoints: [
      '/api/health',
      '/api/auth/me',
      '/api/profile',
      '/api/workouts',
      '/api/nutrition/meals',
      '/api/nutrition/water',
      '/api/activity/steps',
      '/api/progress/weight',
      '/api/wellness/recovery',
      '/api/chat',
      '/api/analytics/nutrition',
      '/api/analytics/workouts',
      '/api/analytics/activity',
    ],
  })
})

app.use('/api', healthRouter)
app.use('/api', authRouter)
app.use('/api', profileRouter)
app.use('/api', workoutsRouter)
app.use('/api', nutritionRouter)
app.use('/api', activityRouter)
app.use('/api', analyticsRouter)
app.use('/api', progressRouter)
app.use('/api', wellnessRouter)
app.use('/api', chatRouter)
app.use(notFoundHandler)
app.use(errorHandler)

export default app
