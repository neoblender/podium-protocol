import type { Config, Context } from "@netlify/functions";
import Anthropic from "@anthropic-ai/sdk";
import { getCurrentUser, jsonResponse } from "./_lib/auth.mts";

interface PrecedentTrial {
  nctId: string;
  title: string;
  sponsor: string;
  phases: string;
  status: string;
  enrollmentN: number | null;
  startDate: string;
  completionDate: string;
  durationMonths: number | null;
  interventions: string[];
  armsSummary: string;
  primaryEndpoints: string[];
  secondaryMeasures: string[];
  countriesCount: number;
  sitesCount: number;
}

function parseYmOrYmd(raw?: string): Date | null {
  if (!raw) return null;
  const parts = raw.trim().split("-");
  const y = Number(parts[0]);
  const m = parts[1] ? Number(parts[1]) - 1 : 0;
  const d = parts[2] ? Number(parts[2]) : 1;
  if (!y || isNaN(y)) return null;
  const dt = new Date(Date.UTC(y, m, d));
  return isNaN(dt.getTime()) ? null : dt;
}

function computeMonthsBetween(startStr?: string, endStr?: string): number | null {
  const s = parseYmOrYmd(startStr);
  const e = parseYmOrYmd(endStr);
  if (!s || !e || e <= s) return null;
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / (86400000 * 30.44)));
}

function mapPhaseToCtGov(phaseInput: string): string {
  const p = phaseInput.toUpperCase();
  if (p.includes("III") || p.includes("3")) return "PHASE3";
  if (p.includes("II") || p.includes("2")) return "PHASE2";
  if (p.includes("I") || p.includes("1")) return "PHASE1";
  return "";
}

async function fetchClinicalTrialsPrecedent(indication: string, intervention: string, phase: string): Promise<PrecedentTrial[]> {
  const qs = new URLSearchParams();
  if (indication) qs.set("query.cond", indication);
  if (intervention) qs.set("query.intr", intervention);
  const ctPhase = mapPhaseToCtGov(phase);
  const advFilters = ["AREA[StudyType]INTERVENTIONAL"];
  if (ctPhase) advFilters.push(`AREA[Phase]${ctPhase}`);
  qs.set("filter.advanced", advFilters.join(" AND "));
  qs.set("pageSize", "16");
  qs.set("sort", "@relevance");

  const url = `https://clinicaltrials.gov/api/v2/studies?${qs.toString()}`;
  const resp = await fetch(url, { headers: { Accept: "application/json" } });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { studies?: Record<string, unknown>[] };
  const rawStudies = Array.isArray(data.studies) ? data.studies : [];

  return rawStudies.map((st) => {
    const ps = (st.protocolSection || {}) as Record<string, Record<string, unknown>>;
    const idMod = ps.identificationModule || {};
    const statusMod = ps.statusModule || {};
    const sponsorMod = ps.sponsorCollaboratorsModule || {};
    const designMod = ps.designModule || {};
    const armsMod = ps.armsInterventionsModule || {};
    const outcomesMod = ps.outcomesModule || {};
    const contactsMod = ps.contactsLocationsModule || {};

    const startObj = (statusMod.startDateStruct || {}) as Record<string, string>;
    const compObj = (statusMod.primaryCompletionDateStruct || statusMod.completionDateStruct || {}) as Record<string, string>;
    const enrollObj = (designMod.enrollmentInfo || {}) as Record<string, unknown>;
    const leadSponsor = (sponsorMod.leadSponsor || {}) as Record<string, string>;
    const phasesArr = Array.isArray(designMod.phases) ? (designMod.phases as string[]) : [];

    const intrList = Array.isArray(armsMod.interventions)
      ? (armsMod.interventions as Record<string, string>[]).map((i) => `${i.name}${i.type ? ` (${i.type})` : ""}`).slice(0, 5)
      : [];

    const armsList = Array.isArray(armsMod.armGroups)
      ? (armsMod.armGroups as Record<string, string>[]).map((a) => `${a.label || "Arm"}${a.type ? ` [${a.type}]` : ""}`).slice(0, 4)
      : [];

    const primOut = Array.isArray(outcomesMod.primaryOutcomes)
      ? (outcomesMod.primaryOutcomes as Record<string, string>[])
          .map((o) => `${o.measure || ""}${o.timeFrame ? ` (${o.timeFrame})` : ""}`.trim())
          .filter(Boolean)
          .slice(0, 4)
      : [];

    const secOut = Array.isArray(outcomesMod.secondaryOutcomes)
      ? (outcomesMod.secondaryOutcomes as Record<string, string>[])
          .map((o) => `${o.measure || ""}${o.timeFrame ? ` (${o.timeFrame})` : ""}`.trim())
          .filter(Boolean)
          .slice(0, 6)
      : [];

    const locations = Array.isArray(contactsMod.locations) ? (contactsMod.locations as Record<string, string>[]) : [];
    const countries = new Set(locations.map((l) => l.country).filter(Boolean));

    return {
      nctId: String(idMod.nctId || ""),
      title: String(idMod.briefTitle || idMod.officialTitle || ""),
      sponsor: String(leadSponsor.name || "Sponsor"),
      phases: phasesArr.join(", ") || phase || "Interventional",
      status: String(statusMod.overallStatus || ""),
      enrollmentN: typeof enrollObj.count === "number" ? enrollObj.count : null,
      startDate: String(startObj.date || ""),
      completionDate: String(compObj.date || ""),
      durationMonths: computeMonthsBetween(startObj.date, compObj.date),
      interventions: intrList,
      armsSummary: armsList.join(" vs. "),
      primaryEndpoints: primOut,
      secondaryMeasures: secOut,
      countriesCount: countries.size,
      sitesCount: locations.length,
    };
  });
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const cand = fence ? fence[1].trim() : trimmed;
  const first = cand.indexOf("{");
  const last = cand.lastIndexOf("}");
  if (first === -1 || last <= first) throw new Error("Invalid AI JSON response.");
  return JSON.parse(cand.slice(first, last + 1)) as Record<string, unknown>;
}

