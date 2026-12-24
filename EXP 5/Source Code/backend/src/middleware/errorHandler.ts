import type { ErrorRequestHandler, RequestHandler } from 'express'

export const notFoundHandler: RequestHandler = (_request, _response, next) => {
  const error = Object.assign(new Error('Route not found.'), { statusCode: 404 })
  next(error)
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  const normalized = error instanceof Error ? error : new Error('Unexpected server error.')
  const candidateStatus = typeof error === 'object' && error !== null && 'statusCode' in error
    ? error.statusCode
    : undefined
  const statusCode = typeof candidateStatus === 'number' && candidateStatus >= 400 && candidateStatus < 600
    ? candidateStatus
    : 500

  if (statusCode >= 500) console.error(normalized)

  response.status(statusCode).json({
    status: 'error',
    message: statusCode >= 500 ? 'Internal server error.' : normalized.message,
  })
}
