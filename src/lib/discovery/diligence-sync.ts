/**
 * Site walks feed the Business Diligence questionnaire.
 *
 * When a walk is linked to an engagement, what was observed on site answers
 * the engagement's IT and Facilities questions (ISP, firewall, Wi-Fi, phones,
 * security systems, building systems...). With several walks linked, answers
 * are combined one line per site.
 *
 * Walk-filled answers carry source = 'site_walk'. A re-sync only rewrites
 * those; once the deal team edits an answer (setEngagementResponse clears the
 * source) it is theirs and the walk never touches it again. Walks with no
 * engagement stand on their own under their client and feed nothing.
 */
import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { diligenceEngagementResponses, discoveryProjects, type DiscoveryProject } from "@/db/schema";
import { loadProjectData } from "./load";

type Data = Awaited<ReturnType<typeof loadProjectData>>;
type Site = { name: string; data: Data };
type Val = string | number | boolean | string[] | null;

/* ---- reading a walk ---------------------------------------------------- */

function fmt(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (Array.isArray(v)) return v.length ? v.join(", ") : null;
  if (typeof v === "object") {
    const parts = Object.values(v as Record<string, unknown>).filter((x): x is string => typeof x === "string" && !!x.trim());
    return parts.length ? parts.join(", ") : null;
  }
  return String(v).trim() || null;
}

/** A walk answer as text; null when blank, N/A or left as a follow-up. */
function a(s: Site, key: string): string | null {
  const st = s.data.answers.get(key);
  if (!st || st.notApplicable || st.value?.followUp) return null;
  return fmt(st.value?.v);
}
function yes(s: Site, key: string): boolean | null {
  const v = a(s, key);
  return v === "Yes" ? true : v === "No" ? false : null;
}
function rows(s: Site, table: string) {
  return s.data.recordRows.filter((r) => r.tableKey === table).map((r) => r.data as Record<string, unknown>);
}
const join = (...parts: Array<string | null | undefined | false | 0>) => parts.filter(Boolean).join(", ") || null;
const labelled = (label: string, v: string | null) => (v ? `${label}: ${v}` : null);

/** Group rows by make/model with counts: "3 × Yealink T46S, 1 × Polycom". */
function tally(list: Record<string, unknown>[], ...keys: string[]) {
  const counts = new Map<string, number>();
  for (const r of list) {
    const k = keys.map((x) => fmt(r[x])).filter(Boolean).join(" ") || "unspecified";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => `${n} × ${k}`).join(", ") || null;
}

/* ---- the map: engagement question -> what the walk says ----------------- */

type Rule =
  | { key: string; text: (s: Site) => string | null }
  | { key: string; sum: (s: Site) => number | null }
  | { key: string; all: (s: Site) => boolean | null }
  | { key: string; set: (s: Site) => string[] };

const FRAMEWORKS: Array<[string, string]> = [
  ["compliance.hipaa", "HIPAA"], ["compliance.pci", "PCI DSS"], ["compliance.soc2", "SOC 2"],
  ["compliance.iso", "ISO 27001"], ["compliance.cmmc", "CMMC"], ["compliance.nist", "NIST 800-171"],
  ["compliance.ferpa", "FERPA"], ["compliance.glba", "GLBA"], ["compliance.gdpr", "GDPR"],
];

