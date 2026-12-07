"use server";

/**
 * Link site walks to Business Diligence engagements. A linked walk feeds the
 * engagement's questions (see lib/discovery/diligence-sync.ts); a walk with no
 * engagement stands on its own under its client.
 */
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { diligenceEngagements, discoveryProjects } from "@/db/schema";
import { feedEngagementFromWalks } from "@/lib/discovery/diligence-sync";
import { getProject } from "@/lib/discovery/load";
import { authedAction, authorize, PublicError } from "@/server/safe-action";

async function engagementInOrg(engagementId: string, organizationId: string) {
  const e = await db.query.diligenceEngagements.findFirst({
    where: and(eq(diligenceEngagements.id, engagementId), eq(diligenceEngagements.organizationId, organizationId)),
    columns: { id: true },
  });
  if (!e) throw new PublicError("Engagement not found");
}

function refresh(engagementIds: Array<string | null>, projectId: string) {
  for (const e of engagementIds) if (e) revalidatePath(`/diligence/${e}`);
  revalidatePath(`/discovery/${projectId}`);
  revalidatePath("/discovery");
}

/** Link a walk to an engagement (moving it if linked elsewhere), then fill the engagement's questions. */
export const linkSiteWalk = authedAction
  .schema(z.object({ engagementId: z.string().uuid(), projectId: z.string().uuid() }))
  .action(async ({ parsedInput, ctx }) => {
    await authorize("update", "diligence");
    await authorize("update", "project");
    await engagementInOrg(parsedInput.engagementId, ctx.organization.id);
    const p = await getProject(parsedInput.projectId, ctx.organization.id);
    if (!p) throw new PublicError("Site walk not found");
    await db
      .update(discoveryProjects)
      .set({ engagementId: parsedInput.engagementId, updatedAt: new Date() })
      .where(eq(discoveryProjects.id, p.id));
    const result = await feedEngagementFromWalks(parsedInput.engagementId, ctx.organization.id);
    if (p.engagementId && p.engagementId !== parsedInput.engagementId)
      await feedEngagementFromWalks(p.engagementId, ctx.organization.id);
    refresh([parsedInput.engagementId, p.engagementId], p.id);
    return result;
  });

/** Unlink a walk. Answers it already filled stay; the rest re-combine from the remaining walks. */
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
    if (p.engagementId) await feedEngagementFromWalks(p.engagementId, ctx.organization.id);
    refresh([p.engagementId], p.id);
    return { ok: true };
  });

/** Re-fill the engagement's questions from its linked walks. */
export const syncSiteWalks = authedAction
  .schema(z.object({ engagementId: z.string().uuid() }))
  .action(async ({ parsedInput, ctx }) => {
    await authorize("update", "diligence");
    await engagementInOrg(parsedInput.engagementId, ctx.organization.id);
    const r = await feedEngagementFromWalks(parsedInput.engagementId, ctx.organization.id);
    revalidatePath(`/diligence/${parsedInput.engagementId}`);
    return r;
  });
