import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { db } from './db';
import type { Session } from './services';

const secret = () => new TextEncoder().encode(process.env.JWT_SECRET || 'dev-only-secret-change-me-before-deploying');
const COOKIE = 'gb_session';

export async function login(email: string, password: string): Promise<boolean> {
  const u = db().prepare('SELECT * FROM users WHERE email=?').get(email.trim().toLowerCase()) as any;
  if (!u || !bcrypt.compareSync(password, u.password_hash)) return false;
  const token = await new SignJWT({ uid: u.id }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('8h').sign(secret());
  cookies().set(COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 8 * 3600 });
  return true;
}
export function logout() { cookies().delete(COOKIE); }

export async function getSession(): Promise<Session | null> {
  const t = cookies().get(COOKIE)?.value;
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, secret());
    const u = db().prepare('SELECT id,email,name,role,department_id,startup_id FROM users WHERE id=?').get(payload.uid as number) as Session | undefined;
    return u ?? null;
  } catch { return null; }
}
export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect('/login');
  return s;
}
