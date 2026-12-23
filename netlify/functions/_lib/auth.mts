import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";

export type UserRole = "admin" | "protocol_lead" | "read_only";

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  organization: string;
  active: boolean;
  allowedProtocolIds: string[] | null;
  createdAt?: string;
  lastLoginAt?: string | null;
}

const SESSION_COOKIE = "pp_session";
const SESSION_DAYS = 14;
export const INVITE_EXPIRY_DAYS = 7;

let _schemaChecked = false;

export async function ensureCoreTables(): Promise<void> {
  if (_schemaChecked) return;
  try {
    const db = getDatabase();
    await db.sql`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        role TEXT NOT NULL,
        organization TEXT NOT NULL DEFAULT '',
        active BOOLEAN NOT NULL DEFAULT TRUE,
        allowed_protocol_ids JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_login_at TIMESTAMPTZ
      )
    `;
    await db.sql`
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await db.sql`
      CREATE TABLE IF NOT EXISTS user_invites (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        invited_by TEXT NOT NULL DEFAULT '',
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await db.sql`
      CREATE TABLE IF NOT EXISTS auth_handoffs (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await db.sql`
      CREATE TABLE IF NOT EXISTS protocols (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        data JSONB NOT NULL,
        updated_by TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    _schemaChecked = true;
  } catch (err) {
    console.warn("ensureCoreTables warning:", err);
  }
}

export function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = String(storedHash || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function parseCookie(req: Request, name: string): string {
  const cookieHeader = req.headers.get("cookie") || "";
  for (const pair of cookieHeader.split(";")) {
    const idx = pair.indexOf("=");
    if (idx < 0) continue;
    if (pair.slice(0, idx).trim() === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return "";
}

export function buildSessionCookieHeader(token: string, req: Request): string {
  const isHttps = req.url.startsWith("https://") || req.headers.get("x-forwarded-proto") === "https";
  const maxAge = SESSION_DAYS * 86400;
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps ? "; Secure" : ""}`;
}

export function buildClearCookieHeader(req: Request): string {
  const isHttps = req.url.startsWith("https://") || req.headers.get("x-forwarded-proto") === "https";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? "; Secure" : ""}`;
}

export function normalizeProtocolIdList(raw: unknown): string[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try { arr = JSON.parse(raw); } catch { arr = []; }
  }
  if (!Array.isArray(arr)) return [];
  return Array.from(new Set(arr.map((x) => String(x || "").trim()).filter(Boolean)));
}

export function parseAllowedProtocolIds(role: string, raw: unknown): string[] | null {
  if (role === "admin") return null;
  if (raw === null || raw === undefined) return null;
  return normalizeProtocolIdList(raw);
}

export async function createSession(userId: string): Promise<string> {
  await ensureCoreTables();
  const db = getDatabase();
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString();
  await db.sql`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${tokenHash}, ${userId}, ${expiresAt})
  `;
  return token;
}

export async function revokeSession(req: Request): Promise<void> {
  const token = parseCookie(req, SESSION_COOKIE);
  if (!token) return;
  const db = getDatabase();
  await db.sql`DELETE FROM sessions WHERE token_hash = ${hashSessionToken(token)}`;
}

export async function createUserInviteToken(userId: string, invitedBy: string): Promise<{ token: string; expiresAt: string }> {
  await ensureCoreTables();
  const db = getDatabase();
  await db.sql`UPDATE user_invites SET used_at = NOW() WHERE user_id = ${userId} AND used_at IS NULL`;
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + INVITE_EXPIRY_DAYS * 86400 * 1000).toISOString();
  await db.sql`
    INSERT INTO user_invites (token_hash, user_id, invited_by, expires_at)
    VALUES (${tokenHash}, ${userId}, ${invitedBy}, ${expiresAt})
  `;
  return { token, expiresAt };
}

export async function createAuthHandoffToken(userId: string): Promise<string> {
  await ensureCoreTables();
  const db = getDatabase();
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + 90 * 1000).toISOString();
  await db.sql`DELETE FROM auth_handoffs WHERE expires_at < NOW()`;
  await db.sql`
    INSERT INTO auth_handoffs (token_hash, user_id, expires_at)
    VALUES (${tokenHash}, ${userId}, ${expiresAt})
  `;
  return token;
}

export async function getCurrentUser(req: Request): Promise<AuthUser | null> {
  const token = parseCookie(req, SESSION_COOKIE);
  if (!token) return null;
  await ensureCoreTables();
  const db = getDatabase();
  const rows = await db.sql`
    SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.organization, u.active,
           u.allowed_protocol_ids, u.created_at, u.last_login_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashSessionToken(token)}
      AND s.expires_at > NOW()
      AND u.active = TRUE
    LIMIT 1
  `;
  if (!rows || rows.length === 0) return null;
  const r = rows[0] as Record<string, unknown>;
  const role = r.role as UserRole;
  return {
    id: String(r.id),
    email: String(r.email),
    firstName: String(r.first_name),
    lastName: String(r.last_name),
    role,
    organization: String(r.organization || ""),
    active: Boolean(r.active),
    allowedProtocolIds: parseAllowedProtocolIds(role, r.allowed_protocol_ids),
    createdAt: r.created_at ? String(r.created_at) : undefined,
    lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
  };
}

export function isValidRole(role: unknown): role is UserRole {
  return role === "admin" || role === "protocol_lead" || role === "read_only";
}

export function canEditProtocols(user: AuthUser | null): boolean {
  return Boolean(user && (user.role === "admin" || user.role === "protocol_lead"));
}

export function isAdmin(user: AuthUser | null): boolean {
  return Boolean(user && user.role === "admin");
}

export function canAccessProtocol(user: AuthUser | null, protocolId: string, protocolCode = ""): boolean {
  if (!user || (!protocolId && !protocolCode)) return false;
  if (user.role === "admin" || user.allowedProtocolIds === null) return true;
  const up = user.allowedProtocolIds.map((x) => String(x || "").trim().toUpperCase());
  const idUp = String(protocolId || "").trim().toUpperCase();
  const codeUp = String(protocolCode || "").trim().toUpperCase();
  if (idUp && up.includes(idUp)) return true;
  if (codeUp && up.includes(codeUp)) return true;
  if (idUp.startsWith("PROTO-") && up.includes(idUp.slice(6))) return true;
  return false;
}

export function filterPermittedProtocols<T extends Record<string, unknown>>(user: AuthUser | null, list: T[]): T[] {
  if (!user) return [];
  if (user.role === "admin" || user.allowedProtocolIds === null) return list;
  return list.filter((p) => canAccessProtocol(user, String(p.id || ""), String(p.code || "")));
}
