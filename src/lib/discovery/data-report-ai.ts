/**
 * Claude-drafted Findings and Recommendation for a Data Discovery session.
 *
 * Mirrors the Collision Leaders data platform document: Part I briefing,
 * Part II requirements and scope, Part III action register. Six calls run in
 * parallel (one per block, requirements split in two) so the whole draft fits inside a 300s function.
 * Captured tables (sources, KPIs, source of truth) are rendered from the
 * session directly; the model writes the narrative and the design around them.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getAnthropic } from "@/lib/ai/anthropic";
import { PublicError } from "@/server/safe-action";

export const DATA_REPORT_MODEL = "claude-opus-5-5";

/* ---- tiny JSON-schema builder (structured outputs need strict objects) --- */

type J = Record<string, unknown>;
const str = (description?: string): J => ({ type: "string", ...(description ? { description } : {}) });
const arr = (items: J, description?: string): J => ({ type: "array", items, ...(description ? { description } : {}) });
const obj = (properties: Record<string, J>, description?: string): J => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
  ...(description ? { description } : {}),
});
const strs = (description?: string) => arr(str(), description);
const rows = (keys: string[], description?: string) => arr(obj(Object.fromEntries(keys.map((k) => [k, str()]))), description);

/* ---- output shapes ------------------------------------------------------ */

type R<K extends string> = Record<K, string>;
export type DataReport = {
  briefing: {
    headline: string;
    leadership_decisions: R<"who" | "decision">[];
    summary: string;
    why: string;
    learned: string[];
    flows_today: string;
    truth_proposed: R<"number" | "use" | "not_this" | "why">[];
    kpi_example: { title: string; explanation: string; steps: string[] };
    decisions_needed: R<"decision" | "who" | "why" | "needed_by">[];
    risks: R<"risk" | "why" | "mitigation">[];
    open_questions: R<"question" | "who">[];
  };
  recommendation: {
    summary: string;
    architecture: string;
    waves: R<"wave" | "sources" | "why">[];
    tools: R<"tool" | "purpose">[];
    alert_walkthrough: { alert: string; steps: string[] };
    security: string[];
    ai_intro: string;
    ai_pilot: { title: string; steps: string[] };
    roadmap: R<"when" | "milestone">[];
    effort: R<"workstream" | "estimate">[];
    cost_drivers: string[];
  };
  requirements: {
    background: string;
    objectives: R<"id" | "objective" | "metric" | "measured">[];
    scope_in: R<"area" | "included">[];
    wave2: string[];
    wave3: string[];
    out_of_scope: string[];
    stakeholders: R<"person" | "role">[];
    raci: R<"activity" | "responsible" | "accountable" | "consulted" | "informed">[];
    user_stories: R<"id" | "as_a" | "i_want" | "acceptance">[];
    functional: { area: string; items: string[] }[];
    nonfunctional: string[];
    security_model: string[];
    operations: string[];
    testing: string[];
    milestones: R<"milestone" | "when" | "acceptance">[];
    definition_of_done: string[];
    deliverables: string[];
    assumptions: string[];
    tech_risks: R<"risk" | "mitigation">[];
    open_items: R<"item" | "proposed">[];
    glossary: R<"term" | "meaning">[];
  };
  design: {
    source_requirements: { source: string; entities: R<"entity" | "key" | "fields">[] }[];
    reference_data: R<"table" | "supplied_by" | "used_for">[];
    components: R<"component" | "technology" | "purpose">[];
    naming: string[];
    dimensions: R<"name" | "keys" | "history">[];
    facts: R<"name" | "grain" | "source" | "dimensions" | "measures">[];
    gold_tables: R<"table" | "grain" | "columns">[];
    kpi_specs: R<"kpi" | "definition" | "sources" | "grain" | "frequency" | "notes">[];
  };
  actions: {
    committed: R<"action" | "owner" | "due">[];
    next_30: R<"action" | "owner" | "due">[];
    after: R<"action" | "owner" | "due">[];
    vendors: R<"vendor" | "owes" | "status">[];
  };
  guidance?: string;
};

