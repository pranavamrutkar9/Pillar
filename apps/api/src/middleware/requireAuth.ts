import { NextFunction, Request, Response } from 'express';
import { getToken } from 'next-auth/jwt';
import { prisma } from '../db/client.js';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
      };
    }
  }
}

export async function resolveDbUserId(token: { sub?: string; email?: string | null; name?: string | null; picture?: string | null }): Promise<string | null> {
  if (!token?.sub) return null;

  try {
    // 1. Direct ID match (cuid)
    const directUser = await prisma.user.findUnique({
      where: { id: token.sub },
      select: { id: true }
    });
    if (directUser) return directUser.id;

    // 2. Email match (GitHub OAuth where token.sub is GitHub ID or unlinked account)
    if (token.email) {
      const userByEmail = await prisma.user.findUnique({
        where: { email: token.email },
        select: { id: true, githubId: true }
      });
      if (userByEmail) {
        if (!userByEmail.githubId && token.sub && /^\d+$/.test(token.sub)) {
          prisma.user.update({
            where: { id: userByEmail.id },
            data: { githubId: token.sub }
          }).catch(() => {});
        }
        return userByEmail.id;
      }
    }

    // 3. GitHub ID match
    if (token.sub) {
      const userByGithub = await prisma.user.findFirst({
        where: { githubId: token.sub },
        select: { id: true }
      });
      if (userByGithub) return userByGithub.id;
    }

    // 4. Auto-provision if email exists
    if (token.email) {
      const newUser = await prisma.user.create({
        data: {
          email: token.email,
          username: token.name || token.email.split('@')[0],
          avatarUrl: token.picture || undefined,
          githubId: token.sub,
        },
        select: { id: true }
      });
      return newUser.id;
    }
  } catch (err) {
    console.error('[resolveDbUserId] Error resolving user:', err);
  }

  return token.sub;
}

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const secret = process.env.NEXTAUTH_SECRET;
    if (!secret) throw new Error('NEXTAUTH_SECRET is not set');
    
    const token = await getToken({ 
      req: req as any, 
      secret 
    });

    if (!token || !token.sub) {
       res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
       return;
    }

    const userId = await resolveDbUserId(token as any);
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized: Unable to resolve user' });
      return;
    }

    req.user = { id: userId };
    next();
  } catch (error) {
    console.error('Authentication Error:', error);
    res.status(401).json({ error: 'Unauthorized: Authentication failed' });
    return;
  }
};
