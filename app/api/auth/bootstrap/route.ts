import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/server/db';
import { checkRateLimit, hashPassword, signToken } from '@/lib/server/auth';
import { UserRole } from '@/lib/types';

export async function GET() {
  const db = getDb();
  return NextResponse.json({
    needsBootstrap: !db.bootstrapped && db.users.length === 0,
    bootstrapped: db.bootstrapped,
    availableRoles: [
      'Super Admin',
      'Admin',
      'Manager',
      'Delivery Manager',
      'Accounts Officer',
      'Delivery Person',
    ],
  });
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`bootstrap:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const db = getDb();
  if (db.bootstrapped && db.users.length > 0) {
    return NextResponse.json(
      { error: 'Workspace is already initialized. Please sign in.' },
      { status: 409 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const fullName = String(body.fullName || 'Rahim Ahmed').trim().slice(0, 80);
  const username = String(body.username || 'rahim.admin').trim().toLowerCase().slice(0, 50);
  const password = String(body.password || '');
  const includeSampleRoles = Boolean(body.includeSampleRoles ?? true);

  if (password.length < 6) {
    return NextResponse.json(
      { error: 'Password must be at least 6 characters.' },
      { status: 400 }
    );
  }

  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();

  const superAdmin = {
    id: 'usr-super-1',
    username,
    email: 'admin@turkeybangla.example',
    mobile: '01700-000001',
    fullName,
    role: 'Super Admin' as UserRole,
    branchId: 'br-dhaka',
    branchName: 'Dhaka Branch',
    active: true,
    biometricEnrolled: false,
    lastLoginAt: now,
    passwordHash: hash,
    passwordSalt: salt,
  };

  const newUsers: import('@/lib/server/db').StoredUserRecord[] = [superAdmin];

  if (includeSampleRoles) {
    const roleAccounts: Array<{
      id: string;
      username: string;
      email: string;
      mobile: string;
      fullName: string;
      role: UserRole;
      branchId: string;
      branchName: string;
    }> = [
      {
        id: 'usr-admin-2',
        username: 'admin.tbg',
        email: 'ops.admin@turkeybangla.example',
        mobile: '01700-000002',
        fullName: 'Tariqul Islam',
        role: 'Admin',
        branchId: 'br-dhaka',
        branchName: 'Dhaka Branch',
      },
      {
        id: 'usr-mgr-3',
        username: 'manager.tbg',
        email: 'manager@turkeybangla.example',
        mobile: '01700-000003',
        fullName: 'Sadia Sultana',
        role: 'Manager',
        branchId: 'br-gazipur',
        branchName: 'Gazipur Factory Hub',
      },
      {
        id: 'usr-dlv-4',
        username: 'delivery.mgr',
        email: 'dispatch@turkeybangla.example',
        mobile: '01700-000004',
        fullName: 'Arifur Rahman',
        role: 'Delivery Manager',
        branchId: 'br-dhaka',
        branchName: 'Dhaka Branch',
      },
      {
        id: 'usr-acc-5',
        username: 'accounts.tbg',
        email: 'accounts@turkeybangla.example',
        mobile: '01700-000005',
        fullName: 'Nadia Karim',
        role: 'Accounts Officer',
        branchId: 'br-dhaka',
        branchName: 'Dhaka Branch',
      },
      {
        id: 'usr-rdr-6',
        username: 'rider.kamrul',
        email: 'kamrul.rider@turkeybangla.example',
        mobile: '01711-000101',
        fullName: 'Kamrul Hasan',
        role: 'Delivery Person',
        branchId: 'br-dhaka',
        branchName: 'Dhaka Branch',
      },
    ];

    for (const acc of roleAccounts) {
      const cred = hashPassword(password);
      newUsers.push({
        ...acc,
        active: true,
        biometricEnrolled: false,
        passwordHash: cred.hash,
        passwordSalt: cred.salt,
      });
    }
  }

  db.users = newUsers;
  db.bootstrapped = true;
  db.loginActivity.unshift({
    id: `lgn-${Date.now()}`,
    username: superAdmin.username,
    role: superAdmin.role,
    deviceLabel: String(body.deviceLabel || 'Android / Web Terminal').slice(0, 60),
    status: 'Success',
    timestamp: now,
  });
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    action: 'WORKSPACE_BOOTSTRAP',
    entityType: 'Auth',
    entityId: superAdmin.id,
    actorName: superAdmin.fullName,
    actorRole: superAdmin.role,
    branchName: superAdmin.branchName,
    details: `Initial Super Admin (${superAdmin.username}) claimed workspace access.`,
    timestamp: now,
  });
  saveDb(db);

  const safeUser = {
    id: superAdmin.id,
    username: superAdmin.username,
    email: superAdmin.email,
    mobile: superAdmin.mobile,
    fullName: superAdmin.fullName,
    role: superAdmin.role,
    branchId: superAdmin.branchId,
    branchName: superAdmin.branchName,
    active: superAdmin.active,
    biometricEnrolled: superAdmin.biometricEnrolled,
    lastLoginAt: superAdmin.lastLoginAt,
  };

  return NextResponse.json({
    user: safeUser,
    accessToken: signToken(safeUser, 'access', 900),
    refreshToken: signToken(safeUser, 'refresh', 604800),
    staffAccounts: newUsers.map((u) => ({
      username: u.username,
      role: u.role,
      fullName: u.fullName,
      branchName: u.branchName,
    })),
  });
}