const BRIEFING = obj({
  headline: str("The recommendation in one sentence, under 20 words, e.g. 'Build the first version on CCC ONE and Enterprise now, without waiting for Sage.'"),
  leadership_decisions: rows(["who", "decision"], "2-6 decisions leadership must make, grouped by role (e.g. CEO, COO)."),
  summary: str("Executive summary: 2-3 short paragraphs separated by blank lines."),
  why: str("Why we are doing this: 1-2 paragraphs in the client's terms."),
  learned: strs("4-8 findings from the session, one or two sentences each."),
  flows_today: str("How data moves today: 1-2 paragraphs naming the systems and the manual steps."),
  truth_proposed: rows(["number", "use", "not_this", "why"], "Source-of-truth calls for important numbers the session did NOT already decide. Empty if the session covered them."),
  kpi_example: obj({ title: str(), explanation: str(), steps: strs() }, "One worked example of a KPI that combines two sources. Empty strings and no steps if none fits."),
  decisions_needed: rows(["decision", "who", "why", "needed_by"], "Decisions needed from leadership."),
  risks: rows(["risk", "why", "mitigation"], "4-8 delivery and adoption risks."),
  open_questions: rows(["question", "who"], "Open questions and who answers them."),
});

const RECOMMENDATION = obj({
  summary: str("What we recommend building, 1-2 paragraphs."),
  architecture: str("Target architecture in plain English: how data flows from sources to a central store to reports and alerts. 1-2 paragraphs."),
  waves: rows(["wave", "sources", "why"], "Order of work, 2-4 waves. Wave 1 uses sources with access and no pending decisions."),
  tools: rows(["tool", "purpose"], "Platform and tools. Fit the client's existing tenant and licenses."),
  alert_walkthrough: obj({ alert: str(), steps: strs() }, "Step by step for the most valuable alert from the session; empty if none."),
  security: strs("Security and access points: role and location based access, credential handling, PII."),
  ai_intro: str("How AI fits once the data is in one place. Empty string if the session raised no AI use cases."),
  ai_pilot: obj({ title: str(), steps: strs() }, "The first AI pilot as a flow, e.g. how an inbound call would flow. Empty if none."),
  roadmap: rows(["when", "milestone"], "Roadmap by month or quarter starting from the session date."),
  effort: rows(["workstream", "estimate"], "Effort by workstream in weeks or hours, labelled as estimates."),
  cost_drivers: strs("What drives cost (licenses, capacity, build hours, vendor API fees). No dollar amounts."),
});

const REQUIREMENTS = obj({
  background: str("Background and problem statement, 1-2 paragraphs."),
  objectives: rows(["id", "objective", "metric", "measured"], "Objectives with IDs OBJ-01..., built from the session's objectives."),
  scope_in: rows(["area", "included"], "In scope for wave 1."),
  wave2: strs(),
  wave3: strs(),
  out_of_scope: strs(),
  stakeholders: rows(["person", "role"], "People named in the session and their project role."),
  raci: rows(["activity", "responsible", "accountable", "consulted", "informed"]),
  user_stories: rows(["id", "as_a", "i_want", "acceptance"], "User stories US-01..., from the KPIs, alerts and audiences captured."),
  milestones: rows(["milestone", "when", "acceptance"]),
  definition_of_done: strs(),
  deliverables: strs("Deliverables at handover."),
});

// Split from REQUIREMENTS: one schema that size compiles to too large a grammar.
const REQUIREMENTS_2 = obj({
  functional: arr(obj({ area: str(), items: strs() }), "Functional requirements grouped: Ingestion, Data quality and validation, Transformation and crosswalk, Reporting, Alerts, Metadata and definitions."),
  nonfunctional: strs("Freshness, availability, performance, retention."),
  security_model: strs(),
  operations: strs("Run schedule and support."),
  testing: strs("Testing and acceptance."),
  assumptions: strs(),
  tech_risks: rows(["risk", "mitigation"]),
  open_items: rows(["item", "proposed"], "Open items that shape the build and the value IT proposes, to confirm."),
  glossary: rows(["term", "meaning"], "Plain definitions of business and technical terms used."),
});

const DESIGN = obj({
  source_requirements: arr(
    obj({ source: str(), entities: rows(["entity", "key", "fields"]) }),
    "Per wave-1 and wave-2 source: the entities to extract, their business key and required fields.",
  ),
  reference_data: rows(["table", "supplied_by", "used_for"], "Reference tables the client must supply (location list, crosswalks, targets)."),
  components: rows(["component", "technology", "purpose"], "Target architecture components (ingestion, raw, curated, semantic model, reports, alerts)."),
  naming: strs("Naming conventions."),
  dimensions: rows(["name", "keys", "history"]),
  facts: rows(["name", "grain", "source", "dimensions", "measures"]),
  gold_tables: rows(["table", "grain", "columns"], "Reporting tables."),
  kpi_specs: rows(["kpi", "definition", "sources", "grain", "frequency", "notes"], "Every KPI from the session, fully specified."),
});

