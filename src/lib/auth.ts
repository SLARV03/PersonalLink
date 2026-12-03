import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { sessions, settings } from "@/db/schema";

export const SESSION_COOKIE = "pl_session";
const REMEMBER_DAYS = 30;
const ONE_TIME_HOURS = 12;
const MAX_FAILED_ATTEMPTS = 10;
const LOCKOUT_MINUTES = 15;
const BCRYPT_COST = 12;
export const MIN_PASSWORD_LENGTH = 6;

const DAY_MS = 24 * 60 * 60 * 1000;

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function requireSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET is missing or too short (use at least 32 random characters).");
  }
  return secret;
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

let syncedAdminFingerprint: string | null = null;

/**
 * If ADMIN_SET_PASSWORD is set and differs from the last value applied,
 * it replaces the stored password and signs out every device.
 * This is how the first password is created and how the admin resets it.
 */
export async function syncAdminPassword() {
  const adminPassword = process.env.ADMIN_SET_PASSWORD;
  if (!adminPassword) return;
  const fingerprint = createHmac("sha256", requireSecret()).update(adminPassword).digest("hex");
  if (syncedAdminFingerprint === fingerprint) return;

  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  if (row && row.adminPasswordFingerprint === fingerprint) {
    syncedAdminFingerprint = fingerprint;
    return;
  }

  const passwordHash = await hashPassword(adminPassword);
  await db
    .insert(settings)
    .values({ id: 1, passwordHash, adminPasswordFingerprint: fingerprint })
    .onConflictDoUpdate({
      target: settings.id,
      set: {
        passwordHash,
        adminPasswordFingerprint: fingerprint,
        passwordChangedAt: new Date(),
        failedAttempts: 0,
        lockedUntil: null,
      },
    });
  await db.delete(sessions);
  syncedAdminFingerprint = fingerprint;
}

export type LoginResult =
  | { ok: true }
  | { ok: false; error: string };

export async function attemptLogin(password: string, remember: boolean): Promise<LoginResult> {
  await syncAdminPassword();

  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  if (!row) {
    return { ok: false, error: "This site isn't set up yet. The admin needs to set ADMIN_SET_PASSWORD." };
  }

  const now = new Date();
  if (row.lockedUntil && row.lockedUntil > now) {
    const mins = Math.ceil((row.lockedUntil.getTime() - now.getTime()) / 60000);
    return { ok: false, error: `Too many wrong attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.` };
  }

  const valid = await verifyPassword(password, row.passwordHash);
  if (!valid) {
    const failed = row.failedAttempts + 1;
    const lock = failed >= MAX_FAILED_ATTEMPTS;
    await db
      .update(settings)
      .set({
        failedAttempts: lock ? 0 : failed,
        lockedUntil: lock ? new Date(now.getTime() + LOCKOUT_MINUTES * 60000) : null,
      })
      .where(eq(settings.id, 1));
    // Small delay slows down guessing.
    await new Promise((r) => setTimeout(r, 1000));
    return {
      ok: false,
      error: lock
        ? `Too many wrong attempts. Try again in ${LOCKOUT_MINUTES} minutes.`
        : "Wrong password.",
    };
  }

  if (row.failedAttempts !== 0 || row.lockedUntil) {
    await db.update(settings).set({ failedAttempts: 0, lockedUntil: null }).where(eq(settings.id, 1));
  }

  await createSession(remember);
  return { ok: true };
}

async function createSession(remember: boolean) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + (remember ? REMEMBER_DAYS * DAY_MS : ONE_TIME_HOURS * 60 * 60 * 1000));
  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;

  await db.insert(sessions).values({ tokenHash: sha256(token), remember, expiresAt, userAgent });
  // Opportunistic cleanup of expired sessions.
  await db.delete(sessions).where(sql`${sessions.expiresAt} < now()`);

  await setSessionCookie(token, remember ? expiresAt : undefined);
}

async function setSessionCookie(token: string, expires?: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(expires ? { expires } : {}), // no expiry => cookie ends when the browser closes
  });
}

export type Session = typeof sessions.$inferSelect;

/** Returns the current session, or null. Safe to call from server components. */
export async function getSession(): Promise<Session | null> {
  await syncAdminPassword();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())));
  return row ?? null;
}

/** For pages: redirects to /login when not signed in. */
export async function requirePageSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** For server actions and API routes: throws when not signed in. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) throw new Error("Not signed in.");
  return session;
}

/** Extends "remember this device" sessions (sliding 30 days). Call from a server action. */
export async function touchSession() {
  const session = await getSession();
  if (!session) return { ok: false as const };
  const age = Date.now() - session.lastSeenAt.getTime();
  if (age < 12 * 60 * 60 * 1000) return { ok: true as const };

  const expiresAt = session.remember ? new Date(Date.now() + REMEMBER_DAYS * DAY_MS) : session.expiresAt;
  await db.update(sessions).set({ lastSeenAt: new Date(), expiresAt }).where(eq(sessions.id, session.id));
  if (session.remember) {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (token) await setSessionCookie(token, expiresAt);
  }
  return { ok: true as const };
}

export async function logoutCurrent() {
  const session = await getSession();
  if (session) await db.delete(sessions).where(eq(sessions.id, session.id));
  (await cookies()).delete(SESSION_COOKIE);
}

export async function logoutOthers(current: Session) {
  await db.delete(sessions).where(ne(sessions.id, current.id));
}

export async function changePassword(current: Session, currentPassword: string, newPassword: string) {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  if (!row) return { ok: false as const, error: "Site is not set up." };
  if (!(await verifyPassword(currentPassword, row.passwordHash))) {
    await new Promise((r) => setTimeout(r, 1000));
    return { ok: false as const, error: "Current password is incorrect." };
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return { ok: false as const, error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  await db
    .update(settings)
    .set({ passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date() })
    .where(eq(settings.id, 1));
  await logoutOthers(current);
  return { ok: true as const };
}

export async function listSessions() {
  return db.select().from(sessions).where(gt(sessions.expiresAt, new Date())).orderBy(sessions.lastSeenAt);
}
