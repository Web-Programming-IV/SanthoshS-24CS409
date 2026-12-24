import type { RequestHandler } from 'express'

export const getCurrentUser: RequestHandler = (request, response) => {
  if (!request.authenticatedUser) {
    response.status(401).json({
      status: 'error',
      code: 'AUTH_TOKEN_REQUIRED',
      message: 'A verified Firebase identity is required.',
    })
    return
  }

  response.status(200).json({
    user: request.authenticatedUser,
  })
}
