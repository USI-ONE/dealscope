"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { generateDataReport } from "@/server/actions/discovery-data-report";
import { cn } from "@/lib/utils";

/** Draft / redraft the findings report, with optional points to emphasise. Takes a few minutes. */
export function DataReportControls({ projectId, label, guidance: saved, primary }: { projectId: string; label: string; guidance: string; primary: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(!!saved);
  const [guidance, setGuidance] = useState(saved);
  return (
    <div className="flex w-full flex-col items-end gap-2 print:hidden">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => setOpen((o) => !o)} className="h-10 rounded-full border border-border bg-card px-4 text-sm font-medium">
          {open ? "Hide emphasis" : "Points to emphasise"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await generateDataReport({ projectId, guidance: guidance.trim() || undefined });
              if (r?.serverError) return void toast.error(r.serverError);
              toast.success("Report drafted");
              router.refresh();
            })
          }
          className={cn(
            "inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold disabled:opacity-60",
            primary ? "bg-violet-600 text-white" : "border border-border bg-card text-foreground",
          )}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {pending ? "Drafting… (2 to 4 minutes)" : label}
        </button>
      </div>
      {open && (
        <textarea
          value={guidance}
          onChange={(e) => setGuidance(e.target.value)}
          maxLength={3000}
          placeholder="e.g. Lead with not waiting for the ERP migration. Keep the voice agent as a pilot only."
          className="min-h-24 w-full max-w-xl rounded-xl border border-input bg-background p-3 text-sm"
        />
      )}
    </div>
  );
}