export default async (req: Request, _context: Context) => {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const user = await getCurrentUser(req);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  try {
    const body = (await req.json()) as Record<string, string>;
    const indication = String(body.indication || "").trim();
    const intervention = String(body.intervention || "").trim();
    const phase = String(body.phase || "Phase II").trim();
    const proposedConcept = String(body.proposedConcept || "").trim();

    if (!indication) {
      return jsonResponse({ error: "Please enter an indication or disease area to benchmark." }, 400);
    }

    const encoder = new TextEncoder();
    const aiAvailable = Boolean(Netlify.env.get("ANTHROPIC_API_KEY") || Netlify.env.get("ANTHROPIC_BASE_URL"));

    const readable = new ReadableStream({
      async start(controller) {
        const sendEvt = (obj: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        };

        sendEvt({
          type: "status",
          message: `Querying live ClinicalTrials.gov registry for ${phase} precedent trials in ${indication}...`,
        });

        let precedentTrials: PrecedentTrial[] = [];
        try {
          precedentTrials = await fetchClinicalTrialsPrecedent(indication, intervention, phase);
        } catch (err) {
          console.warn("ClinicalTrials.gov fetch warning:", err);
        }

        sendEvt({
          type: "trials",
          count: precedentTrials.length,
          trials: precedentTrials,
        });

        if (!aiAvailable) {
          sendEvt({
            type: "result",
            aiPowered: false,
            trials: precedentTrials,
            analysis: null,
            reason: "Netlify AI Gateway not active yet — displaying live ClinicalTrials.gov precedent data.",
          });
          controller.close();
          return;
        }

        sendEvt({
          type: "status",
          message: `Claude Opus 5.5 is analyzing ${precedentTrials.length} precedent protocols, regulatory approvals & study design risks...`,
        });

        let hbCount = 0;
        const hb = setInterval(() => {
          hbCount++;
          try {
            sendEvt({
              type: "status",
              message: `Claude Opus 5.5 is benchmarking endpoints, approval precedent & pressure-testing study design... (${hbCount * 3}s)`,
            });
          } catch { /* closed */ }
        }, 3000);

        try {
          const anthropic = new Anthropic();
          const systemPrompt = [
            "You are the Podium Protocol Study Design Engine by Cadence Clinical (powered by Claude Opus 5.5), a veteran Chief Medical Officer, Biostatistician & Regulatory Strategist.",
            "Analyze the live ClinicalTrials.gov precedent trials provided PLUS your regulatory/clinical knowledge of FDA/EMA drug approvals and failed/succeeded trials in this indication.",
            "Return ONLY valid JSON matching the exact schema below:",
            JSON.stringify({
              executiveSummary: "2-3 crisp sentences synthesizing precedent design norms and regulatory bar in this indication/phase.",
              benchmarks: {
                typicalPrimaryEndpoint: "Most accepted primary endpoint & timepoint",
                secondaryAndExploratoryMeasures: ["Key secondary 1", "PRO / QoL measure", "Biomarker / PK / PD measure"],
                medianSampleSizeRange: "e.g. N = 180–260 (1:1 randomized)",
                typicalTreatmentAndTotalDuration: "e.g. 24-week primary endpoint; 18–24 months total study duration",
                standardControlArm: "e.g. Placebo on background standard-of-care",
              },
              approvalPrecedent: [
                {
                  programOrDrug: "Drug / Trial Name (Sponsor)",
                  regulatoryOutcome: "FDA/EMA Approved | Registrational Positive | Missed Primary Endpoint | Ongoing Benchmark",
                  primaryEndpointUsed: "Exact endpoint & timeframe",
                  durationAndSize: "N and study duration",
                  keyLesson: "1 crisp sentence on why it succeeded, got approved, or stumbled operationally",
                },
              ],
              pressureCheck: [
                {
                  severity: "critical|warning|opportunity",
                  dimension: "Primary Endpoint | Control Arm | Sample Size | Study Duration | Biomarkers & PROs | Eligibility & Enrollment",
                  finding: "Specific risk or opportunity in the user's proposed concept vs precedent",
                  recommendation: "Concrete actionable recommendation",
                },
              ],
              recommendedBlueprint: {
                primaryEndpoint: "...",
                secondaryEndpoints: ["...", "..."],
                exploratoryMeasures: ["...", "..."],
                controlArm: "...",
                sampleSizeN: 200,
                treatmentDurationWeeks: 24,
                estimatedTotalMonths: 22,
                targetSites: 45,
                targetCountries: 10,
              },
            }),
          ].join("\n");

          const userPrompt = JSON.stringify({
            indication,
            interventionOrModality: intervention || "Not specified",
            targetPhase: phase,
            teamProposedConcept: proposedConcept || "Standard registrational/proof-of-concept study in this indication — pressure-test optimal design.",
            liveClinicalTrialsGovPrecedents: precedentTrials,
          });

          const stream = anthropic.messages.stream({
            model: "claude-opus-5-5",
            max_tokens: 3200,
            system: systemPrompt,
            messages: [{ role: "user", content: userPrompt }],
          });

          let fullText = "";
          for await (const ev of stream) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
              fullText += ev.delta.text;
            }
          }
          clearInterval(hb);
          const parsed = extractJsonObject(fullText);

          sendEvt({
            type: "result",
            aiPowered: true,
            trials: precedentTrials,
            analysis: parsed,
          });
          controller.close();
        } catch (err) {
          clearInterval(hb);
          sendEvt({
            type: "result",
            aiPowered: false,
            trials: precedentTrials,
            analysis: null,
            reason: err instanceof Error ? err.message : "AI analysis unavailable; showing live ClinicalTrials.gov precedent trials.",
          });
          controller.close();
        }
      },
    });

    return new Response(readable, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "connection": "keep-alive",
      },
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Design engine failed" }, 500);
  }
};

export const config: Config = {
  path: "/api/design/research",
  method: ["POST"],
};
