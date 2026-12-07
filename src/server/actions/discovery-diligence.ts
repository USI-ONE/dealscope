"use server";

/**
 * Link site walks to Business Diligence engagements and push each walk's
 * findings into the engagement (see lib/discovery/diligence-sync.ts).
 */
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { diligenceEngagements, discoveryProjects } from "@/db/schema";
import { syncWalkFindings, type SyncResult } from "@/lib/discovery/diligence-sync";
import { getProject } from "@/lib/discovery/load";
import { authedAction, authorize, PublicError } from "@/server/safe-action";

async function engagementInOrg(engagementId: string, organizationId: string) {
  const e = await db.query.diligenceEngagements.findFirst({
    where: and(eq(diligenceEngagements.id, engagementId), eq(diligenceEngagements.organizationId, organizationId)),
    columns: { id: true },
  });
  if (!e) throw new PublicError("Engagement not found");
}

function refresh(engagementId: string | null, projectId: string) {
  if (engagementId) revalidatePath(`/diligence/${engagementId}`);
  revalidatePath(`/discovery/${projectId}`);
  revalidatePath("/discovery");
}

/** Link a walk to an engagement (moving it if it was linked elsewhere), then sync. */
export const linkSiteWalk = authedAction
  .schema(z.object({ engagementId: z.string().uuid(), projectId: z.string().uuid() }))
  .action(async ({ parsedInput, ctx }) => {
    await authorize("update", "diligence");
    await authorize("update", "project");
    await engagementInOrg(parsedInput.engagementId, ctx.organization.id);
    const p = await getProject(parsedInput.projectId, ctx.organization.id);
    if (!p) throw new PublicError("Site walk not found");
    const previous = p.engagementId;
    await db
      .update(discoveryProjects)
      .set({ engagementId: parsedInput.engagementId, updatedAt: new Date() })
      .where(eq(discoveryProjects.id, p.id));
    const result = await syncWalkFindings({ ...p, engagementId: parsedInput.engagementId });
    if (previous && previous !== parsedInput.engagementId) revalidatePath(`/diligence/${previous}`);
    refresh(parsedInput.engagementId, p.id);
    return result;
  });

/** Unlink a walk. Findings already pushed stay on the engagement. */
export const unlinkSiteWalk = authedAction
  .schema(z.object({ projectId: z.string().uuid() }))
  .action(async ({ parsedInput, ctx }) => {
    await authorize("update", "diligence");
    await authorize("update", "project");
    const p = await getProject(parsedInput.projectId, ctx.organization.id);
    if (!p) throw new PublicError("Site walk not found");
    await db
      .update(discoveryProjects)
      .set({ engagementId: null, updatedAt: new Date() })
      .where(eq(discoveryProjects.id, p.id));
    refresh(p.engagementId, p.id);
    return { ok: true };
  });

/** Re-push every linked walk's findings into the engagement. */
export const syncSiteWalks = authedAction
  .schema(z.object({ engagementId: z.string().uuid() }))
  .action(async ({ parsedInput, ctx }) => {
    await authorize("update", "diligence");
    await engagementInOrg(parsedInput.engagementId, ctx.organization.id);
    const walks = await db
      .select()
      .from(discoveryProjects)
      .where(
        and(
          eq(discoveryProjects.organizationId, ctx.organization.id),
          eq(discoveryProjects.engagementId, parsedInput.engagementId),
        ),
      );
    const total: SyncResult = { added: 0, updated: 0, mitigated: 0, closed: 0 };
    for (const w of walks) {
      const r = await syncWalkFindings(w);
      total.added += r.added;
      total.updated += r.updated;
      total.mitigated += r.mitigated;
      total.closed += r.closed;
    }
    revalidatePath(`/diligence/${parsedInput.engagementId}`);
    return { walks: walks.length, ...total };
  });
