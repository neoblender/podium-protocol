import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import {
  canAccessProtocol,
  canEditProtocols,
  ensureCoreTables,
  filterPermittedProtocols,
  getCurrentUser,
  jsonResponse,
} from "./_lib/auth.mts";
import { sendDecisionNudgeEmail } from "./_lib/notify.mts";

export default async (req: Request, context: Context) => {
  const user = await getCurrentUser(req);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  await ensureCoreTables();
  const db = getDatabase();
  const url = new URL(req.url);
  const protocolId = context.params?.id || "";
  const isNudgeRoute = url.pathname.endsWith("/nudge") && Boolean(protocolId);

  async function grantCreatedProtocolToLead(newId: string) {
    if (user && user.role !== "admin" && Array.isArray(user.allowedProtocolIds)) {
      if (!user.allowedProtocolIds.includes(newId)) {
        const updated = [...user.allowedProtocolIds, newId];
        user.allowedProtocolIds = updated;
        await db.sql`UPDATE users SET allowed_protocol_ids = ${JSON.stringify(updated)}::jsonb WHERE id = ${user.id}`;
      }
    }
  }

  try {
    if (req.method === "GET" && !protocolId) {
      const rows = await db.sql`SELECT id, code, data, updated_by, updated_at FROM protocols ORDER BY updated_at ASC`;
      const all = (rows as Record<string, unknown>[]).map((r) =>
        (typeof r.data === "string" ? JSON.parse(r.data) : r.data) as Record<string, unknown>
      );
      return jsonResponse({ protocols: filterPermittedProtocols(user, all) });
    }

    if (!canEditProtocols(user)) {
      return jsonResponse({ error: "Forbidden — Read-Only users cannot modify protocols." }, 403);
    }

    if (req.method === "POST" && isNudgeRoute) {
      if (!canAccessProtocol(user, protocolId)) {
        return jsonResponse({ error: "Forbidden — No access to this protocol." }, 403);
      }
      const body = (await req.json()) as Record<string, string>;
      const appOrigin = (context.site?.url || url.origin).replace(/\/$/, "");
      const senderName = `${user.firstName} ${user.lastName}`.trim() || user.email;
      const delivery = await sendDecisionNudgeEmail({
        recipientEmail: String(body.recipientEmail || "").trim(),
        recipientName: String(body.recipientName || "Owner").trim(),
        senderName,
        protocolCode: String(body.protocolCode || "PROTOCOL"),
        protocolTitle: String(body.protocolTitle || ""),
        decisionTitle: String(body.decisionTitle || "Open Protocol Decision"),
        dueDate: String(body.dueDate || ""),
        aiRecommendation: String(body.aiRecommendation || ""),
        appUrl: `${appOrigin}/?protocol=${encodeURIComponent(protocolId)}`,
      });
      return jsonResponse({ ok: true, delivery });
    }

    if (req.method === "POST" && !protocolId) {
      const insertOnly = url.searchParams.get("insertOnly") === "1";
      const body = (await req.json()) as Record<string, unknown>;
      const list = Array.isArray(body.protocols) ? body.protocols : (body.protocol ? [body.protocol] : []);
      if (list.length === 0) return jsonResponse({ error: "Protocol payload required." }, 400);

      for (const p of list as Record<string, unknown>[]) {
        const id = String(p.id || "");
        const code = String(p.code || "PROTO");
        if (!id) continue;
        if (insertOnly) {
          await db.sql`
            INSERT INTO protocols (id, code, data, updated_by, updated_at)
            VALUES (${id}, ${code}, ${JSON.stringify(p)}::jsonb, ${user.email}, NOW())
            ON CONFLICT (id) DO NOTHING
          `;
          continue;
        }
        const ex = await db.sql`SELECT id FROM protocols WHERE id = ${id} LIMIT 1`;
        const exists = Boolean(ex && ex.length > 0);
        if (exists && !canAccessProtocol(user, id, code)) {
          return jsonResponse({ error: "Forbidden — No access to this protocol." }, 403);
        }
        await db.sql`
          INSERT INTO protocols (id, code, data, updated_by, updated_at)
          VALUES (${id}, ${code}, ${JSON.stringify(p)}::jsonb, ${user.email}, NOW())
          ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = NOW()
        `;
        if (!exists) await grantCreatedProtocolToLead(id);
      }
      return jsonResponse({ ok: true, count: list.length }, 201);
    }

    if (req.method === "PUT" && protocolId) {
      const p = (await req.json()) as Record<string, unknown>;
      p.id = protocolId;
      const code = String(p.code || "PROTO");
      const ex = await db.sql`SELECT id FROM protocols WHERE id = ${protocolId} LIMIT 1`;
      const exists = Boolean(ex && ex.length > 0);
      if (exists && !canAccessProtocol(user, protocolId, code)) {
        return jsonResponse({ error: "Forbidden — No access to this protocol." }, 403);
      }
      await db.sql`
        INSERT INTO protocols (id, code, data, updated_by, updated_at)
        VALUES (${protocolId}, ${code}, ${JSON.stringify(p)}::jsonb, ${user.email}, NOW())
        ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = NOW()
      `;
      if (!exists) await grantCreatedProtocolToLead(protocolId);
      return jsonResponse({ ok: true, id: protocolId });
    }

    if (req.method === "DELETE" && protocolId) {
      if (!canAccessProtocol(user, protocolId)) {
        return jsonResponse({ error: "Forbidden — No access to delete this protocol." }, 403);
      }
      await db.sql`DELETE FROM protocols WHERE id = ${protocolId}`;
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Server error" }, 500);
  }
};

export const config: Config = {
  path: ["/api/protocols", "/api/protocols/:id", "/api/protocols/:id/nudge"],
};