const ACTIONS = obj({
  committed: rows(["action", "owner", "due"], "What was committed in the session."),
  next_30: rows(["action", "owner", "due"], "Next 30 days."),
  after: rows(["action", "owner", "due"], "After that."),
  vendors: rows(["vendor", "owes", "status"], "What vendors owe us (API access, exports, credentials)."),
});

const SYSTEM = `You write data platform findings and recommendations for USI Computer, an IT provider to private-equity backed, multi-location businesses. The input is a discovery session held on site with the client's leaders and system owners: their data sources, owners, priorities, the KPIs they want, how data moves today, and what was decided in the room.

Write for the owners and leadership. Plain English, short sentences, active voice. Name real systems, people and numbers from the input. Read like an experienced CIO wrote it.

Rules:
- Use only facts from the input. Never invent systems, people, vendors, dates, volumes or dollar amounts. Where something wasn't captured, say it is still to be confirmed, or put it in open questions.
- Items marked [still to confirm] are not settled. Don't present them as fact.
- Don't restate the captured tables word for word; the report shows them separately. Build on them.
- Recommend the simplest platform that fits what they already own. A Microsoft 365 tenant means Microsoft Fabric and Power BI unless the input says otherwise.
- Wave 1 starts with sources that have access and no pending decisions. Systems being replaced or still being chosen wait.
- No dollar amounts anywhere. Effort may be estimated in weeks or hours and must be labelled as an estimate.
- Style: no em dashes or en dashes (use commas, colons or full stops). No buzzwords ("leverage", "unlock", "robust", "seamless", "holistic", "game-changer"). No rhetorical patterns such as "not X, but Y", "X; Y" mirrored contrasts, or lists of exactly three for effect.`;

async function draft<T>(schema: J, task: string, facts: string, guidance?: string): Promise<T> {
  const client = getAnthropic();
  const emphasis = guidance?.trim()
    ? `\n\nThe reviewer asked you to emphasise the following, using only facts from the input:\n${guidance.trim()}`
    : "";
  const params = {
    model: DATA_REPORT_MODEL,
    max_tokens: 24000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: `${task}${emphasis}\n\n<session>\n${facts}\n</session>` }],
  } as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming;

  let message: Anthropic.Beta.BetaMessage;
  try {
    message = await client.beta.messages.stream(params).finalMessage();
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) throw new PublicError("AI is busy right now. Try again in a minute.");
    if (err instanceof Anthropic.APIError) {
      console.error("data report draft failed", err.status, String(err.message).slice(0, 500));
      throw new PublicError(`AI request failed (${err.status ?? "network"}). Try again.`);
    }
    throw err;
  }
  if (message.stop_reason === "refusal") throw new PublicError("The AI declined to write this report.");
  if (message.stop_reason === "max_tokens") throw new PublicError("The report ran too long. Try again.");
  const text = message.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new PublicError("The AI returned an unreadable report. Try again.");
  }
}

export async function writeDataReport(facts: string, guidance?: string): Promise<DataReport> {
  type Req = DataReport["requirements"];
  const [briefing, recommendation, req1, req2, design, actions] = await Promise.all([
    draft<DataReport["briefing"]>(BRIEFING, "Write Part I, the executive briefing, for this data discovery session.", facts, guidance),
    draft<DataReport["recommendation"]>(RECOMMENDATION, "Write the 'What we recommend building' part of the briefing: architecture, order of work, tools, the alert walkthrough, security, AI, roadmap and effort.", facts, guidance),
    draft<Partial<Req>>(REQUIREMENTS, "Write Part II, the business requirements and scope document, for this data platform build: background, objectives, scope, stakeholders, RACI, user stories, milestones and deliverables.", facts, guidance),
    draft<Partial<Req>>(REQUIREMENTS_2, "Write the requirements detail of Part II for this data platform build: functional and non-functional requirements, security, operations, testing, assumptions, technical risks, open items and glossary.", facts, guidance),
    draft<DataReport["design"]>(DESIGN, "Write the technical design sections of Part II: source data requirements, reference data, target architecture, data model and KPI specifications.", facts, guidance),
    draft<DataReport["actions"]>(ACTIONS, "Write Part III, the action register, from the decisions, actions and commitments in this session.", facts, guidance),
  ]);
  const requirements = { ...req1, ...req2 } as Req;
  return { briefing, recommendation, requirements, design, actions, ...(guidance?.trim() ? { guidance: guidance.trim() } : {}) };
}
