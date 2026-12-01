// Outbound Email Dispatcher for Podium Protocol (Cadence Clinical)
// Sends secure user invitations & Decision Owner deadline nudges via Resend.

export interface InviteEmailPayload {
  recipientEmail: string;
  recipientFirstName: string;
  recipientLastName: string;
  roleLabel: string;
  organization?: string;
  inviterName: string;
  inviteUrl: string;
  assignedLabels: string[];
  isAdminRole: boolean;
  expiresDays: number;
}

export interface DecisionNudgePayload {
  recipientEmail: string;
  recipientName: string;
  senderName: string;
  protocolCode: string;
  protocolTitle: string;
  decisionTitle: string;
  dueDate: string;
  aiRecommendation: string;
  appUrl: string;
}

function escHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendInviteEmail(payload: InviteEmailPayload) {
  const resendKey = (Netlify.env.get("RESEND_API_KEY") || "").trim();
  const fromEmail = (Netlify.env.get("RESEND_FROM_EMAIL") || "").trim() || "Podium Protocol — Cadence Clinical <onboarding@cadenceclinical.com>";
  if (!payload.recipientEmail || !payload.recipientEmail.includes("@")) {
    return { attempted: false, sent: false, skippedReason: "Invalid email" };
  }
  if (!resendKey) {
    return { attempted: false, sent: false, skippedReason: "RESEND_API_KEY not configured in Netlify" };
  }

  let origin = "";
  try { origin = new URL(payload.inviteUrl).origin; } catch { origin = ""; }
  const logoUrl = origin ? `${origin}/icons/cadence-logo-dark.png` : "";
  const fullName = `${payload.recipientFirstName || ""} ${payload.recipientLastName || ""}`.trim() || payload.recipientEmail;

  const scopeHtml = payload.isAdminRole
    ? `<div style="margin-top:12px;padding:10px 14px;background:#eefbf7;border:1px solid #a7ebda;border-radius:8px;font-size:13px;color:#127864;"><strong>Protocol Access:</strong> All Protocols (Administrator)</div>`
    : payload.assignedLabels.length > 0
      ? `<div style="margin-top:12px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#475569;margin-bottom:6px;">Assigned Protocol Access (${payload.assignedLabels.length})</div>
          <ul style="margin:0;padding-left:18px;font-size:13px;color:#0F1B2D;line-height:1.6;">
            ${payload.assignedLabels.map((l) => `<li>${escHtml(l)}</li>`).join("")}
          </ul>
        </div>`
      : "";

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#0F1B2D;color:#ffffff;padding:20px 24px;">
        ${logoUrl ? `<img src="${escHtml(logoUrl)}" alt="Cadence Clinical" height="32" style="display:block;height:32px;width:auto;margin-bottom:10px;" />` : ""}
        <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.13em;color:#7FE7D0;font-weight:800;">CADENCE CLINICAL · PODIUM PROTOCOL</div>
        <div style="font-size:20px;font-weight:800;margin-top:5px;">Welcome, ${escHtml(payload.recipientFirstName || fullName)}</div>
      </div>
      <div style="padding:22px 24px;background:#ffffff;color:#0F1B2D;">
        <p style="margin:0 0 12px;font-size:14px;line-height:1.55;color:#334155;">
          <strong>${escHtml(payload.inviterName)}</strong> invited you as a <strong>${escHtml(payload.roleLabel)}</strong> on <strong>Podium Protocol</strong> by Cadence Clinical.
        </p>
        ${scopeHtml}
        <div style="margin:20px 0 16px;">
          <a href="${escHtml(payload.inviteUrl)}" style="display:inline-block;background:#17937B;color:#ffffff;text-decoration:none;font-weight:700;font-size:14.5px;padding:12px 22px;border-radius:8px;">
            Set Your Password &amp; Sign In →
          </a>
        </div>
        <p style="margin:0;font-size:12px;color:#64748b;">This single-use link expires in ${payload.expiresDays} days.</p>
      </div>
      <div style="padding:12px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b;">
        Cadence Clinical · Podium Protocol Platform
      </div>
    </div>
  `;

  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.recipientEmail],
        subject: "You're invited to Podium Protocol (Cadence Clinical) — Set your password",
        html,
      }),
    });
    if (resp.ok) return { attempted: true, sent: true };
    const txt = await resp.text();
    return { attempted: true, sent: false, error: `Resend HTTP ${resp.status}: ${txt.slice(0, 160)}` };
  } catch (err) {
    return { attempted: true, sent: false, error: err instanceof Error ? err.message : "Email failed" };
  }
}

export async function sendDecisionNudgeEmail(payload: DecisionNudgePayload) {
  const resendKey = (Netlify.env.get("RESEND_API_KEY") || "").trim();
  const fromEmail = (Netlify.env.get("RESEND_FROM_EMAIL") || "").trim() || "Podium Protocol — Cadence Clinical <onboarding@cadenceclinical.com>";
  if (!resendKey) {
    return { sent: false, skippedReason: "RESEND_API_KEY not configured in Netlify" };
  }
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#0F1B2D;color:#ffffff;padding:18px 24px;">
        <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.12em;color:#7FE7D0;font-weight:800;">PODIUM PROTOCOL · DECISION REQUIRED FOR LOCK</div>
        <div style="font-size:18px;font-weight:800;margin-top:4px;">${escHtml(payload.protocolCode)} — ${escHtml(payload.decisionTitle)}</div>
      </div>
      <div style="padding:20px 24px;background:#ffffff;color:#0F1B2D;">
        <p style="margin:0 0 12px;font-size:14px;color:#334155;">
          Hi <strong>${escHtml(payload.recipientName)}</strong>, <strong>${escHtml(payload.senderName)}</strong> requested your decision sign-off to keep <strong>${escHtml(payload.protocolCode)}</strong> on track for final protocol lock.
        </p>
        <p style="margin:0 0 12px;font-size:13.5px;color:#b45309;"><strong>Decision Deadline:</strong> ${escHtml(payload.dueDate || "Immediate")}</p>
        ${payload.aiRecommendation ? `<div style="background:#f8fafc;border-left:4px solid #17937B;padding:12px 15px;border-radius:6px;font-size:13.5px;line-height:1.5;color:#0F1B2D;"><strong>AI Recommendation Summary:</strong><br/>${escHtml(payload.aiRecommendation)}</div>` : ""}
        <div style="margin-top:18px;">
          <a href="${escHtml(payload.appUrl)}" style="display:inline-block;background:#17937B;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 20px;border-radius:8px;">
            Review &amp; Rule in Podium Protocol →
          </a>
        </div>
      </div>
    </div>
  `;
  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.recipientEmail],
        subject: `[Action Required · ${payload.protocolCode}] Protocol Decision Due ${payload.dueDate || "Soon"}`,
        html,
      }),
    });
    if (resp.ok) return { sent: true };
    const txt = await resp.text();
    return { sent: false, error: `Resend HTTP ${resp.status}: ${txt.slice(0, 150)}` };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : "Email failed" };
  }
}
