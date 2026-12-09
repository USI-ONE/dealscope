/**
 * Data Discovery session -> report inputs.
 *
 * `dataFacts` flattens everything captured in the session into plain text for
 * the model. `dataTables` returns the captured tables as-is, so the report's
 * source inventory, KPI tables and source-of-truth decisions show exactly what
 * the client said, never a model's paraphrase.
 */
import "server-only";
import type { DiscoveryProject } from "@/db/schema";
import { fingerprint } from "./assessment";
import type { loadProjectData } from "./load";
import { answerToText, sectionFields } from "./templates";

type Data = Awaited<ReturnType<typeof loadProjectData>>;
export type Row = Record<string, string>;

function rowsOf(data: Data, table: string): Row[] {
  return data.recordRows
    .filter((r) => r.tableKey === table)
    .map((r) =>
      Object.fromEntries(
        Object.entries(r.data as Record<string, unknown>).map(([k, v]) => [k, v == null ? "" : String(v).trim()]),
      ),
    );
}

export function dataTables(data: Data) {
  return {
    attendees: rowsOf(data, "attendees"),
    objectives: rowsOf(data, "objectives"),
    sources: rowsOf(data, "sources"),
    reports: rowsOf(data, "reports"),
    kpis: rowsOf(data, "kpis"),
    truth: rowsOf(data, "truth"),
    flows: rowsOf(data, "flows"),
    alerts: rowsOf(data, "alerts"),
    aiCases: rowsOf(data, "ai_cases"),
    items: rowsOf(data, "items"),
  };
}
export type DataTables = ReturnType<typeof dataTables>;

/** Plain-text session record for the model, plus a fingerprint to spot a stale report. */
export function dataFacts(project: DiscoveryProject, data: Data, clientName: string | null) {
  const out: string[] = [];
  out.push(`Client: ${clientName || "(not recorded)"}`);
  out.push(`Session: ${project.name}${project.scheduledDate ? `, held ${project.scheduledDate}` : ""}`);

  for (const section of data.template.sections) {
    const lines: string[] = [];
    for (const f of sectionFields(section)) {
      if (f.type === "photo") continue;
      const st = data.answers.get(f.questionKey);
      const text = answerToText(f, st);
      if (!text && !st?.notes) continue;
      const followUp = st?.value?.followUp ? " [still to confirm]" : "";
      lines.push(`- ${f.label}: ${text || "(blank)"}${followUp}${st?.notes ? ` (note: ${st.notes})` : ""}`);
    }
    for (const block of section.blocks) {
      if (block.kind !== "table") continue;
      const t = block.table;
      const rows = rowsOf(data, t.key);
      if (!rows.length) continue;
      lines.push(`${t.title} (${rows.length}):`);
      for (const r of rows) {
        const cells = t.columns
          .filter((c) => r[c.key])
          .map((c) => `${c.label}: ${r[c.key]}`)
          .join("; ");
        lines.push(`  * ${cells}`);
      }
    }
    if (lines.length) out.push(`\n## ${section.title}\n${lines.join("\n")}`);
  }
  const facts = out.join("\n");
  return { facts, sourceHash: fingerprint(facts) };
}