export const WALK_RULES: Rule[] = [
  // Company background
  { key: "company.background.locations", text: (s) => join(
      join(a(s, "cover.street"), a(s, "cover.city_state_zip")),
      a(s, "cover.sqft") && `${a(s, "cover.sqft")} sq ft`,
      a(s, "cover.ownership"), a(s, "cover.site_type")) },
  { key: "company.background.headcount_office_vs_field", text: (s) => join(
      labelled("on site at peak", a(s, "cover.headcount_peak")),
      labelled("in office", a(s, "headcount.in_office")),
      labelled("hybrid", a(s, "headcount.hybrid")),
      labelled("remote", a(s, "headcount.remote")),
      labelled("field", a(s, "headcount.field"))) },

  // Network
  { key: "network.circuits.primary_isp", text: (s) => join(
      a(s, "wan.p_carrier"), a(s, "wan.p_type"), a(s, "wan.p_bandwidth"),
      labelled("contract ends", a(s, "wan.p_contract_end"))) },
  { key: "network.circuits.failover", text: (s) => join(
      a(s, "wan.s_carrier"), a(s, "wan.s_type"), labelled("failover", a(s, "wan.failover"))) },
  { key: "network.firewall.vendor_model", text: (s) => join(a(s, "firewall.fw_model"), labelled("firmware", a(s, "firewall.fw_firmware"))) },
  { key: "network.switching.vendor_model", text: (s) => join(
      labelled("core", a(s, "firewall.core_model")),
      rows(s, "access_switches").length > 0 && `access: ${tally(rows(s, "access_switches"), "make", "model")}`) },
  { key: "network.switching.poe_capacity", text: (s) => labelled("core PoE budget", a(s, "firewall.core_poe")) },
  { key: "network.wireless.vendor_model", text: (s) => join(
      rows(s, "aps").length > 0 && `${rows(s, "aps").length} AP${rows(s, "aps").length === 1 ? "" : "s"}: ${tally(rows(s, "aps"), "make", "model")}`,
      labelled("controller", a(s, "wireless.controller")),
      labelled("dead zones", a(s, "wireless.dead_zones"))) },
  { key: "network.wireless.ssids", text: (s) => a(s, "wireless.ssids") },
  { key: "network.wireless.guest_isolation", all: (s) => yes(s, "firewall.guest_isolation") },
  { key: "network.segmentation.vlans", text: (s) => join(a(s, "firewall.fw_vlans"), labelled("per SSID", a(s, "wireless.ssid_vlans"))) },
  { key: "network.dns.provider", text: (s) => a(s, "wan.dns_registrar") },
  { key: "network.dns.recursive", text: (s) => a(s, "firewall.dns_fwd") },

  // Phones
  { key: "telephony.system.vendor", text: (s) => join(a(s, "voice.pbx"), a(s, "voice.hosting"), a(s, "voice.hosted_vendor")) },
  { key: "telephony.lines.count", sum: (s) => Number(a(s, "voice.seats")) || null },
  { key: "telephony.carriers.providers", text: (s) => join(a(s, "voice.sip_carrier"), a(s, "wan.sip_carrier")) },
  { key: "telephony.fax.method", text: (s) => join(a(s, "voice.fax_lines"), a(s, "printers.fax")) },
  { key: "telephony.mobile.mdm", text: (s) => a(s, "identity.mdm") },

  // Servers, backup, identity, security, apps
  { key: "servers.physical.count", text: (s) => {
      const r = rows(s, "servers");
      return r.length ? `${r.length}: ${r.map((x) => [fmt(x.hostname), fmt(x.role) && `(${fmt(x.role)})`].filter(Boolean).join(" ")).join("; ")}` : null;
    } },
  { key: "backup.tooling.platform", text: (s) => join(a(s, "storage.backup_sw"), labelled("target", a(s, "storage.backup_target"))) },
  { key: "backup.scope.what_is_backed_up", text: (s) => join(
      labelled("endpoints", a(s, "storage.endpoint_backup")), labelled("shadow IT", a(s, "storage.shadow_it"))) },
  { key: "backup.retention.policy", text: (s) => join(labelled("snapshots", a(s, "storage.snapshots")), labelled("offsite", a(s, "storage.offsite"))) },
  { key: "backup.offsite.copy", all: (s) => yes(s, "storage.immutable") },
  { key: "backup.testing.cadence", text: (s) => labelled("last full restore test", a(s, "storage.restore_test")) },
  { key: "identity.directory.dcs_on_prem", text: (s) => join(a(s, "identity.ad_domain"), a(s, "identity.dcs")) },
  { key: "identity.mfa.coverage", text: (s) => a(s, "identity.mfa_pct") && `${a(s, "identity.mfa_pct")}% of users` },
  { key: "identity.conditional_access.policies", text: (s) => {
      const v = yes(s, "identity.conditional_access");
      return v == null ? null : v ? "Yes" : "None in place";
    } },
  { key: "security.edr.product", text: (s) => join(a(s, "identity.antimalware"), yes(s, "identity.edr") === false && "no EDR") },
  { key: "security.patching.cadence", text: (s) => a(s, "identity.patching") },
  { key: "security.password_mgr.platform", text: (s) => a(s, "identity.password_manager") },
  { key: "apps.lob.primary", text: (s) => {
      const r = rows(s, "apps");
      return r.length ? r.map((x) => join(fmt(x.name), fmt(x.vendor), fmt(x.hosting))).join("; ") : null;
    } },
  { key: "apps.shadow_it.notes", text: (s) => a(s, "storage.shadow_it") },
  { key: "compliance.frameworks", set: (s) => FRAMEWORKS.filter(([k]) => yes(s, k)).map(([, label]) => label) },

  // Facilities track
  { key: "facilities.overview.owned_vs_leased", text: (s) => join(a(s, "cover.ownership"), a(s, "cover.sqft") && `${a(s, "cover.sqft")} sq ft`) },
  { key: "facilities.condition.security_systems", text: (s) => join(
      labelled("alarm", join(a(s, "alarms.panel"), a(s, "alarms.monitoring_co"))),
      labelled("cameras", join(a(s, "cameras.platform"), rows(s, "cameras").length > 0 && `${rows(s, "cameras").length} cameras`)),
      labelled("access control", join(a(s, "access.platform"), rows(s, "doors").length > 0 && `${rows(s, "doors").length} doors`))) },
  { key: "facilities.condition.building_systems", text: (s) => join(
      labelled("built", a(s, "cover.year_built")),
      labelled("IT room HVAC", a(s, "mdf.hvac")),
      labelled("UPS", a(s, "mdf.ups")),
      labelled("generator", a(s, "environmental.generator")),
      labelled("fire panel", a(s, "environmental.fire_panel"))) },
  { key: "facilities.env.asbestos_lead", text: (s) => (yes(s, "facility.asbestos") ? "Concern noted on the site walk (ceiling space)" : null) },
];

