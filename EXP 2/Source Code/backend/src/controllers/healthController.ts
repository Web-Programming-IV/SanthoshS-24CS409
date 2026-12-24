import type { RequestHandler } from 'express'
import { getDatabaseStatus } from '../config/database.js'

export const getHealthStatus: RequestHandler = (_request, response) => {
  response.status(200).json({
    status: 'ok',
    server: 'running',
    database: getDatabaseStatus(),
    timestamp: new Date().toISOString(),
  })
}
