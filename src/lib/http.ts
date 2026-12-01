import { NextResponse } from 'next/server';
import { currentUser, type User } from './auth';

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function apiUser(): Promise<User | NextResponse> {
  const u = await currentUser();
  return u ?? err('Not signed in', 401);
}

export async function body(req: Request): Promise<Record<string, any>> {
  try { return await req.json(); } catch { return {}; }
}

export const appUrl = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