/* ---- combine across sites ---------------------------------------------- */

function combine(rule: Rule, sites: Site[]): Val {
  if ("text" in rule) {
    const lines = sites.map((s) => [s.name, rule.text(s)] as const).filter(([, v]) => v);
    if (!lines.length) return null;
    return sites.length === 1 ? lines[0][1] : lines.map(([n, v]) => `${n}: ${v}`).join("\n");
  }
  if ("sum" in rule) {
    const vals = sites.map(rule.sum).filter((v): v is number => v != null);
    return vals.length ? vals.reduce((x, y) => x + y, 0) : null;
  }
  if ("set" in rule) {
    const all = [...new Set(sites.flatMap(rule.set))];
    return all.length ? all : null;
  }
  const vals = sites.map(rule.all).filter((v): v is boolean => v != null);
  return vals.length ? vals.every(Boolean) : null;
}

export type FeedResult = { walks: number; filled: number; updated: number; kept: number };

/** Re-fill an engagement's questions from every walk linked to it. */
export async function feedEngagementFromWalks(engagementId: string, organizationId: string): Promise<FeedResult> {
  const walks = await db
    .select()
    .from(discoveryProjects)
    .where(and(eq(discoveryProjects.organizationId, organizationId), eq(discoveryProjects.engagementId, engagementId)));
  const result: FeedResult = { walks: walks.length, filled: 0, updated: 0, kept: 0 };
  if (!walks.length) return result;

  const sites: Site[] = await Promise.all(
    walks.map(async (p: DiscoveryProject) => {
      const data = await loadProjectData(p);
      return { name: fmt(data.answers.get("cover.site_name")?.value?.v) ?? p.name, data };
    }),
  );
  sites.sort((x, y) => x.name.localeCompare(y.name));
  const note = `From site walk${sites.length > 1 ? "s" : ""}: ${sites.map((s) => s.name).join(", ")}`;

  const existing = new Map(
    (
      await db
        .select({
          key: diligenceEngagementResponses.questionKey,
          source: diligenceEngagementResponses.source,
          value: diligenceEngagementResponses.value,
        })
        .from(diligenceEngagementResponses)
        .where(eq(diligenceEngagementResponses.engagementId, engagementId))
    ).map((r) => [r.key, r]),
  );

  for (const rule of WALK_RULES) {
    const value = combine(rule, sites);
    if (value == null) continue;
    const have = existing.get(rule.key);
    const blank = !have || have.value == null || have.value === "";
    if (!blank && have!.source !== "site_walk") {
      result.kept++; // the deal team answered it; theirs wins
      continue;
    }
    if (!blank && JSON.stringify(have!.value) === JSON.stringify(value)) continue;
    await db
      .insert(diligenceEngagementResponses)
      .values({ organizationId, engagementId, questionKey: rule.key, value, notes: note, source: "site_walk", answeredAt: new Date() })
      .onConflictDoUpdate({
        target: [diligenceEngagementResponses.engagementId, diligenceEngagementResponses.questionKey],
        set: { value, notes: note, source: "site_walk", answeredAt: new Date(), updatedAt: new Date() },
      });
    if (blank) result.filled++;
    else result.updated++;
  }
  return result;
}

/** How many of an engagement's answers currently come from site walks. */
export async function walkFedAnswerCount(engagementId: string) {
  const r = await db
    .select({ key: diligenceEngagementResponses.questionKey })
    .from(diligenceEngagementResponses)
    .where(and(eq(diligenceEngagementResponses.engagementId, engagementId), eq(diligenceEngagementResponses.source, "site_walk")));
  return r.length;
}
