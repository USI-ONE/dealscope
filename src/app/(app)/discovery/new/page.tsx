import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth-helpers";
import { loadProjectFormOptions } from "@/lib/discovery/form-options";
import { ProjectForm } from "@/components/discovery/project-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "New site walk" };

export default async function NewDiscoveryPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string; type?: string }>;
}) {
  const ctx = await requirePermission("update", "project");
  const options = await loadProjectFormOptions(ctx.organization.id);
  const { company, type } = await searchParams;
  const defaultClientId = options.clients.some((c) => c.id === company) ? company : undefined;
  const data = type === "data";
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Link href={data ? "/data-discovery" : "/discovery"} className="inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground">
        <ChevronLeft className="size-4" /> {data ? "Data Discovery" : "Site Walks"}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{data ? "New data discovery session" : "New site walk"}</h1>
        <p className="text-sm text-muted-foreground">
          {data
            ? "Every data source, its owner and priority, the KPIs they want and how data moves today, captured with the client in one session. Produces the Findings and Recommendation report."
            : "Pre-install discovery checklist — 28 sections. You can fill it in any order, offline, and come back later."}
        </p>
      </div>
      <ProjectForm {...options} defaultClientId={defaultClientId} kind={data ? "data" : "walk"} />
    </div>
  );
}
