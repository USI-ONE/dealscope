import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Building2, Camera, ChevronRight, ClipboardList, LayoutGrid, Plus } from "lucide-react";
import { db } from "@/db";
import { clients } from "@/db/schema";
import { canCtx, requireRole } from "@/lib/auth-helpers";
import { listProjectsWithProgress } from "@/lib/discovery/load";
import { isDataDiscovery } from "@/lib/discovery/templates";
import { DiscoveryStatusPill, ProgressRing } from "@/components/discovery/status-pill";

/**
 * Company-grouped list shared by Site Walks (/discovery) and Data Discovery
 * (/data-discovery). Both run on the same capture engine; the template key
 * decides which list a project belongs to.
 */
export async function WalkList({ kind }: { kind: "walk" | "data" }) {
  const ctx = await requireRole("member");
  const canEdit = canCtx("update", "project", ctx);
  const data = kind === "data";
  const rows = (await listProjectsWithProgress(ctx.organization.id)).filter((r) => isDataDiscovery(r.project.templateKey) === data);
  const noun = data ? "session" : "walk";
  const newHref = data ? "/discovery/new?type=data" : "/discovery/new";

  const companies = await db
    .select({ id: clients.id, name: clients.name })
    .from(clients)
    .where(and(eq(clients.organizationId, ctx.organization.id), eq(clients.status, "active"), isNull(clients.archivedAt)))
    .orderBy(asc(clients.name));
  const companyName = new Map(companies.map((c) => [c.id, c.name]));

  // One group per company, A–Z; walks without a linked company fall back to
  // the cover-page company name, then to "No company".
  const isOpen = (s: string) => ["planning", "in_progress", "review"].includes(s);
  const groups = new Map<string, { key: string; name: string; companyId: string | null; walks: typeof rows }>();
  for (const c of companies) groups.set(c.id, { key: c.id, name: c.name, companyId: c.id, walks: [] });
  for (const r of rows) {
    const id = r.project.clientId && companyName.has(r.project.clientId) ? r.project.clientId : null;
    const name = id ? companyName.get(id)! : r.subtitle ? r.title : "No company";
    const key = id ?? `name:${name.toLowerCase()}`;
    if (!groups.has(key)) groups.set(key, { key, name, companyId: null, walks: [] });
    groups.get(key)!.walks.push(r);
  }
  const siteOf = (r: (typeof rows)[number]) => r.subtitle || r.title;
  const grouped = [...groups.values()]
    .map((g) => ({
      ...g,
      walks: [...g.walks].sort(
        (a, b) => Number(isOpen(b.project.status)) - Number(isOpen(a.project.status)) || siteOf(a).localeCompare(siteOf(b), undefined, { numeric: true }),
      ),
    }))
    .sort((a, b) => (a.name === "No company" ? 1 : b.name === "No company" ? -1 : a.name.localeCompare(b.name)));

  const Card = ({ r }: { r: (typeof rows)[number] }) => (
    <Link
      href={`/discovery/${r.project.id}`}
      className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm transition active:scale-[0.99] hover:border-foreground/20"
    >
      <ProgressRing pct={r.progress.pct} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{siteOf(r)}</p>
        {r.project.siteAddress && <p className="truncate text-[13px] text-muted-foreground">{r.project.siteAddress}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <DiscoveryStatusPill status={r.project.status} />
          {!data && (
            <>
              <span className="flex items-center gap-1">
                <Camera className="size-3.5" /> {r.photos}
              </span>
              <span>
                {r.progress.requiredPhotosDone}/{r.progress.requiredPhotos} required shots
              </span>
            </>
          )}
          {r.progress.followUps > 0 && <span className="text-amber-600">{r.progress.followUps} follow-ups</span>}
          {r.project.scheduledDate && <span>{r.project.scheduledDate}</span>}
        </div>
      </div>
    </Link>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{data ? "Data Discovery" : "Site Walks"}</h1>
          <p className="text-sm text-muted-foreground">
            {data
              ? "Data workflow and intelligence sessions: every source, owner, KPI and hand-off, then the findings and recommendation."
              : "Pre-install walkthroughs — built for your phone, works offline."}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
        {!data && rows.length >= 2 && (
          <Link
            href="/discovery/portfolio"
            className="flex h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[15px] font-medium active:scale-95"
          >
            <LayoutGrid className="size-5" /> Portfolio
          </Link>
        )}
        {canEdit && (
          <Link
            href={newHref}
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-[15px] font-semibold text-primary-foreground active:scale-95"
          >
            <Plus className="size-5" /> New {noun}
          </Link>
        )}
        </div>
      </div>

      {rows.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border p-5 sm:p-10 text-center">
          <ClipboardList className="size-8 text-muted-foreground" />
          <p className="text-[15px] font-medium">{data ? "No data discovery sessions yet" : "No site walks yet"}</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {data
              ? "Sit down with the client's leaders and system owners. Capture every data source, who owns it, the KPIs they want and how data moves today."
              : "Start a walk before any rip-and-replace. Capture every closet, drop, device and door — with photos — so the install team can scope without a second visit."}
          </p>
        </div>
      )}

      {rows.length > 0 &&
        grouped.map((g) => {
          const open = g.walks.filter((r) => isOpen(r.project.status)).length;
          return (
            <details key={g.key} open className="group space-y-2">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                <Building2 className="size-4 shrink-0 text-muted-foreground" />
                <h2 className="flex-1 truncate text-[15px] font-semibold">{g.name}</h2>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {g.walks.length ? `${g.walks.length} ${noun}${g.walks.length === 1 ? "" : "s"}${open && open < g.walks.length ? ` · ${open} active` : ""}` : `No ${noun}s yet`}
                </span>
              </summary>
              <div className="space-y-2 pl-1 sm:pl-6">
                {g.walks.map((r) => (
                  <Card key={r.project.id} r={r} />
                ))}
                {!g.walks.length && canEdit && g.companyId && (
                  <Link
                    href={`${newHref}${data ? "&" : "?"}company=${g.companyId}`}
                    className="flex min-h-11 items-center gap-1.5 rounded-2xl border border-dashed border-border px-4 text-sm text-muted-foreground"
                  >
                    <Plus className="size-4" /> Start a {noun} for {g.name}
                  </Link>
                )}
              </div>
            </details>
          );
        })}
    </div>
  );
}
