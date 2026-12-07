"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardCheck, Link2, RefreshCw, Unlink } from "lucide-react";
import { toast } from "sonner";
import { linkSiteWalk, syncSiteWalks, unlinkSiteWalk } from "@/server/actions/discovery-diligence";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export type LinkedWalk = {
  id: string;
  name: string;
  status: string;
  grade: string | null;
  score: number | null;
  risks: number;
  tasksOpen: number;
  tasksTotal: number;
  synced: number;
  syncedOpen: number;
};

export type WalkOption = { id: string; label: string; linkedElsewhere: string | null };

const GRADE: Record<string, string> = {
  A: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  B: "bg-lime-500/15 text-lime-700 dark:text-lime-400",
  C: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  D: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  F: "bg-red-500/15 text-red-700 dark:text-red-400",
};

const summarize = (r: { added: number; updated: number; mitigated: number; closed: number }) =>
  [
    r.added && `${r.added} added`,
    r.updated && `${r.updated} updated`,
    r.mitigated && `${r.mitigated} mitigated`,
    r.closed && `${r.closed} closed`,
  ]
    .filter(Boolean)
    .join(", ") || "no changes";

export function SiteWalksCard({
  engagementId,
  walks,
  options,
  canEdit,
}: {
  engagementId: string;
  walks: LinkedWalk[];
  options: WalkOption[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [pick, setPick] = useState("");

  const link = () => {
    if (!pick) return;
    const o = options.find((x) => x.id === pick);
    if (o?.linkedElsewhere && !confirm(`${o.label} is linked to ${o.linkedElsewhere}. Move it to this engagement?`)) return;
    start(async () => {
      const r = await linkSiteWalk({ engagementId, projectId: pick });
      if (r?.serverError) return void toast.error(r.serverError);
      toast.success(`Site walk linked. Findings: ${summarize(r!.data!)}`);
      setPick("");
      router.refresh();
    });
  };

  const unlink = (w: LinkedWalk) => {
    if (!confirm(`Unlink ${w.name}? Findings already pushed stay on this engagement.`)) return;
    start(async () => {
      const r = await unlinkSiteWalk({ projectId: w.id });
      if (r?.serverError) return void toast.error(r.serverError);
      toast.success("Site walk unlinked");
      router.refresh();
    });
  };

  const sync = () =>
    start(async () => {
      const r = await syncSiteWalks({ engagementId });
      if (r?.serverError) return void toast.error(r.serverError);
      toast.success(`Synced ${r!.data!.walks} site walk${r!.data!.walks === 1 ? "" : "s"}: ${summarize(r!.data!)}`);
      router.refresh();
    });

  return (
    <Card id="site-walks">
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider">
              <ClipboardCheck className="size-4" /> Site walks
            </h3>
            <p className="mt-1 max-w-xl text-xs text-muted-foreground">
              On-site walks for this deal. Their risks and scored findings are pushed into Findings below, and are
              marked mitigated as the walk&apos;s remediation tasks close.
            </p>
          </div>
          {canEdit && walks.length > 0 && (
            <Button size="sm" variant="outline" onClick={sync} disabled={pending}>
              <RefreshCw className={`mr-1 size-3.5 ${pending ? "animate-spin" : ""}`} /> Sync findings
            </Button>
          )}
        </div>

        {walks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            No site walks linked yet.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {walks.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <span
                  className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-lg font-black ${
                    w.grade ? GRADE[w.grade] ?? "" : "bg-muted text-muted-foreground"
                  }`}
                  title={w.score != null ? `Score ${w.score}` : "Not assessed"}
                >
                  {w.grade ?? "–"}
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={`/discovery/${w.id}`} className="font-medium underline-offset-2 hover:underline">
                    {w.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {w.risks} risk{w.risks === 1 ? "" : "s"} logged · {w.tasksTotal ? `${w.tasksTotal - w.tasksOpen}/${w.tasksTotal} remediation tasks closed` : "no remediation plan"} ·{" "}
                    {w.synced ? `${w.synced} findings pushed (${w.syncedOpen} open)` : "not synced yet"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/discovery/${w.id}/remediation`}>Remediation</Link>
                  </Button>
                  {canEdit && (
                    <Button size="sm" variant="ghost" onClick={() => unlink(w)} disabled={pending} aria-label="Unlink">
                      <Unlink className="size-3.5" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {canEdit && options.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={pick}
              onChange={(e) => setPick(e.target.value)}
              className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
              aria-label="Site walk to link"
            >
              <option value="">Link a site walk…</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                  {o.linkedElsewhere ? ` (linked to ${o.linkedElsewhere})` : ""}
                </option>
              ))}
            </select>
            <Button size="sm" onClick={link} disabled={pending || !pick}>
              <Link2 className="mr-1 size-3.5" /> Link
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
