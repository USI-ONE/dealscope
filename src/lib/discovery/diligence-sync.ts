/**
 * Push a site walk's findings into its linked Business Diligence engagement.
 *
 * Two kinds of walk output become diligence findings:
 *   - logged risks (the walk's Risks table)       walk:<projectId>:risk:<recordId>
 *   - scored assessment findings (A-F scorecard)  walk:<projectId>:finding:<findingId>
 *
 * Each synced finding carries `source_ref`, so running the sync again updates
 * it rather than adding a copy. Status only ever moves forward from "open":
 *   - the walk's remediation task for it is done  -> "mitigated"
 *   - it no longer exists on the walk             -> "closed"
 * Anything the deal team has already moved off "open" is left alone, and
 * nothing is ever deleted.
 */
import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { diligenceFindings, type DiscoveryProject } from "@/db/schema";
import { AREAS } from "./assessment";
import { loadSiteAssessment } from "./assessment-store";

type Severity = "critical" | "high" | "medium" | "low" | "info";

const PREFIX: Record<Severity, string> = { critical: "CF", high: "HF", medium: "MF", low: "LF", info: "IF" };
const RISK_SEVERITY: Record<string, Severity> = { Blocker: "critical", High: "high", Medium: "medium", Low: "low" };
const AREA_TITLE: Record<string, string> = Object.fromEntries(AREAS.map((a) => [a.key, a.title]));

type Item = { ref: string; title: string; narrative: string; severity: Severity; immediate: boolean; resolved: boolean };

export type SyncResult = { added: number; updated: number; mitigated: number; closed: number };

/** The walk's site name, falling back to the walk name. */
function siteName(project: DiscoveryProject, answers: Map<string, { value?: { v?: unknown } | null }>) {
  const v = answers.get("cover.site_name")?.value?.v;
  return (typeof v === "string" && v.trim()) || project.name;
}

export async function syncWalkFindings(project: DiscoveryProject): Promise<SyncResult> {
  const result: SyncResult = { added: 0, updated: 0, mitigated: 0, closed: 0 };
  const engagementId = project.engagementId;
  if (!engagementId) return result;

  const { assessment, data } = await loadSiteAssessment(project);
  const site = siteName(project, data.answers);
  const base = `walk:${project.id}:`;

  const items: Item[] = [];
  for (const r of data.recordRows) {
    if (r.tableKey !== "risks") continue;
    const d = r.data as Record<string, string | undefined>;
    const title = (d.risk ?? "").trim();
    if (!title) continue;
    items.push({
      ref: `${base}risk:${r.id}`,
      title,
      narrative: [`From site walk: ${site}${d.area ? ` (${d.area})` : ""}.`, d.notes?.trim()].filter(Boolean).join("\n\n"),
      severity: RISK_SEVERITY[d.level ?? ""] ?? "medium",
      immediate: d.level === "Blocker",
      resolved: false,
    });
  }
  for (const area of assessment.areas) {
    for (const f of area.findings) {
      items.push({
        ref: `${base}finding:${f.id}`,
        title: f.text,
        narrative: `From site walk: ${site} (${AREA_TITLE[area.key] ?? area.key}).\n\nRecommended: ${f.action}.`,
        severity: f.points >= 30 ? "high" : f.points >= 15 ? "medium" : "low",
        immediate: false,
        resolved: f.resolved,
      });
    }
  }

  const all = await db
    .select({ id: diligenceFindings.id, refCode: diligenceFindings.refCode, sourceRef: diligenceFindings.sourceRef, status: diligenceFindings.status })
    .from(diligenceFindings)
    .where(eq(diligenceFindings.engagementId, engagementId));
  const bySource = new Map(all.filter((f) => f.sourceRef?.startsWith(base)).map((f) => [f.sourceRef!, f]));

  // Next free ref code per severity (HF-01, MF-02, ...), matching manual findings.
  const next: Record<string, number> = {};
  for (const f of all) {
    const m = f.refCode.match(/^([A-Z]F)-(\d+)$/);
    if (m) next[m[1]] = Math.max(next[m[1]] ?? 0, parseInt(m[2], 10));
  }
  const refCode = (s: Severity) => {
    const p = PREFIX[s];
    next[p] = (next[p] ?? 0) + 1;
    return `${p}-${String(next[p]).padStart(2, "0")}`;
  };

  const seen = new Set<string>();
  for (const it of items) {
    seen.add(it.ref);
    const have = bySource.get(it.ref);
    if (!have) {
      await db.insert(diligenceFindings).values({
        organizationId: project.organizationId,
        engagementId,
        refCode: refCode(it.severity),
        severity: it.severity,
        title: it.title,
        narrative: it.narrative,
        status: it.resolved ? "mitigated" : "open",
        immediate: it.immediate,
        sourceRef: it.ref,
        sourceProjectId: project.id,
      });
      result.added++;
      continue;
    }
    const mitigate = it.resolved && have.status === "open";
    await db
      .update(diligenceFindings)
      .set({
        title: it.title,
        narrative: it.narrative,
        severity: it.severity,
        immediate: it.immediate,
        ...(mitigate ? { status: "mitigated" as const } : {}),
        updatedAt: new Date(),
      })
      .where(eq(diligenceFindings.id, have.id));
    if (mitigate) result.mitigated++;
    else result.updated++;
  }

  // Gone from the walk (risk deleted, finding fixed in the data): close it.
  for (const [ref, f] of bySource) {
    if (seen.has(ref) || f.status !== "open") continue;
    await db
      .update(diligenceFindings)
      .set({ status: "closed", updatedAt: new Date() })
      .where(eq(diligenceFindings.id, f.id));
    result.closed++;
  }
  return result;
}

/** Synced findings on an engagement, grouped by the walk they came from. */
export async function syncedFindingCounts(engagementId: string) {
  const rows = await db
    .select({ projectId: diligenceFindings.sourceProjectId, status: diligenceFindings.status })
    .from(diligenceFindings)
    .where(and(eq(diligenceFindings.engagementId, engagementId), isNotNull(diligenceFindings.sourceProjectId)));
  const out = new Map<string, { total: number; open: number }>();
  for (const r of rows) {
    const c = out.get(r.projectId!) ?? { total: 0, open: 0 };
    c.total++;
    if (r.status === "open") c.open++;
    out.set(r.projectId!, c);
  }
  return out;
}
