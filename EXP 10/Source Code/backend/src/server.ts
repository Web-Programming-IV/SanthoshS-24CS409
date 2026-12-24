import './config/dns.js'
import mongoose from 'mongoose'
import { createServer } from 'node:http'
import app from './app.js'
import { connectDatabase } from './config/database.js'
import { attachRealtime } from './realtime/socketServer.js'

const port = Number(process.env.PORT) || 5000
const server = createServer(app)
attachRealtime(server)
server.listen(port, () => {
  console.info(`FitLife AI API listening on port ${port}.`)
})

void connectDatabase().catch(error => {
  console.error('MongoDB connection failed; the API remains available with database status disconnected.', error)
})

let shuttingDown = false
const shutdown = (signal: NodeJS.Signals) => {
  if (shuttingDown) return
  shuttingDown = true
  console.info(`${signal} received; shutting down gracefully.`)

  server.close(() => {
    void mongoose.disconnect().finally(() => {
      process.exitCode = 0
    })
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
