import { Request, Response, NextFunction } from 'express';
import { errorResponse } from '../lib/apiResponse.js';
import { ZodError } from 'zod';

export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  console.error('Global Error Handler:', err);

  if (err instanceof ZodError) {
    const issues = err.issues ?? (err as any).errors ?? [];
    const message = issues.map((e: any) => e.message).join(', ') || 'Validation failed';
    return errorResponse(res, message, 400);
  }

  if (err.code === 'P2002') {
    return errorResponse(res, 'A record with that value already exists', 409);
  }
  
  if (err.name === 'ConflictError') {
    return errorResponse(res, err.message || 'Conflict', 409);
  }

  if (err.name === 'BadRequestError') {
    return errorResponse(res, err.message || 'Bad request', 400);
  }

  if (err.name === 'NotFoundError') {
    return errorResponse(res, err.message || 'Resource not found', 404);
  }
  
  if (err.name === 'UnauthorizedError') {
    return errorResponse(res, err.message || 'Unauthorized', 401);
  }
  
  if (err.name === 'ForbiddenError') {
    return errorResponse(res, err.message || 'Forbidden', 403);
  }

  const message = err.message || 'Internal server error';
  return res.status(500).json({ success: false, error: { message, stack: err.stack } });
};
