import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/server/db';
import { signToken, verifyToken } from '@/lib/server/auth';
import { UserAccount } from '@/lib/types';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const refreshToken = String(body.refreshToken || '');
  const payload = verifyToken(refreshToken);

  if (!payload || payload.type !== 'refresh') {
    return NextResponse.json({ error: 'Invalid refresh token' }, { status: 401 });
  }

  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub && u.active);
  if (!user) {
    return NextResponse.json({ error: 'User account inactive' }, { status: 401 });
  }

  const safeUser: UserAccount = {
    id: user.id,
    username: user.username,
    email: user.email,
    mobile: user.mobile,
    fullName: user.fullName,
    role: user.role,
    branchId: user.branchId,
    branchName: user.branchName,
    active: user.active,
    biometricEnrolled: user.biometricEnrolled,
    lastLoginAt: user.lastLoginAt,
  };

  return NextResponse.json({
    accessToken: signToken(safeUser, 'access', 900),
    user: safeUser,
  });
}
