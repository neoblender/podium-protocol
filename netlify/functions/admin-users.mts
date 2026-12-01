import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import crypto from "node:crypto";
import {
  createUserInviteToken,
  ensureCoreTables,
  getCurrentUser,
  hashPassword,
  INVITE_EXPIRY_DAYS,
  isAdmin,
  isValidRole,
  jsonResponse,
  normalizeProtocolIdList,
  parseAllowedProtocolIds,
} from "./_lib/auth.mts";
import { sendInviteEmail } from "./_lib/notify.mts";

function roleDisplay(role: string): string {
  if (role === "admin") return "Administrator";
  if (role === "protocol_lead") return "Protocol Lead";
  return "Read-Only Reviewer";
}

export default async (req: Request, context: Context) => {
  const user = await getCurrentUser(req);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);
  if (!isAdmin(user)) return jsonResponse({ error: "Forbidden — Admin access required." }, 403);

  await ensureCoreTables();
  const db = getDatabase();
  const url = new URL(req.url);
  const targetId = context.params?.id || "";
  const isInviteRoute = url.pathname.endsWith("/invite") && Boolean(targetId);

  async function resolveProtocolLabels(ids: string[] | null): Promise<string[]> {
    if (!ids || ids.length === 0) return [];
    const set = new Set(ids);
    const rows = await db.sql`SELECT id, code, data FROM protocols ORDER BY updated_at ASC`;
    const out: string[] = [];
    for (const r of rows as Record<string, unknown>[]) {
      if (!set.has(String(r.id))) continue;
      const d = (typeof r.data === "string" ? JSON.parse(r.data) : r.data) as Record<string, unknown>;
      const code = String(d?.code || r.code);
      const sponsor = String(d?.sponsor || "").trim();
      out.push(sponsor ? `${code} — Sponsor: ${sponsor}` : code);
    }
    return out;
  }

  try {
    if (req.method === "GET" && !targetId) {
      const rows = await db.sql`
        SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.organization, u.active,
               u.allowed_protocol_ids, u.created_at, u.last_login_at,
               EXISTS (SELECT 1 FROM user_invites ui WHERE ui.user_id = u.id AND ui.used_at IS NULL AND ui.expires_at > NOW()) AS invite_pending
        FROM users u ORDER BY u.created_at ASC
      `;
      const users = (rows as Record<string, unknown>[]).map((r) => {
        const role = String(r.role);
        return {
          id: String(r.id),
          email: String(r.email),
          firstName: String(r.first_name),
          lastName: String(r.last_name),
          role,
          organization: String(r.organization || ""),
          active: Boolean(r.active),
          allowedProtocolIds: parseAllowedProtocolIds(role, r.allowed_protocol_ids),
          invitePending: Boolean(r.invite_pending),
          createdAt: r.created_at ? String(r.created_at) : null,
          lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
        };
      });
      return jsonResponse({
        users,
        envStatus: {
          resendConfigured: Boolean((Netlify.env.get("RESEND_API_KEY") || "").trim()),
          fromEmail: (Netlify.env.get("RESEND_FROM_EMAIL") || "").trim() || "onboarding@cadenceclinical.com",
        },
      });
    }

    if (req.method === "POST" && isInviteRoute) {
      const rows = await db.sql`SELECT id, email, first_name, last_name, role, organization, active, allowed_protocol_ids FROM users WHERE id = ${targetId} LIMIT 1`;
      if (!rows || rows.length === 0) return jsonResponse({ error: "User not found." }, 404);
      const r = rows[0] as Record<string, unknown>;
      const inviterName = `${user.firstName} ${user.lastName}`.trim() || user.email;
      const { token, expiresAt } = await createUserInviteToken(targetId, inviterName);
      const appOrigin = (context.site?.url || url.origin).replace(/\/$/, "");
      const inviteUrl = `${appOrigin}/?invite=${encodeURIComponent(token)}`;
      const role = String(r.role);
      const allowed = parseAllowedProtocolIds(role, r.allowed_protocol_ids);
      const inviteDelivery = await sendInviteEmail({
        recipientEmail: String(r.email),
        recipientFirstName: String(r.first_name),
        recipientLastName: String(r.last_name),
        roleLabel: roleDisplay(role),
        organization: String(r.organization || ""),
        inviterName,
        inviteUrl,
        assignedLabels: await resolveProtocolLabels(allowed),
        isAdminRole: role === "admin",
        expiresDays: INVITE_EXPIRY_DAYS,
      });
      return jsonResponse({ ok: true, inviteUrl, inviteExpiresAt: expiresAt, inviteDelivery });
    }

    if (req.method === "POST" && !targetId) {
      const body = (await req.json()) as Record<string, unknown>;
      const email = String(body.email || "").trim().toLowerCase();
      const firstName = String(body.firstName || "").trim();
      const lastName = String(body.lastName || "").trim();
      const role = body.role;
      const organization = String(body.organization || "").trim();
      const manualPassword = String(body.password || "");
      const sendInvite = body.sendInvite !== undefined ? Boolean(body.sendInvite) : !manualPassword;

      if (!email || !email.includes("@") || !firstName || !lastName || !isValidRole(role)) {
        return jsonResponse({ error: "Name, valid email, and valid role are required." }, 400);
      }
      if (!sendInvite && manualPassword.length < 8) {
        return jsonResponse({ error: "Manual password must be 8+ characters." }, 400);
      }
      const existing = await db.sql`SELECT id FROM users WHERE LOWER(email) = ${email} LIMIT 1`;
      if (existing && existing.length > 0) return jsonResponse({ error: "User email already exists." }, 409);

      const allowedProtocolIds = role === "admin" ? null : normalizeProtocolIdList(body.allowedProtocolIds);
      const id = "usr-" + crypto.randomUUID();
      const pwHash = hashPassword(sendInvite ? crypto.randomBytes(36).toString("base64url") : manualPassword);

      if (allowedProtocolIds === null) {
        await db.sql`INSERT INTO users (id, email, password_hash, first_name, last_name, role, organization, active, allowed_protocol_ids) VALUES (${id}, ${email}, ${pwHash}, ${firstName}, ${lastName}, ${role}, ${organization}, ${true}, NULL)`;
      } else {
        await db.sql`INSERT INTO users (id, email, password_hash, first_name, last_name, role, organization, active, allowed_protocol_ids) VALUES (${id}, ${email}, ${pwHash}, ${firstName}, ${lastName}, ${role}, ${organization}, ${true}, ${JSON.stringify(allowedProtocolIds)}::jsonb)`;
      }

      let inviteUrl: string | null = null;
      let inviteExpiresAt: string | null = null;
      let inviteDelivery: unknown = null;
      if (sendInvite) {
        const inviterName = `${user.firstName} ${user.lastName}`.trim() || user.email;
        const created = await createUserInviteToken(id, inviterName);
        const appOrigin = (context.site?.url || url.origin).replace(/\/$/, "");
        inviteUrl = `${appOrigin}/?invite=${encodeURIComponent(created.token)}`;
        inviteExpiresAt = created.expiresAt;
        inviteDelivery = await sendInviteEmail({
          recipientEmail: email,
          recipientFirstName: firstName,
          recipientLastName: lastName,
          roleLabel: roleDisplay(role),
          organization,
          inviterName,
          inviteUrl,
          assignedLabels: await resolveProtocolLabels(allowedProtocolIds),
          isAdminRole: role === "admin",
          expiresDays: INVITE_EXPIRY_DAYS,
        });
      }

      return jsonResponse({
        user: { id, email, firstName, lastName, role, organization, active: true, allowedProtocolIds, invitePending: sendInvite, createdAt: new Date().toISOString(), lastLoginAt: null },
        inviteUrl,
        inviteExpiresAt,
        inviteDelivery,
      }, 201);
    }

    if (req.method === "PATCH" && targetId) {
      const body = (await req.json()) as Record<string, unknown>;
      if (body.role !== undefined && isValidRole(body.role)) {
        await db.sql`UPDATE users SET role = ${body.role} WHERE id = ${targetId}`;
      }
      if (body.active !== undefined) {
        await db.sql`UPDATE users SET active = ${Boolean(body.active)} WHERE id = ${targetId}`;
      }
      if (body.allowedProtocolIds !== undefined) {
        if (body.allowedProtocolIds === null) {
          await db.sql`UPDATE users SET allowed_protocol_ids = NULL WHERE id = ${targetId}`;
        } else {
          await db.sql`UPDATE users SET allowed_protocol_ids = ${JSON.stringify(normalizeProtocolIdList(body.allowedProtocolIds))}::jsonb WHERE id = ${targetId}`;
        }
      }
      return jsonResponse({ ok: true });
    }

    if (req.method === "DELETE" && targetId) {
      if (targetId === user.id) return jsonResponse({ error: "Cannot delete your own account." }, 400);
      await db.sql`DELETE FROM users WHERE id = ${targetId}`;
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Server error" }, 500);
  }
};

export const config: Config = {
  path: ["/api/admin/users", "/api/admin/users/:id", "/api/admin/users/:id/invite"],
};
