import type { ErrorRequestHandler, RequestHandler } from 'express'
import { ZodError, type ZodType } from 'zod'

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export function parseInput<TSchema extends ZodType>(schema: TSchema, input: unknown) {
  const parsed = schema.safeParse(input)
  if (!parsed.success) throw new ApiError(400, 'INVALID_INPUT', 'Invalid request.')
  return parsed.data
}

export const notFound: RequestHandler = (_request, _response, next) => {
  next(new ApiError(404, 'NOT_FOUND', 'Not found.'))
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  void next
  if (error instanceof ApiError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } })
    return
  }

  if (error instanceof ZodError) {
    response.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Invalid request.' } })
    return
  }

  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
    response.status(409).json({ error: { code: 'CONFLICT', message: 'A record with those values already exists.' } })
    return
  }

  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23503') {
    response.status(409).json({ error: { code: 'CONFLICT', message: 'This record is in use.' } })
    return
  }

  response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } })
}
