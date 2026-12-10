import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/server/db';
import {
  checkRateLimit,
  signToken,
  verifyPassword,
} from '@/lib/server/auth';
import { UserAccount } from '@/lib/types';

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`login:${ip}`, 20, 60_000)) {
    return NextResponse.json(
      { error: 'Too many login attempts. Please wait 1 minute.' },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const identifier = String(body.identifier || '').trim().toLowerCase();
  const password = String(body.password || '');
  const deviceLabel = String(body.deviceLabel || 'Android Device').slice(0, 60);

  if (!identifier || !password) {
    return NextResponse.json(
      { error: 'Username/Email/Mobile and password are required.' },
      { status: 400 }
    );
  }

  const db = getDb();
  const now = new Date().toISOString();

  const found = db.users.find(
    (u) =>
      u.active &&
      (u.username.toLowerCase() === identifier ||
        u.email.toLowerCase() === identifier ||
        u.mobile.replace(/[^0-9]/g, '') === identifier.replace(/[^0-9]/g, ''))
  );

  if (!found || !verifyPassword(password, found.passwordHash, found.passwordSalt)) {
    db.loginActivity.unshift({
      id: `lgn-${Date.now()}`,
      username: identifier.slice(0, 40),
      role: found?.role || 'Delivery Person',
      deviceLabel,
      status: 'Failed',
      timestamp: now,
    });
    saveDb(db);
    return NextResponse.json(
      { error: 'Invalid credentials. Please verify your username and password.' },
      { status: 401 }
    );
  }

  found.lastLoginAt = now;
  db.loginActivity.unshift({
    id: `lgn-${Date.now()}`,
    username: found.username,
    role: found.role,
    deviceLabel,
    status: 'Success',
    timestamp: now,
  });
  db.loginActivity = db.loginActivity.slice(0, 40);
  saveDb(db);

  const safeUser: UserAccount = {
    id: found.id,
    username: found.username,
    email: found.email,
    mobile: found.mobile,
    fullName: found.fullName,
    role: found.role,
    branchId: found.branchId,
    branchName: found.branchName,
    active: found.active,
    biometricEnrolled: found.biometricEnrolled,
    lastLoginAt: found.lastLoginAt,
  };

  return NextResponse.json({
    user: safeUser,
    accessToken: signToken(safeUser, 'access', 900),
    refreshToken: signToken(safeUser, 'refresh', 604800),
    staffAccounts: db.users.map((u) => ({
      username: u.username,
      role: u.role,
      fullName: u.fullName,
      branchName: u.branchName,
    })),
  });
}
