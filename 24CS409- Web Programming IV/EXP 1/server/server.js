import 'dotenv/config'
import express from 'express'
import mongoose from 'mongoose'

const app = express()
app.use(express.json())
app.get('/api/health', (_req, res) => res.json({
  status: 'ok',
  database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  timestamp: new Date().toISOString(),
}))

const port = Number(process.env.PORT || 5000)
try {
  if (process.env.MONGODB_URI) await mongoose.connect(process.env.MONGODB_URI)
  app.listen(port, () => console.log(`FitLife API listening on http://localhost:${port}`))
} catch (error) {
  console.error('MongoDB connection failed:', error.message)
  process.exitCode = 1
}
