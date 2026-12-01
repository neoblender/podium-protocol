import type { Config, Context } from "@netlify/functions";
import Anthropic from "@anthropic-ai/sdk";
import { canAccessProtocol, getCurrentUser, jsonResponse } from "./_lib/auth.mts";

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const cand = fence ? fence[1].trim() : trimmed;
  const first = cand.indexOf("{");
  const last = cand.lastIndexOf("}");
  if (first === -1 || last <= first) throw new Error("AI did not return valid JSON.");
  return JSON.parse(cand.slice(first, last + 1)) as Record<string, unknown>;
}

export default async (req: Request, _context: Context) => {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const user = await getCurrentUser(req);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  if (!Netlify.env.get("ANTHROPIC_API_KEY") && !Netlify.env.get("ANTHROPIC_BASE_URL")) {
    return jsonResponse({
      aiPowered: false,
      error: "Netlify AI Gateway is not active yet. Deploy on a credit-based Netlify plan with AI Features enabled.",
    }, 503);
  }

  try {
    const body = (await req.json()) as {
      mode?: "adjudicate_comments" | "stress_test" | "qc_crosscheck" | "generate_synopsis" | "ask";
      protocolId?: string;
      payload?: Record<string, unknown>;
    };

    const mode = body.mode;
    const protocolId = String(body.protocolId || "");
    if (protocolId && !canAccessProtocol(user, protocolId)) {
      return jsonResponse({ error: "Forbidden — You do not have access to this protocol." }, 403);
    }

    const payload = body.payload || {};
    const anthropic = new Anthropic();
    const encoder = new TextEncoder();

    if (mode === "ask") {
      const question = String(payload.question || "").trim();
      const history = Array.isArray(payload.history) ? (payload.history as { role: "user" | "assistant"; content: string }[]).slice(-8) : [];
      const systemPrompt = [
        "You are the Podium Protocol AI Co-Pilot by Cadence Clinical (Claude Opus 5.5), an expert Clinical Trial Protocol Architect, Medical Writer & Operations Director.",
        "Ground every answer in the live protocol blueprint, precedent trials, open/resolved decision cards, I/E criteria, Schedule of Activities (SoA), and QC checks below.",
        "Be crisp, executive-ready, and actionable.",
        "",
        "LIVE PROTOCOL SNAPSHOT:",
        JSON.stringify(payload.protocolContext || {}),
      ].join("\n");

      const readable = new ReadableStream({
        async start(controller) {
          try {
            const stream = anthropic.messages.stream({
              model: "claude-opus-5-5",
              max_tokens: 3200,
              system: systemPrompt,
              messages: [...history, { role: "user", content: question }],
            });
            for await (const ev of stream) {
              if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "delta", text: ev.delta.text })}\n\n`));
              }
            }
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
            controller.close();
          } catch (err) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "error", error: err instanceof Error ? err.message : "AI stream error" })}\n\n`));
            controller.close();
          }
        },
      });
      return new Response(readable, {
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform" },
      });
    }

    let systemPrompt = "";
    let statusLabel = "Claude Opus 5.5 is analyzing protocol...";

    if (mode === "adjudicate_comments") {
      statusLabel = "Claude Opus 5.5 is clustering margin comments, detecting reviewer conflicts & building forced-decision cards...";
      systemPrompt = [
        "You are an expert Clinical Protocol Governance & Comment Adjudication Lead (Claude Opus 5.5).",
        "Convert raw multi-reviewer Word (.docx) margin comments, tracked redlines, and inline [TBD] items into a clean, deduplicated list of FORCED PROTOCOL DECISIONS.",
        "Cluster overlapping comments on the same topic, highlight direct contradictions between reviewers, assign the right functional Decision Owner, set urgency, and provide a concrete AI Recommendation + Option A vs Option B tradeoffs.",
        "Return ONLY valid JSON matching:",
        '{"summary":"1-2 sentences","decisions":[{"title":"Clear decision question","section":"e.g. Section 5.2 Exclusion #4","category":"Endpoints|Eligibility|Dosing & IP|Schedule of Activities|Statistical|Safety|Operations","priority":"critical|high|medium","ownerRole":"Medical Monitor|Biostatistics|Clinical Operations|Regulatory|Safety / PV|CMC / Pharmacy","conflictSummary":"Who disagrees and why","sourceComments":["Author: quote"],"optionA":"...","optionB":"...","aiRecommendation":"Concrete recommended ruling and operational/regulatory rationale","recommendedChoice":"optionA|optionB"}]}',
      ].join("\n");
    } else if (mode === "stress_test") {
      statusLabel = "Claude Opus 5.5 is stress-testing I/E criteria & Schedule of Activities for screen-fail traps and amendment risk...";
      systemPrompt = [
        "You are a Clinical Operations & Protocol Feasibility Stress-Test Engine (Claude Opus 5.5).",
        "Audit the protocol's Inclusion/Exclusion criteria, Schedule of Activities (SoA), visit windows, and procedures to prevent avoidable Protocol Amendments, high screen-failure rates, and site/patient burden.",
        "Return ONLY valid JSON matching:",
        '{"amendmentRiskScore":42,"riskRating":"Low|Moderate|High","executiveTakeaway":"2 crisp sentences","findings":[{"id":"st_1","severity":"critical|warning|info","type":"Screen-Failure Trap|Site Coordinator Burden|Patient Retention Risk|Supply / Lab Gate|Regulatory Friction","targetRef":"e.g. Exclusion #6 or Visit 2 (Day 1)","issue":"...","impactEstimate":"e.g. Could exclude ~30% of eligible 2L patients or add 3+ weeks to startup","mitigation":"Concrete rewrite or adjustment"}]}',
      ].join("\n");
    } else if (mode === "qc_crosscheck") {
      statusLabel = "Claude Opus 5.5 is cross-checking the Schedule of Activities (SoA) against protocol body text, synopsis, footnotes & ICH M11 formatting...";
      systemPrompt = [
        "You are an elite Clinical Medical Writing & Protocol Quality Control (QC) Auditor (Claude Opus 5.5).",
        "Cross-check the Schedule of Activities (SoA) table against the Protocol Body sections, Synopsis, Statistical sample size, Dosing units, Visit windows, SoA Footnotes, and ICH M11 structure.",
        "Catch every discrepancy (e.g. procedure in SoA at Week 8 but text says Week 12; orphaned footnote; sample size mismatch between Synopsis and Stats; missing window; ambiguous unit).",
        "Return ONLY valid JSON matching:",
        '{"qcReadinessPct":88,"summary":"1-2 crisp sentences","checks":[{"id":"qc_1","severity":"error|warning|pass","category":"SoA vs. Body Mismatch|Synopsis vs. Body|Footnote Integrity|Units & Windows|ICH M11 Structure & Formatting","locationA":"e.g. SoA Table — Week 4","locationB":"e.g. Section 8.1.3 Efficacy Assessments","discrepancy":"Exact mismatch found","suggestedFix":"Exact text or table correction to harmonize"}]}',
      ].join("\n");
    } else if (mode === "generate_synopsis") {
      statusLabel = "Claude Opus 5.5 is drafting your Feasibility & Vendor RFP Protocol Synopsis...";
      systemPrompt = [
        "You are an elite Clinical Medical Writer & Clinical Operations Feasibility Lead (Claude Opus 5.5).",
        "Generate a polished, ICH M11-aligned DRAFT PROTOCOL SYNOPSIS designed specifically so Clinical Operations can immediately initiate CRO/Central Lab/Imaging/eCOA Vendor RFPs and Site Feasibility Questionnaires BEFORE the full protocol is locked.",
        "Ground everything in the provided study parameters, objectives/endpoints, eligibility criteria, Schedule of Assessments, and open/ruled decisions.",
        "Return ONLY valid JSON matching:",
        '{"rationale":"2-3 crisp sentences on clinical unmet need and mechanism rationale","studyDesignSummary":"Clear description of randomization, blinding, stratification, screening/treatment/follow-up periods","primaryObjective":"To evaluate the efficacy of ... as measured by ...","secondaryObjectives":["To evaluate key secondary efficacy endpoints...","To characterize safety, tolerability, PK and immunogenicity..."],"populationSummary":"Concise 2-sentence description of target patient population, disease severity, and prior therapy line","dosingAndArms":"Investigational arm dose/route/schedule vs. comparator/placebo arm","statisticalSummary":"Sample size N, power/alpha assumptions, and primary analysis population","vendorAndFeasibilityNotes":["Central Imaging / Endoscopy scope...","Central Lab / Biospecimen & kit logistics...","Site equipment / pharmacy / chair time considerations for feasibility questionnaires..."]}',
      ].join("\n");
    } else {
      return jsonResponse({ error: "Invalid mode" }, 400);
    }

    const readable = new ReadableStream({
      async start(controller) {
        const sendEvt = (obj: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        };
        sendEvt({ type: "status", message: statusLabel });
        let sec = 0;
        const hb = setInterval(() => {
          sec += 3;
          try { sendEvt({ type: "status", message: `${statusLabel} (${sec}s)` }); } catch { /* ignore */ }
        }, 3000);

        try {
          const stream = anthropic.messages.stream({
            model: "claude-opus-5-5",
            max_tokens: 3400,
            system: systemPrompt,
            messages: [{ role: "user", content: JSON.stringify(payload) }],
          });
          let fullText = "";
          for await (const ev of stream) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
              fullText += ev.delta.text;
            }
          }
          clearInterval(hb);
          const parsed = extractJsonObject(fullText);
          sendEvt({ type: "result", aiPowered: true, result: parsed });
          controller.close();
        } catch (err) {
          clearInterval(hb);
          sendEvt({
            type: "fallback",
            aiPowered: false,
            reason: err instanceof Error ? err.message : "AI analysis unavailable.",
          });
          controller.close();
        }
      },
    });

    return new Response(readable, {
      status: 200,
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform" },
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "AI protocol error" }, 500);
  }
};

export const config: Config = {
  path: "/api/ai/protocol",
  method: ["POST"],
};
