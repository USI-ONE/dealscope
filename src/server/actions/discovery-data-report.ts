"use server";

/** Draft (or redraft) the Findings and Recommendation for a Data Discovery session. */
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clients } from "@/db/schema";
import { isAiConfigured } from "@/lib/ai/anthropic";
import { saveReport } from "@/lib/discovery/assessment-store";
import { dataFacts } from "@/lib/discovery/data-report";
import { DATA_REPORT_MODEL, writeDataReport } from "@/lib/discovery/data-report-ai";
import { getProject, loadProjectData } from "@/lib/discovery/load";
import { isDataDiscovery } from "@/lib/discovery/templates";
import { aiGuard } from "@/lib/security/ai-guard";
import { authedAction, authorize, PublicError } from "@/server/safe-action";

export const generateDataReport = authedAction
  .schema(z.object({ projectId: z.string().uuid(), guidance: z.string().max(3000).optional() }))
  .action(async ({ parsedInput, ctx }) => {
    await authorize("update", "project");
    await aiGuard(ctx);
    if (!isAiConfigured()) throw new PublicError("AI isn't configured (ANTHROPIC_API_KEY).");
    const project = await getProject(parsedInput.projectId, ctx.organization.id);
    if (!project || !isDataDiscovery(project.templateKey)) throw new PublicError("Data discovery session not found");

    const data = await loadProjectData(project);
    const sources = data.recordRows.filter((r) => r.tableKey === "sources").length;
    if (sources === 0) throw new PublicError("Add at least one data source before drafting the report.");
    const client = project.clientId
      ? await db.query.clients.findFirst({ where: eq(clients.id, project.clientId), columns: { name: true } })
      : null;
    const cover = data.answers.get("cover.client_name")?.value?.v;
    const { facts, sourceHash } = dataFacts(project, data, client?.name ?? (typeof cover === "string" ? cover : null));

    const report = await writeDataReport(facts, parsedInput.guidance);
    await saveReport({
      organizationId: ctx.organization.id,
      kind: "data",
      key: project.id,
      sourceHash,
      content: report,
      model: DATA_REPORT_MODEL,
      membershipId: ctx.membership.id,
    });
    revalidatePath(`/discovery/${project.id}/findings`);
    revalidatePath(`/discovery/${project.id}`);
    return { ok: true };
  });
