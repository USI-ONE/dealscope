import Link from "next/link";
import { Check, CircleHelp, FileText, Play, Send } from "lucide-react";
import { ProgressRing } from "@/components/discovery/status-pill";
import { cn } from "@/lib/utils";

type Rec = { tableKey: string; data: Record<string, string> };

/** Overview for a Data Discovery session: run it, confirm it, produce the findings report. */
export function DataSessionSteps({
  projectId,
  progress,
  nextSection,
  finished,
  requests,
  reportDrafted,
  records,
}: {
  projectId: string;
  progress: { pct: number; done: number; total: number; followUps: number };
  nextSection: string;
  finished: boolean;
  requests: { sent: number; answered: number };
  reportDrafted: Date | null;
  records: Rec[];
}) {
  const base = `/discovery/${projectId}`;
  const of = (t: string) => records.filter((r) => r.tableKey === t).map((r) => r.data);
  const sources = of("sources");
  const kpis = of("kpis");
  const items = of("items");
  const stats = [
    { label: "Data sources", value: sources.length, sub: `${sources.filter((s) => s.priority === "Critical" || s.priority === "High").length} critical / high` },
    { label: "With access", value: sources.filter((s) => s.access_status === "Have access").length, sub: `${sources.filter((s) => s.access_status === "Blocked").length} blocked` },
    { label: "KPIs", value: kpis.length, sub: `${kpis.filter((k) => k.status === "Agreed").length} agreed` },
    { label: "Open items", value: items.filter((i) => i.status !== "Done").length, sub: `${items.filter((i) => i.type === "Decision" && i.status !== "Done").length} decisions` },
  ];
  const linkCls = (primary?: boolean) =>
    cn(
      "mt-auto inline-flex h-10 w-fit items-center gap-1.5 rounded-full px-4 text-sm font-semibold active:scale-[0.98]",
      primary ? "bg-primary text-primary-foreground" : "border border-border bg-background",
    );

  return (
    <div className="space-y-3">
      <ol className="grid gap-3 sm:grid-cols-3">
        <Step n={1} title="Run the session" done={finished}>
          <div className="flex items-center gap-3">
            <ProgressRing pct={progress.pct} size={52} stroke={5} />
            <p className="text-sm text-muted-foreground">
              {progress.done} of {progress.total} captured
            </p>
          </div>
          <Link href={`${base}/s/${nextSection}`} className={linkCls(!finished)}>
            <Play className="size-4" /> {progress.done === 0 ? "Start the session" : finished ? "Review answers" : "Continue"}
          </Link>
        </Step>
        <Step n={2} title="Confirm the details" done={progress.followUps === 0 && progress.done > 0}>
          <p className="text-sm text-muted-foreground">
            {progress.followUps ? `${progress.followUps} item${progress.followUps === 1 ? "" : "s"} still to confirm.` : "Nothing left to confirm."}{" "}
            {requests.sent ? `${requests.sent} request${requests.sent === 1 ? "" : "s"} sent${requests.answered ? `, ${requests.answered} answered` : ""}.` : ""}
          </p>
          {progress.followUps > 0 && (
            <div className="mt-auto flex flex-wrap gap-2">
              <Link href={`${base}/requests`} className={linkCls()}>
                <Send className="size-4" /> Ask the client
              </Link>
              <Link href={`${base}/follow-ups`} className={linkCls()}>
                <CircleHelp className="size-4" /> Follow-ups
              </Link>
            </div>
          )}
        </Step>
        <Step n={3} title="Findings & recommendation" done={!!reportDrafted}>
          <p className="text-sm text-muted-foreground">
            {reportDrafted
              ? `Drafted ${reportDrafted.toLocaleDateString(undefined, { month: "short", day: "numeric" })}.`
              : "Briefing, requirements and scope, and the action register."}
          </p>
          <Link href={`${base}/findings`} className={linkCls(finished && !reportDrafted)}>
            <FileText className="size-4" /> {reportDrafted ? "Open report" : "Build the report"}
          </Link>
        </Step>
      </ol>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <p className="text-2xl font-bold tabular-nums">{s.value}</p>
            <p className="text-sm font-medium">{s.label}</p>
            <p className="text-xs text-muted-foreground">{s.sub}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold",
            done ? "bg-emerald-600 text-white" : "bg-foreground text-background",
          )}
        >
          {done ? <Check className="size-4" /> : n}
        </span>
        <p className="text-[15px] font-semibold">{title}</p>
      </div>
      {children}
    </li>
  );
}
