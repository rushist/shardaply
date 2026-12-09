import { NextRequest, NextResponse } from 'next/server';
import { loginReturnUrl } from '@/lib/loginRedirect';
import { requestUrl } from '@/lib/requestUrl';
import { authenticateCloudUser, CloudAuthConfigurationError, isCloudMode } from '@/lib/cloudAuth';
import { verifyPassword } from '@/lib/password';
import { migrateLocalPasswords } from '@/lib/localPasswords';
import {
  createSession,
  REMEMBERED_SESSION_MS,
  SESSION_COOKIE_NAME,
  SessionPayload,
} from '@/lib/auth';

interface LoginUser {
  id: string;
  username: string;
  name: string;
  role: string;
  email?: string | null;
  status: string;
  password?: string;
}

async function localUser(username: string, password: string): Promise<LoginUser | null> {
  const { default: prisma } = await import('@/lib/prisma');
  await migrateLocalPasswords();
  const user = await prisma.user.findFirst({ where: { OR: [{ username }, { email: username }] } });
  if (!user || !await verifyPassword(password, user.password)) return null;
  if (user.role === 'Super Admin' && ['admin', 'admin123'].includes(password)) {
    throw new CloudAuthConfigurationError('The default administrator password is disabled. On the laptop, run npm run auth:account -- admin reset to choose your own password.');
  }
  return user;
}

export async function POST(req: NextRequest) {
  const isForm = /^(application\/x-www-form-urlencoded|multipart\/form-data)(?:;|$)/i.test(
    req.headers.get('content-type') || ''
  );
  let returnUrl = '/company/dashboard';
  const failure = (message: string, status: number, code: string) => {
    if (isForm) {
      const destination = requestUrl(req, '/login');
      destination.searchParams.set('error', code);
      destination.searchParams.set('returnUrl', returnUrl);
      return NextResponse.redirect(destination, 303);
    }
    return NextResponse.json({ error: message }, { status });
  };
  try {
    const body = isForm ? Object.fromEntries(await req.formData()) : await req.json();
    const { username, password } = body;
    const rememberMe = body.rememberMe === true || body.rememberMe === 'true';
    returnUrl = loginReturnUrl(body.returnUrl);

    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return failure('Username and password are required', 400, 'invalid_credentials');
    }

    const user: LoginUser | null = isCloudMode()
      ? await authenticateCloudUser(username.trim(), password)
      : await localUser(username.trim(), password);

    if (!user) {
      return failure('Invalid username or password', 401, 'invalid_credentials');
    }

    if (user.status !== 'Active') {
      return failure('User account is deactivated. Contact Administrator.', 403, 'inactive_account');
    }

    const payload: SessionPayload = {
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      rememberMe: Boolean(rememberMe),
      issuedAt: Date.now(),
    };

    const token = await createSession(payload);

    const response = isForm
      ? NextResponse.redirect(requestUrl(req, returnUrl), 303)
      : NextResponse.json({
      success: true,
      message: 'Logged in successfully',
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        email: user.email,
      },
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https',
      path: '/',
      sameSite: 'lax',
      ...(rememberMe ? { maxAge: REMEMBERED_SESSION_MS / 1000 } : {}),
    });

    return response;
  } catch (error) {
    if (error instanceof CloudAuthConfigurationError) return failure(error.message, 503, 'login_failed');
    console.error('Login error:', error);
    return failure('Unable to sign in. Try again.', 500, 'login_failed');
  }
}
