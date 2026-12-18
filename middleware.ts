import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

const PUBLIC = ['/login', '/public'];
export async function middleware(req: NextRequest) {
  const p = req.nextUrl.pathname;
  if (PUBLIC.some(x => p === x || p.startsWith(x + '/'))) return NextResponse.next();
  const t = req.cookies.get('gb_session')?.value;
  try {
    if (!t) throw new Error('no token');
    await jwtVerify(t, new TextEncoder().encode(process.env.JWT_SECRET || 'dev-only-secret-change-me-before-deploying'));
    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL('/login', req.url));
  }
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
