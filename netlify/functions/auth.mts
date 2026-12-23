import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import {
  buildClearCookieHeader,
  buildSessionCookieHeader,
  createAuthHandoffToken,
  createSession,
  ensureCoreTables,
  getCurrentUser,
  hashPassword,
  hashSessionToken,
  jsonResponse,
  parseAllowedProtocolIds,
  revokeSession,
  verifyPassword,
} from "./_lib/auth.mts";

function getLoginCorsHeaders(req: Request): Record<string, string> {
  const origin = (req.headers.get("origin") || "").trim();
  if (!origin) return {};
  const allowedExact = new Set([
    "https://cadenceclinical.com",
    "https://www.cadenceclinical.com",
    "https://cadence-clinical.netlify.app",
    "null",
  ]);
  const isAllowed =
    allowedExact.has(origin) ||
    /^https:\/\/[a-z0-9-]+--cadence-clinical\.netlify\.app$/i.test(origin) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (!isAllowed) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function verifySuiteSsoToken(rawToken: string): Record<string, unknown> | null {
  const parts = (rawToken || "").split(".");
  if (parts.length !== 2) return null;
  const [bodyB64, sig] = parts;
  const secret = (Netlify.env.get("CADENCE_SSO_SECRET") || "").trim() || "cadence-clinical-suite-sso-key-2026";
  const expectedSig = crypto.createHmac("sha256", secret).update(bodyB64).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8")) as Record<string, unknown>;
    if (Number(payload.exp || 0) < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function signPeerSsoToken(opts: {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  organization: string;
  isAdmin: boolean;
  isReadOnly?: boolean;
  studyCodes?: string[] | null;
}): string {
  const secret = (Netlify.env.get("CADENCE_SSO_SECRET") || "").trim() || "cadence-clinical-suite-sso-key-2026";
  const payload = {
    sub: opts.id,
    email: opts.email,
    firstName: opts.firstName,
    lastName: opts.lastName,
    organization: opts.organization || "Cadence Clinical",
    suiteRole: opts.isAdmin ? "super_admin" : (opts.isReadOnly ? "viewer" : "member"),
    modules: { source: true, protocol: true, compliance: true, manuals: true, select: true, activate: true, tmf: true },
    studyCodes: opts.isAdmin ? null : (opts.studyCodes && opts.studyCodes.length > 0 ? opts.studyCodes : null),
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 43200,
    nonce: crypto.randomBytes(8).toString("hex"),
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(bodyB64).digest("base64url");
  return `${bodyB64}.${sig}`;
}

async function verifyViaCadenceAdminLogin(email: string, password: string): Promise<{
  email: string;
  firstName: string;
  lastName: string;
  organization: string;
  suiteRole: string;
  studyCodes: string[] | null;
} | null> {
  try {
    const resp = await fetch("https://cadenceclinical-admin.netlify.app/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as Record<string, unknown>;
    const u = (data.user || {}) as Record<string, unknown>;
    const suiteRole = String(u.suiteRole || "member");
    const mods = (u.modules || {}) as Record<string, unknown>;
    if (suiteRole !== "super_admin" && !mods.protocol) return null;

    let studyCodes: string[] | null = null;
    const launchUrls = (data.launchUrls || {}) as Record<string, string>;
    if (launchUrls.protocol && suiteRole !== "super_admin") {
      try {
        const sso = new URL(launchUrls.protocol).searchParams.get("sso") || "";
        const claims = verifySuiteSsoToken(sso);
        if (claims && Array.isArray(claims.studyCodes)) {
          studyCodes = (claims.studyCodes as unknown[]).map((c) => String(c || "").trim()).filter(Boolean);
        }
      } catch { /* ignore */ }
    }
    return {
      email: String(u.email || email).trim().toLowerCase(),
      firstName: String(u.firstName || "User"),
      lastName: String(u.lastName || ""),
      organization: String(u.companyName || "Cadence Clinical"),
      suiteRole,
      studyCodes,
    };
  } catch {
    return null;
  }
}

export default async (req: Request, _context: Context) => {
  const url = new URL(req.url);
  const path = url.pathname;
  const corsHeaders = path === "/api/auth/login" ? getLoginCorsHeaders(req) : {};

  if (path === "/api/auth/login" && req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    await ensureCoreTables();
    const db = getDatabase();

    if (path === "/api/auth/me" && req.method === "GET") {
      const countRows = await db.sql`SELECT COUNT(*)::int AS cnt FROM users`;
      const totalUsers = Number((countRows[0] as Record<string, unknown>)?.cnt || 0);
      const user = totalUsers > 0 ? await getCurrentUser(req) : null;
      const peerSsoToken = user
        ? signPeerSsoToken({
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            organization: user.organization,
            isAdmin: user.role === "admin",
            isReadOnly: user.role === "read_only",
            studyCodes: user.allowedProtocolIds,
          })
        : "";
      return jsonResponse({
        user,
        peerSsoToken,
        needsSetup: totalUsers === 0,
        envStatus: {
          resendConfigured: Boolean((Netlify.env.get("RESEND_API_KEY") || "").trim()),
          aiConfigured: Boolean(Netlify.env.get("ANTHROPIC_API_KEY") || Netlify.env.get("ANTHROPIC_BASE_URL")),
        },
      });
    }

    if (path === "/api/auth/setup" && req.method === "POST") {
      const countRows = await db.sql`SELECT COUNT(*)::int AS cnt FROM users`;
      if (Number((countRows[0] as Record<string, unknown>)?.cnt || 0) > 0) {
        return jsonResponse({ error: "Initial admin account is already configured. Please sign in." }, 403);
      }
      const body = (await req.json()) as Record<string, string>;
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const firstName = String(body.firstName || "").trim();
      const lastName = String(body.lastName || "").trim();
      const organization = String(body.organization || "").trim();

      if (!email || !email.includes("@")) return jsonResponse({ error: "Valid email required." }, 400);
      if (password.length < 8) return jsonResponse({ error: "Password must be at least 8 characters." }, 400);
      if (!firstName || !lastName) return jsonResponse({ error: "First and last name required." }, 400);

      const id = "usr-" + crypto.randomUUID();
      await db.sql`
        INSERT INTO users (id, email, password_hash, first_name, last_name, role, organization, active, allowed_protocol_ids, last_login_at)
        VALUES (${id}, ${email}, ${hashPassword(password)}, ${firstName}, ${lastName}, ${"admin"}, ${organization}, ${true}, NULL, NOW())
      `;
      const token = await createSession(id);
      return jsonResponse(
        { user: { id, email, firstName, lastName, role: "admin", organization, active: true, allowedProtocolIds: null } },
        201,
        { "set-cookie": buildSessionCookieHeader(token, req) }
      );
    }

    if (path === "/api/auth/login" && req.method === "POST") {
      const corsHeaders = getLoginCorsHeaders(req);
      const body = (await req.json()) as Record<string, unknown>;
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const issueHandoff = Boolean(body.issueHandoff);

      if (!email || !password) return jsonResponse({ error: "Email and password required." }, 400, corsHeaders);
      const rows = await db.sql`
        SELECT id, email, password_hash, first_name, last_name, role, organization, active, allowed_protocol_ids
        FROM users WHERE LOWER(email) = ${email} LIMIT 1
      `;
      let r: Record<string, unknown> | null = rows && rows.length > 0 ? (rows[0] as Record<string, unknown>) : null;
      if (r && !r.active) return jsonResponse({ error: "This account has been deactivated." }, 403, corsHeaders);
      const localValid = Boolean(r && verifyPassword(password, String(r.password_hash || "")));
      if (!localValid) {
        const fed = await verifyViaCadenceAdminLogin(email, password);
        if (!fed) return jsonResponse({ error: "Invalid email or password." }, 401, corsHeaders);
        const desiredRole = fed.suiteRole === "super_admin" ? "admin" : (fed.suiteRole === "viewer" ? "read_only" : "protocol_lead");
        const allowedIds = desiredRole === "admin" ? null : (fed.studyCodes && fed.studyCodes.length > 0 ? fed.studyCodes : null);
        const allowedJson = allowedIds ? JSON.stringify(allowedIds) : null;
        const pwHash = hashPassword(password);
        if (r) {
          const eid = String(r.id);
          await db.sql`
            UPDATE users SET password_hash = ${pwHash}, first_name = ${fed.firstName}, last_name = ${fed.lastName},
            organization = ${fed.organization}, role = ${desiredRole}, allowed_protocol_ids = ${allowedJson}::jsonb,
            active = TRUE, last_login_at = NOW() WHERE id = ${eid}
          `;
          r = { id: eid, email: fed.email, first_name: fed.firstName, last_name: fed.lastName, role: desiredRole, organization: fed.organization, active: true, allowed_protocol_ids: allowedIds };
        } else {
          const nid = "usr-" + crypto.randomUUID();
          await db.sql`
            INSERT INTO users (id, email, password_hash, first_name, last_name, role, organization, active, allowed_protocol_ids, last_login_at)
            VALUES (${nid}, ${fed.email}, ${pwHash}, ${fed.firstName}, ${fed.lastName}, ${desiredRole}, ${fed.organization}, ${true}, ${allowedJson}::jsonb, NOW())
          `;
          r = { id: nid, email: fed.email, first_name: fed.firstName, last_name: fed.lastName, role: desiredRole, organization: fed.organization, active: true, allowed_protocol_ids: allowedIds };
        }
      }

      const userId = String(r.id);
      const role = String(r.role);
      await db.sql`UPDATE users SET last_login_at = NOW() WHERE id = ${userId}`;
      const userObj = {
        id: userId,
        email: String(r.email),
        firstName: String(r.first_name),
        lastName: String(r.last_name),
        role,
        organization: String(r.organization || ""),
        active: true,
        allowedProtocolIds: parseAllowedProtocolIds(role, r.allowed_protocol_ids),
      };
      const peerSsoToken = signPeerSsoToken({
        id: userId,
        email: userObj.email,
        firstName: userObj.firstName,
        lastName: userObj.lastName,
        organization: userObj.organization,
        isAdmin: role === "admin",
        isReadOnly: role === "read_only",
        studyCodes: userObj.allowedProtocolIds,
      });

      if (issueHandoff) {
        const handoffToken = await createAuthHandoffToken(userId);
        return jsonResponse({ handoffToken, user: userObj, peerSsoToken }, 200, corsHeaders);
      }
      const token = await createSession(userId);
      return jsonResponse({ user: userObj, peerSsoToken }, 200, { ...corsHeaders, "set-cookie": buildSessionCookieHeader(token, req) });
    }

    if (path === "/api/auth/logout" && req.method === "POST") {
      await revokeSession(req);
      return jsonResponse({ ok: true }, 200, { "set-cookie": buildClearCookieHeader(req) });
    }

    if (path === "/api/auth/invite" && req.method === "GET") {
      const token = (url.searchParams.get("token") || "").trim();
      if (!token) return jsonResponse({ error: "Missing invite token." }, 400);
      const rows = await db.sql`
        SELECT ui.invited_by, ui.expires_at, ui.used_at, u.email, u.first_name, u.last_name, u.role, u.organization, u.active
        FROM user_invites ui JOIN users u ON u.id = ui.user_id
        WHERE ui.token_hash = ${hashSessionToken(token)} LIMIT 1
      `;
      if (!rows || rows.length === 0) return jsonResponse({ error: "Invalid invitation link." }, 400);
      const r = rows[0] as Record<string, unknown>;
      if (r.used_at || new Date(String(r.expires_at)).getTime() <= Date.now()) {
        return jsonResponse({ error: "This invitation link has expired or already been used." }, 400);
      }
      if (!r.active) return jsonResponse({ error: "Account deactivated." }, 403);
      return jsonResponse({
        valid: true,
        invitedBy: String(r.invited_by || "Podium Protocol Administrator"),
        expiresAt: String(r.expires_at),
        user: {
          email: String(r.email),
          firstName: String(r.first_name),
          lastName: String(r.last_name),
          role: String(r.role),
          organization: String(r.organization || ""),
        },
      });
    }

    if (path === "/api/auth/accept-invite" && req.method === "POST") {
      const body = (await req.json()) as Record<string, string>;
      const token = String(body.token || "").trim();
      const password = String(body.password || "");
      if (!token || password.length < 8) return jsonResponse({ error: "Valid token and 8+ char password required." }, 400);
      const rows = await db.sql`
        SELECT ui.expires_at, ui.used_at, u.id, u.email, u.first_name, u.last_name, u.role, u.organization, u.active, u.allowed_protocol_ids
        FROM user_invites ui JOIN users u ON u.id = ui.user_id
        WHERE ui.token_hash = ${hashSessionToken(token)} LIMIT 1
      `;
      if (!rows || rows.length === 0) return jsonResponse({ error: "Invalid invitation link." }, 400);
      const r = rows[0] as Record<string, unknown>;
      if (r.used_at || new Date(String(r.expires_at)).getTime() <= Date.now() || !r.active) {
        return jsonResponse({ error: "Invitation link expired or already used." }, 400);
      }
      const userId = String(r.id);
      const role = String(r.role);
      await db.sql`UPDATE users SET password_hash = ${hashPassword(password)}, last_login_at = NOW() WHERE id = ${userId}`;
      await db.sql`UPDATE user_invites SET used_at = NOW() WHERE user_id = ${userId} AND used_at IS NULL`;
      const sessionToken = await createSession(userId);
      return jsonResponse(
        {
          user: {
            id: userId,
            email: String(r.email),
            firstName: String(r.first_name),
            lastName: String(r.last_name),
            role,
            organization: String(r.organization || ""),
            active: true,
            allowedProtocolIds: parseAllowedProtocolIds(role, r.allowed_protocol_ids),
          },
        },
        200,
        { "set-cookie": buildSessionCookieHeader(sessionToken, req) }
      );
    }

    if (path === "/api/auth/exchange-handoff" && req.method === "POST") {
      const body = (await req.json()) as Record<string, string>;
      const rawToken = String(body.token || "").trim();
      if (!rawToken) return jsonResponse({ error: "Missing handoff token." }, 400);
      const tokenHash = hashSessionToken(rawToken);
      const rows = await db.sql`
        SELECT h.expires_at, h.used_at, u.id, u.email, u.first_name, u.last_name, u.role, u.organization, u.active, u.allowed_protocol_ids
        FROM auth_handoffs h JOIN users u ON u.id = h.user_id
        WHERE h.token_hash = ${tokenHash} LIMIT 1
      `;
      if (!rows || rows.length === 0) return jsonResponse({ error: "Invalid handoff token." }, 401);
      const r = rows[0] as Record<string, unknown>;
      if (r.used_at || new Date(String(r.expires_at)).getTime() <= Date.now() || !r.active) {
        return jsonResponse({ error: "Handoff token expired." }, 401);
      }
      await db.sql`UPDATE auth_handoffs SET used_at = NOW() WHERE token_hash = ${tokenHash}`;
      const userId = String(r.id);
      const role = String(r.role);
      const sessionToken = await createSession(userId);
      return jsonResponse(
        {
          user: {
            id: userId,
            email: String(r.email),
            firstName: String(r.first_name),
            lastName: String(r.last_name),
            role,
            organization: String(r.organization || ""),
            active: true,
            allowedProtocolIds: parseAllowedProtocolIds(role, r.allowed_protocol_ids),
          },
        },
        200,
        { "set-cookie": buildSessionCookieHeader(sessionToken, req) }
      );
    }

    if (path === "/api/auth/sso-exchange" && req.method === "POST") {
      const body = (await req.json()) as Record<string, string>;
      const claims = verifySuiteSsoToken(String(body.ssoToken || "").trim());
      if (!claims) return jsonResponse({ error: "SSO session expired. Please sign in again." }, 401);

      const suiteRole = String(claims.suiteRole || "member");
      const mods = (claims.modules || {}) as Record<string, unknown>;
      if (suiteRole !== "super_admin" && !mods.protocol) {
        return jsonResponse({ error: "Podium Protocol is not enabled on your account." }, 403);
      }

      const email = String(claims.email || "").trim().toLowerCase();
      const firstName = String(claims.firstName || "User");
      const lastName = String(claims.lastName || "");
      const organization = String(claims.organization || "");
      const desiredRole = suiteRole === "super_admin" ? "admin" : "protocol_lead";
      const claimStudyCodes = Array.isArray(claims.studyCodes)
        ? (claims.studyCodes as unknown[]).map((c) => String(c || "").trim()).filter(Boolean)
        : null;

      const existing = await db.sql`SELECT id, role, allowed_protocol_ids FROM users WHERE LOWER(email) = ${email} LIMIT 1`;
      let userId = "";
      let finalRole = desiredRole;
      let allowedIds: string[] | null =
        desiredRole === "admin" ? null : (claimStudyCodes && claimStudyCodes.length > 0 ? claimStudyCodes : null);

      if (existing && existing.length > 0) {
        const er = existing[0] as Record<string, unknown>;
        userId = String(er.id);
        finalRole = suiteRole === "super_admin" ? "admin" : String(er.role || desiredRole);
        if (finalRole === "admin") allowedIds = null;
        else if (claimStudyCodes === null) allowedIds = parseAllowedProtocolIds(finalRole, er.allowed_protocol_ids);
        const allowedJson = allowedIds ? JSON.stringify(allowedIds) : null;
        await db.sql`
          UPDATE users
          SET first_name = ${firstName}, last_name = ${lastName}, organization = ${organization},
              role = ${finalRole}, allowed_protocol_ids = ${allowedJson}::jsonb, active = TRUE, last_login_at = NOW()
          WHERE id = ${userId}
        `;
      } else {
        userId = "usr-" + crypto.randomUUID();
        const allowedJson = allowedIds ? JSON.stringify(allowedIds) : null;
        await db.sql`
          INSERT INTO users (id, email, password_hash, first_name, last_name, role, organization, active, allowed_protocol_ids, last_login_at)
          VALUES (${userId}, ${email}, ${hashPassword(crypto.randomBytes(20).toString("base64url"))}, ${firstName}, ${lastName}, ${finalRole}, ${organization}, ${true}, ${allowedJson}::jsonb, NOW())
        `;
      }

      const sessionToken = await createSession(userId);
      const peerSsoToken = signPeerSsoToken({
        id: userId,
        email,
        firstName,
        lastName,
        organization,
        isAdmin: finalRole === "admin",
        isReadOnly: finalRole === "read_only",
        studyCodes: allowedIds,
      });
      return jsonResponse(
        {
          user: { id: userId, email, firstName, lastName, role: finalRole, organization, active: true, allowedProtocolIds: allowedIds },
          peerSsoToken,
        },
        200,
        { "set-cookie": buildSessionCookieHeader(sessionToken, req) }
      );
    }

    if (path === "/api/auth/sync-local-profile" && req.method === "POST") {
      const user = await getCurrentUser(req);
      if (!user) return jsonResponse({ error: "Unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as Record<string, string>;
      const firstName = String(b.firstName || "").trim();
      const lastName = String(b.lastName || "").trim();
      const newPassword = String(b.newPassword || "");
      if (firstName && lastName) {
        await db.sql`UPDATE users SET first_name = ${firstName}, last_name = ${lastName} WHERE id = ${user.id}`;
      }
      if (newPassword && newPassword.length >= 8) {
        await db.sql`UPDATE users SET password_hash = ${hashPassword(newPassword)} WHERE id = ${user.id}`;
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Server error" }, 500, corsHeaders);
  }
};

export const config: Config = {
  path: [
    "/api/auth/me",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/setup",
    "/api/auth/invite",
    "/api/auth/accept-invite",
    "/api/auth/exchange-handoff",
    "/api/auth/sso-exchange",
    "/api/auth/sync-local-profile",
  ],
};
