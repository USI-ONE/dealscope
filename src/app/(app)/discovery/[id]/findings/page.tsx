import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { AlertTriangle } from "lucide-react";
import { db } from "@/db";
import { clients, discoveryReports } from "@/db/schema";
import { requireRole } from "@/lib/auth-helpers";
import { isAiConfigured } from "@/lib/ai/anthropic";
import { dataFacts, dataTables, type Row } from "@/lib/discovery/data-report";
import type { DataReport } from "@/lib/discovery/data-report-ai";
import { getProject, loadProjectData } from "@/lib/discovery/load";
import { isDataDiscovery } from "@/lib/discovery/templates";
import { DataReportControls } from "@/components/discovery/data-report-controls";
import { PrintButton } from "@/components/discovery/print-button";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "Findings and recommendation" };

export default async function DataFindingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireRole("member");
  const project = await getProject(id, ctx.organization.id);
  if (!project) notFound();
  if (!isDataDiscovery(project.templateKey)) redirect(`/discovery/${id}/reports`);

  const [data, client, row] = await Promise.all([
    loadProjectData(project),
    project.clientId ? db.query.clients.findFirst({ where: eq(clients.id, project.clientId), columns: { name: true } }) : null,
    db.query.discoveryReports.findFirst({
      where: and(
        eq(discoveryReports.organizationId, ctx.organization.id),
        eq(discoveryReports.kind, "data"),
        eq(discoveryReports.reportKey, project.id),
      ),
    }),
  ]);
  const coverName = data.answers.get("cover.client_name")?.value?.v;
  const clientName = client?.name ?? (typeof coverName === "string" ? coverName : "") ?? "";
  const t = dataTables(data);
  const { sourceHash } = dataFacts(project, data, clientName || null);
  const r = row?.content as DataReport | undefined;
  const stale = !!row && row.sourceHash !== sourceHash;

  const field = t.kpis.filter((k) => k.audience === "Field scorecard" || k.audience === "Both");
  const leadership = t.kpis.filter((k) => k.audience !== "Field scorecard");
  const reportHours = t.reports.reduce((n, x) => n + (Number(x.hours) || 0), 0);
  const truth: Row[] = [
    ...t.truth.map((x) => ({ ...x, status: x.status || "Agreed" })),
    ...(r?.briefing.truth_proposed ?? []).map((x) => ({ ...x, status: "Proposed" })),
  ];

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div className="text-sm text-muted-foreground">
          {row ? (
            <>Drafted {row.updatedAt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}. Tables come straight from the session; the narrative is AI-drafted, so read it before it goes to the client.</>
          ) : (
            <>The source, KPI and source-of-truth tables below come straight from the session. Draft the report to add the briefing, requirements and action register.</>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {isAiConfigured() && (
            <DataReportControls projectId={project.id} label={row ? "Redraft report" : "Draft report"} guidance={r?.guidance ?? ""} primary={!row || stale} />
          )}
          {row && <PrintButton />}
        </div>
      </div>

      {stale && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm print:hidden">
          <AlertTriangle className="size-4 shrink-0 text-amber-600" /> The session has changed since this was drafted. Redraft to bring the narrative up to date.
        </div>
      )}

      <article className="mx-auto max-w-[900px] space-y-10 rounded-2xl border border-border bg-card p-6 text-[15px] leading-relaxed shadow-sm sm:p-10 print:border-0 print:p-0 print:shadow-none">
        <header className="space-y-3 border-b border-border pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{clientName || project.name}</p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Data Platform: Findings and Recommendation</h1>
          {r && <p className="text-xl font-semibold text-foreground/80">{r.briefing.headline}</p>}
          <p className="text-sm text-muted-foreground">
            {project.name}
            {project.scheduledDate ? ` · session ${project.scheduledDate}` : ""} · prepared by USI Computer
          </p>
          {r && r.briefing.leadership_decisions.length > 0 && (
            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              {groupBy(r.briefing.leadership_decisions, (d) => d.who).map(([who, ds]) => (
                <div key={who} className="rounded-xl border border-border bg-muted/30 p-4">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{who} decisions</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {ds.map((d, i) => (
                      <li key={i}>{d.decision}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <nav className="flex flex-wrap gap-2 pt-2 text-sm print:hidden">
            <a href="#part-1" className="rounded-full border border-border px-3 py-1">Part I. Briefing</a>
            <a href="#part-2" className="rounded-full border border-border px-3 py-1">Part II. Requirements and scope</a>
            <a href="#part-3" className="rounded-full border border-border px-3 py-1">Part III. Action register</a>
          </nav>
        </header>

        {/* ------------------------------------------------ Part I */}
        <Part id="part-1" label="Part I" title="Executive briefing">
          {r && (
            <>
              <Sec title="Summary"><Paras text={r.briefing.summary} /></Sec>
              <Sec title="Why we are doing this"><Paras text={r.briefing.why} /></Sec>
              <Sec title="What we learned">
                <Bullets items={r.briefing.learned} />
                {reportHours > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Reports built by hand today take about {reportHours} hours a month across {t.reports.length} report{t.reports.length === 1 ? "" : "s"}.
                  </p>
                )}
              </Sec>
            </>
          )}
          {truth.length > 0 && (
            <Sec title="Which source we will trust for each number">
              <Table cols={[["number", "Number"], ["use", "Source we will use"], ["not_this", "Not this"], ["why", "Why"], ["status", "Status"]]} rows={truth} />
            </Sec>
          )}
          <Sec title="How data moves today">
            {r && <Paras text={r.briefing.flows_today} />}
            <Sub title="Systems and owners" />
            <Table
              cols={[["system", "System"], ["owner", "Owner"], ["data_held", "What the platform takes from it"], ["wave", "When"]]}
              rows={sortByWave(t.sources)}
              empty="No data sources captured yet."
            />
          </Sec>
          <Sec title="What we will measure">
            <Sub title="Field scorecard candidates" />
            <Table cols={[["kpi", "Measure"], ["question", "What it shows"], ["sources", "Source"], ["frequency", "Updated"], ["status", "Status"]]} rows={field} empty="None captured." />
            <Sub title="Leadership measures" />
            <Table cols={[["kpi", "Measure"], ["question", "What it shows"], ["sources", "Source"], ["frequency", "Updated"]]} rows={leadership} empty="None captured." />
            {r && r.briefing.kpi_example.title && (
              <>
                <Sub title={`An example: ${r.briefing.kpi_example.title}`} />
                <Paras text={r.briefing.kpi_example.explanation} />
                <Steps items={r.briefing.kpi_example.steps} />
              </>
            )}
          </Sec>
          {r && (
            <>
              <Sec title="What we recommend building">
                <Paras text={r.recommendation.summary} />
                <Sub title="Target architecture" />
                <Paras text={r.recommendation.architecture} />
                <Sub title="Order of work" />
                <Table cols={[["wave", "Wave"], ["sources", "Sources"], ["why", "Why this order"]]} rows={r.recommendation.waves} />
                <Sub title="Platform and tools" />
                <Table cols={[["tool", "Tool"], ["purpose", "Purpose"]]} rows={r.recommendation.tools} />
                {r.recommendation.alert_walkthrough.alert && (
                  <>
                    <Sub title={`The ${r.recommendation.alert_walkthrough.alert}, step by step`} />
                    <Steps items={r.recommendation.alert_walkthrough.steps} />
                  </>
                )}
                <Sub title="Security" />
                <Bullets items={r.recommendation.security} />
              </Sec>
              {(t.aiCases.length > 0 || r.recommendation.ai_intro) && (
                <Sec title="AI and automation">
                  <Paras text={r.recommendation.ai_intro} />
                  <Table cols={[["use_case", "Use case"], ["needs", "What it needs"], ["status", "Status"]]} rows={t.aiCases} empty="" />
                  {r.recommendation.ai_pilot.title && (
                    <>
                      <Sub title={r.recommendation.ai_pilot.title} />
                      <Steps items={r.recommendation.ai_pilot.steps} />
                    </>
                  )}
                </Sec>
              )}
              <Sec title="Timeline and effort">
                <Table cols={[["when", "When"], ["milestone", "Milestone"]]} rows={r.recommendation.roadmap} />
                <Sub title="Effort (estimate)" />
                <Table cols={[["workstream", "Workstream"], ["estimate", "Estimate"]]} rows={r.recommendation.effort} />
                <Sub title="What drives cost" />
                <Bullets items={r.recommendation.cost_drivers} />
              </Sec>
              <Sec title="Decisions needed from leadership">
                <Table cols={[["decision", "Decision"], ["who", "Who"], ["why", "Why it matters"], ["needed_by", "Needed by"]]} rows={r.briefing.decisions_needed} />
              </Sec>
              <Sec title="Risks">
                <Table cols={[["risk", "Risk"], ["why", "Why it matters"], ["mitigation", "What we do"]]} rows={r.briefing.risks} />
              </Sec>
              <Sec title="Open questions and next steps">
                <Table cols={[["question", "Question"], ["who", "Who answers"]]} rows={r.briefing.open_questions} />
              </Sec>
            </>
          )}
        </Part>

        {/* ------------------------------------------------ Part II */}
        <Part id="part-2" label="Part II" title="Business requirements and scope">
          <Sec title="Document control">
            <Table
              cols={[["item", "Item"], ["value", "Value"]]}
              rows={[
                { item: "Client", value: clientName || "" },
                { item: "Session", value: [project.name, project.scheduledDate].filter(Boolean).join(", ") },
                { item: "Status", value: row ? "Draft for review" : "Session captured, not drafted" },
                { item: "Attendees", value: t.attendees.map((a) => [a.name, a.title].filter(Boolean).join(", ")).join("; ") },
              ]}
            />
          </Sec>
          {r && (
            <>
              <Sec title="Background and problem statement"><Paras text={r.requirements.background} /></Sec>
              <Sec title="Objectives and success metrics">
                <Table cols={[["id", "ID"], ["objective", "Objective"], ["metric", "Success metric"], ["measured", "Measured"]]} rows={r.requirements.objectives} />
              </Sec>
              <Sec title="Scope">
                <Sub title="In scope: wave 1" />
                <Table cols={[["area", "Area"], ["included", "Included"]]} rows={r.requirements.scope_in} />
                <Sub title="Wave 2 (separate change order)" />
                <Bullets items={r.requirements.wave2} />
                <Sub title="Wave 3 (separate change order)" />
                <Bullets items={r.requirements.wave3} />
                <Sub title="Out of scope" />
                <Bullets items={r.requirements.out_of_scope} />
              </Sec>
              <Sec title="Stakeholders and RACI">
                <Table cols={[["person", "Person"], ["role", "Role"]]} rows={r.requirements.stakeholders} />
                <Sub title="RACI" />
                <Table cols={[["activity", "Activity"], ["responsible", "Responsible"], ["accountable", "Accountable"], ["consulted", "Consulted"], ["informed", "Informed"]]} rows={r.requirements.raci} />
              </Sec>
              <Sec title="Users and user stories">
                <Table cols={[["id", "ID"], ["as_a", "As a"], ["i_want", "I want"], ["acceptance", "Acceptance criteria"]]} rows={r.requirements.user_stories} />
              </Sec>
            </>
          )}
          <Sec title="Source system inventory">
            <Table
              cols={[["system", "Source"], ["owner", "Owner"], ["access", "Access method"], ["refresh", "Frequency"], ["priority", "Priority"], ["wave", "Wave"], ["access_status", "Access status"]]}
              rows={sortByWave(t.sources)}
              empty="No data sources captured yet."
            />
          </Sec>
          {r && (
            <>
              <Sec title="Source data requirements">
                {r.design.source_requirements.map((s) => (
                  <div key={s.source}>
                    <Sub title={s.source} />
                    <Table cols={[["entity", "Entity"], ["key", "Key"], ["fields", "Required fields"]]} rows={s.entities} />
                  </div>
                ))}
                {r.design.reference_data.length > 0 && (
                  <>
                    <Sub title={`Reference data supplied by ${clientName || "the client"}`} />
                    <Table cols={[["table", "Reference table"], ["supplied_by", "Supplied by"], ["used_for", "Used for"]]} rows={r.design.reference_data} />
                  </>
                )}
              </Sec>
              <Sec title="Target architecture">
                <Table cols={[["component", "Component"], ["technology", "Technology"], ["purpose", "Purpose"]]} rows={r.design.components} />
                <Sub title="Naming conventions" />
                <Bullets items={r.design.naming} />
              </Sec>
              <Sec title="Data model">
                <Sub title="Dimensions" />
                <Table cols={[["name", "Dimension"], ["keys", "Key columns"], ["history", "History"]]} rows={r.design.dimensions} />
                <Sub title="Facts" />
                <Table cols={[["name", "Fact"], ["grain", "Grain"], ["source", "Source"], ["dimensions", "Dimensions"], ["measures", "Key measures"]]} rows={r.design.facts} />
                <Sub title="Reporting tables" />
                <Table cols={[["table", "Table"], ["grain", "Grain"], ["columns", "Columns"]]} rows={r.design.gold_tables} />
              </Sec>
              <Sec title="KPI specifications">
                <Table cols={[["kpi", "KPI"], ["definition", "Definition"], ["sources", "Sources"], ["grain", "Grain"], ["frequency", "Frequency"], ["notes", "Notes"]]} rows={r.design.kpi_specs} />
              </Sec>
              <Sec title="Functional requirements">
                {r.requirements.functional.map((g) => (
                  <div key={g.area}>
                    <Sub title={g.area} />
                    <Bullets items={g.items} />
                  </div>
                ))}
              </Sec>
              <Sec title="Non-functional requirements"><Bullets items={r.requirements.nonfunctional} /></Sec>
              <Sec title="Security and access model"><Bullets items={r.requirements.security_model} /></Sec>
              <Sec title="Operations and run schedule"><Bullets items={r.requirements.operations} /></Sec>
              <Sec title="Testing and acceptance"><Bullets items={r.requirements.testing} /></Sec>
              <Sec title="Delivery plan and acceptance">
                <Sub title="Milestones" />
                <Table cols={[["milestone", "Milestone"], ["when", "When"], ["acceptance", "Acceptance"]]} rows={r.requirements.milestones} />
                <Sub title="Definition of done, for every package" />
                <Bullets items={r.requirements.definition_of_done} />
              </Sec>
              <Sec title="Deliverables at handover"><Bullets items={r.requirements.deliverables} /></Sec>
              <Sec title="Assumptions, dependencies and risks">
                <Sub title="Assumptions" />
                <Bullets items={r.requirements.assumptions} />
                <Sub title="Technical risks" />
                <Table cols={[["risk", "Risk"], ["mitigation", "Mitigation"]]} rows={r.requirements.tech_risks} />
              </Sec>
              <Sec title="Open items and proposed values">
                <Table cols={[["item", "Open item"], ["proposed", "Proposed value, to confirm"]]} rows={r.requirements.open_items} />
              </Sec>
              <Sec title="Glossary">
                <Table cols={[["term", "Term"], ["meaning", "Meaning"]]} rows={r.requirements.glossary} />
              </Sec>
            </>
          )}
        </Part>

        {/* ------------------------------------------------ Part III */}
        <Part id="part-3" label="Part III" title="Action register">
          <Sec title="Decisions and items from the session">
            <Table cols={[["item", "Item"], ["type", "Type"], ["owner", "Owner"], ["needed_by", "Needed by"], ["status", "Status"]]} rows={t.items} empty="None captured." />
          </Sec>
          {r && (
            <>
              <Sec title="Committed in the session"><Table cols={[["action", "Action"], ["owner", "Owner"], ["due", "Due"]]} rows={r.actions.committed} /></Sec>
              <Sec title="Next 30 days"><Table cols={[["action", "Action"], ["owner", "Owner"], ["due", "Due"]]} rows={r.actions.next_30} /></Sec>
              <Sec title="After that"><Table cols={[["action", "Action"], ["owner", "Owner"], ["due", "Due"]]} rows={r.actions.after} /></Sec>
              <Sec title="What vendors owe us"><Table cols={[["vendor", "Vendor"], ["owes", "What they owe"], ["status", "Status"]]} rows={r.actions.vendors} /></Sec>
            </>
          )}
        </Part>
      </article>
    </div>
  );
}

/* ---- document building blocks ----------------------------------------- */

function groupBy<T>(list: T[], key: (x: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return [...m];
}

const WAVE_ORDER = ["Wave 1", "Wave 2", "Wave 3", "Later", ""];
const PRIORITY_ORDER = ["Critical", "High", "Medium", "Low", ""];
function sortByWave(rows: Row[]) {
  return [...rows].sort(
    (a, b) =>
      WAVE_ORDER.indexOf(a.wave ?? "") - WAVE_ORDER.indexOf(b.wave ?? "") ||
      PRIORITY_ORDER.indexOf(a.priority ?? "") - PRIORITY_ORDER.indexOf(b.priority ?? "") ||
      (a.system ?? "").localeCompare(b.system ?? ""),
  );
}

function Part({ id, label, title, children }: { id: string; label: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-8 break-before-page">
      <div className="border-l-4 border-primary pl-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{label}</p>
        <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 break-inside-avoid-page">
      <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
      {children}
    </section>
  );
}

function Sub({ title }: { title: string }) {
  return <h4 className="pt-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h4>;
}

function Paras({ text }: { text: string }) {
  if (!text?.trim()) return null;
  return (
    <>
      {text.split(/\n\s*\n/).map((p, i) => (
        <p key={i}>{p.trim()}</p>
      ))}
    </>
  );
}

function Bullets({ items }: { items: string[] }) {
  if (!items?.length) return null;
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

function Steps({ items }: { items: string[] }) {
  if (!items?.length) return null;
  return (
    <ol className="space-y-2">
      {items.map((x, i) => (
        <li key={i} className="flex gap-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
          <span>{x}</span>
        </li>
      ))}
    </ol>
  );
}

function Table({ cols, rows, empty = "" }: { cols: [string, string][]; rows: Row[] | Record<string, string>[]; empty?: string }) {
  if (!rows?.length) return empty ? <p className="text-sm text-muted-foreground">{empty}</p> : null;
  return (
    <div className="overflow-x-auto rounded-xl border border-border print:overflow-visible">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            {cols.map(([k, label]) => (
              <th key={k} className="px-3 py-2 font-semibold">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border align-top">
              {cols.map(([k], j) => (
                <td key={k} className={j === 0 ? "px-3 py-2 font-medium" : "px-3 py-2"}>
                  {r[k] || ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
