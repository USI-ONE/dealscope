/**
 * Data Workflow / Intelligence Discovery (v1).
 *
 * Run on site with the customer's leadership and system owners: every source
 * of data, who owns it, how it moves, which KPIs they want from it, and which
 * system wins when two disagree. The captured session feeds the Findings and
 * Recommendation report (data-report-ai.ts).
 *
 * Keys are part of the stored data: never rename a key once sessions exist.
 */
import type { FieldDef, FieldType, SectionDef, TableDef, TemplateDef } from "./types";

export const DATA_DISCOVERY_KEY = "data_discovery_v1";

function q(key: string, label: string, type: FieldType = "text", more: Partial<FieldDef> = {}): FieldDef {
  return { key, label, type, ...more };
}
const txt = (key: string, label: string, hint?: string, more: Partial<FieldDef> = {}) => q(key, label, "text", { hint, ...more });
const area = (key: string, label: string, hint?: string, more: Partial<FieldDef> = {}) => q(key, label, "textarea", { hint, ...more });
const pick = (key: string, label: string, options: string[], hint?: string) => q(key, label, "choice", { options, hint });
const multi = (key: string, label: string, options: string[], hint?: string) => q(key, label, "multi", { options, hint });

export const DATA_PRIORITY = ["Critical", "High", "Medium", "Low"];
export const WAVES = ["Wave 1", "Wave 2", "Wave 3", "Later"];
const FREQUENCY = ["Real-time", "Same day", "Daily", "Weekly", "Monthly", "Quarterly"];
const notesCol = q("notes", "Notes", "textarea");

const table = (t: TableDef): { kind: "table"; table: TableDef } => ({ kind: "table", table: t });

/* ------------------------------------------------------------------------ */

const cover: SectionDef = {
  key: "cover",
  number: 0,
  title: "Session & attendees",
  short: "Session",
  icon: "users",
  intro:
    "One session with the people who run the business and the people who own the systems. Get everyone in the room named, and what part of the data they own or use.",
  blocks: [
    {
      kind: "fields",
      title: "Session",
      fields: [
        txt("client_name", "Client / company name"),
        txt("site_name", "Session name", undefined, { placeholder: "e.g. Data platform discovery" }),
        txt("street", "Where the session was held"),
        q("session_date", "Session date", "date"),
        q("facilitator", "Facilitator", "contact"),
        q("client_sponsor", "Executive sponsor", "contact"),
        q("it_contact", "Client IT contact", "contact"),
      ],
    },
    table({
      key: "attendees",
      title: "Attendees",
      singular: "Attendee",
      columns: [
        txt("name", "Name"),
        txt("title", "Title"),
        pick("area", "Area", ["Executive", "Operations", "Finance", "Sales / marketing", "HR / payroll", "IT", "Location / field", "Vendor", "Other"]),
        q("role", "Role in the data", "multi", { options: ["Decision maker", "System owner", "Data steward", "Report consumer", "Subject expert"] }),
        txt("email", "Email"),
        notesCol,
      ],
      titleKeys: ["name"],
      subtitleKeys: ["title", "area"],
      sortByTitle: true,
    }),
  ],
};

const goals: SectionDef = {
  key: "goals",
  number: 1,
  title: "Why we are doing this",
  short: "Goals",
  icon: "scale",
  intro: "The business problem in the client's own words. Everything later in the report traces back to this.",
  blocks: [
    {
      kind: "fields",
      fields: [
        area("problem", "What problem are we solving?", "In their words: what can't they see, trust or act on today?"),
        area("today_reporting", "How do leaders get their numbers today?", "Who builds them, from what, how long it takes, how old the data is."),
        area("trigger", "Why now?", "Growth, acquisitions, ERP change, investor or lender reporting, a bad month nobody saw coming."),
        area("success", "What does success look like in 6 months?"),
        q("locations", "Locations / business units in scope", "number"),
        multi("audiences", "Who will use the output", ["Owners / CEO", "COO / operations", "Finance", "Location managers", "Field staff", "Investors / board", "Customers / partners"]),
        txt("budget_timing", "Budget and timing expectations"),
      ],
    },
    table({
      key: "objectives",
      title: "Objectives",
      singular: "Objective",
      intro: "Each objective needs a way to tell it worked.",
      columns: [
        txt("objective", "Objective"),
        txt("metric", "Success metric", undefined, { placeholder: "e.g. Monday scorecard ready by 9am without anyone building it" }),
        txt("measured", "How it is measured"),
        pick("priority", "Priority", DATA_PRIORITY),
      ],
      titleKeys: ["objective"],
      subtitleKeys: ["priority"],
    }),
  ],
};

const sources: SectionDef = {
  key: "sources",
  number: 2,
  title: "Data sources",
  short: "Sources",
  icon: "database",
  intro:
    "Every system, portal and spreadsheet that holds data the business runs on. For each: the owner, how we get the data out, how urgent it is, and whether we have access yet.",
  blocks: [
    table({
      key: "sources",
      title: "Systems and sources",
      singular: "Source",
      columns: [
        txt("system", "System / source"),
        pick("category", "Category", [
          "Operations / production",
          "ERP / accounting",
          "Payroll / HR",
          "CRM / sales",
          "Phones / call center",
          "Vendor portal",
          "Insurer / partner portal",
          "Marketing / web / reviews",
          "Inventory / parts",
          "Spreadsheet / manual",
          "BI / data warehouse",
          "Other",
        ]),
        txt("vendor", "Vendor / product"),
        area("data_held", "What data lives here", undefined, { placeholder: "Repair orders, stage dates, labor hours, parts lines..." }),
        txt("owner", "Owner (person)"),
        txt("users", "Who uses it"),
        pick("access", "How we get data out", ["API", "Database / ODBC", "Scheduled export / file", "Portal download only", "Emailed reports", "Manual entry", "Unknown"]),
        txt("access_notes", "API / export notes", "Who holds the admin login, what the vendor charges for API access, limits."),
        pick("refresh", "How fresh it needs to be", FREQUENCY),
        pick("quality", "Data quality", ["Good", "Fair", "Poor", "Unknown"]),
        pick("priority", "Priority", DATA_PRIORITY),
        pick("wave", "Wave", WAVES),
        pick("access_status", "Access status", ["Have access", "Requested", "Not started", "Blocked", "Not needed"]),
        txt("changing", "Changing soon?", "Migration, contract end, new vendor being chosen."),
        notesCol,
      ],
      titleKeys: ["system"],
      subtitleKeys: ["category", "owner"],
      example: { system: "CCC ONE", category: "Operations / production", owner: "Operations director" },
    }),
    {
      kind: "fields",
      fields: [area("other_sources", "Anything else that holds data", "Paper, whiteboards, personal spreadsheets, a vendor who emails a PDF.")],
    },
  ],
};

const reports: SectionDef = {
  key: "reports",
  number: 3,
  title: "Reports & spreadsheets today",
  short: "Reports",
  icon: "calculator",
  intro: "The reports people build by hand today. These are what the platform replaces first, and the hours saved are part of the business case.",
  blocks: [
    table({
      key: "reports",
      title: "Current reports",
      singular: "Report",
      columns: [
        txt("name", "Report / spreadsheet"),
        txt("owner", "Built by"),
        txt("built_from", "Built from (sources)"),
        pick("frequency", "How often", FREQUENCY),
        txt("audience", "Who reads it"),
        q("hours", "Hours per month to build", "number", { unit: "hrs" }),
        pick("trust", "How much they trust it", ["High", "Medium", "Low"]),
        area("pain", "What is wrong with it"),
        pick("future", "Future", ["Replace with platform", "Keep as is", "Retire"]),
      ],
      titleKeys: ["name"],
      subtitleKeys: ["owner", "frequency"],
    }),
  ],
};

const kpis: SectionDef = {
  key: "kpis",
  number: 4,
  title: "KPIs & measures",
  short: "KPIs",
  icon: "layers",
  intro:
    "What they want to see, for whom, and how it is calculated. Field scorecard measures drive daily behavior at a location; leadership measures run the company.",
  blocks: [
    table({
      key: "kpis",
      title: "KPIs",
      singular: "KPI",
      columns: [
        txt("kpi", "Measure"),
        area("question", "What it shows / the question it answers"),
        pick("audience", "Audience", ["Field scorecard", "Leadership", "Both", "Finance", "Customer / partner"]),
        area("definition", "Definition / formula", undefined, { placeholder: "e.g. paint labor hours ÷ gallons of clear used, by location, weekly" }),
        txt("sources", "Source system(s)"),
        txt("grain", "Broken out by", undefined, { placeholder: "Location, estimator, tech, day" }),
        pick("frequency", "Updated", FREQUENCY),
        txt("target", "Target / alert threshold"),
        txt("owner", "Owner"),
        pick("priority", "Priority", DATA_PRIORITY),
        pick("status", "Status", ["Agreed", "Proposed", "Idea", "Parked"]),
      ],
      titleKeys: ["kpi"],
      subtitleKeys: ["audience", "status"],
    }),
  ],
};

const truth: SectionDef = {
  key: "truth",
  number: 5,
  title: "Source of truth",
  short: "Truth",
  icon: "key",
  intro: "When two systems report the same number differently, decide in the room which one wins, and why.",
  blocks: [
    table({
      key: "truth",
      title: "Source of truth decisions",
      singular: "Decision",
      columns: [
        txt("number", "Number"),
        txt("use", "Source we will use"),
        txt("not_this", "Not this"),
        area("why", "Why"),
        pick("status", "Status", ["Agreed", "Proposed", "Needs decision"]),
      ],
      titleKeys: ["number"],
      subtitleKeys: ["use"],
      example: { number: "Gross profit", use: "Accounting system (month end)", not_this: "Shop system gross profit" },
    }),
  ],
};

const flows: SectionDef = {
  key: "flows",
  number: 6,
  title: "How data moves today",
  short: "Flows",
  icon: "network",
  intro: "Trace the path from where a number is created to where a leader sees it. Note every copy, paste and re-key.",
  blocks: [
    {
      kind: "fields",
      fields: [
        area("summary", "How data moves today (overview)"),
        area("manual_steps", "Re-keying and copy-paste between systems"),
        area("latency", "How old is the data when leaders see it?"),
        area("pain", "Biggest frustrations"),
        q("whiteboard", "Whiteboard / sketch photo", "photo", { photo: "optional" }),
      ],
    },
    table({
      key: "flows",
      title: "Data hand-offs",
      singular: "Hand-off",
      columns: [
        txt("from", "From"),
        txt("to", "To"),
        txt("what", "What moves"),
        pick("how", "How", ["API / integration", "File / export", "Email", "Re-keyed by hand", "Portal download", "Other"]),
        pick("frequency", "How often", FREQUENCY),
        txt("owner", "Who does it"),
        notesCol,
      ],
      titleKeys: ["from", "to"],
      subtitleKeys: ["what", "how"],
    }),
  ],
};

const alerts: SectionDef = {
  key: "alerts",
  number: 7,
  title: "Alerts & automation",
  short: "Alerts",
  icon: "siren",
  intro: "Things someone should hear about the moment they happen instead of finding them in next month's report.",
  blocks: [
    table({
      key: "alerts",
      title: "Alerts",
      singular: "Alert",
      columns: [
        txt("alert", "Trigger"),
        txt("who", "Who is told"),
        pick("channel", "How", ["Email", "Text", "Teams", "Dashboard", "Phone call"]),
        txt("timing", "When"),
        txt("action", "What they do about it"),
        txt("source", "Source system"),
        pick("priority", "Priority", DATA_PRIORITY),
      ],
      titleKeys: ["alert"],
      subtitleKeys: ["who", "timing"],
    }),
  ],
};

const ai: SectionDef = {
  key: "ai",
  number: 8,
  title: "AI use cases",
  short: "AI",
  icon: "app",
  intro: "Where AI could take work off people once the data is in one place: call answering, call QA, summaries, forecasting.",
  blocks: [
    table({
      key: "ai_cases",
      title: "AI use cases",
      singular: "Use case",
      columns: [
        txt("use_case", "Use case"),
        area("needs", "What it needs"),
        txt("value", "Value to the business"),
        pick("priority", "Priority", DATA_PRIORITY),
        pick("status", "Status", ["Idea", "Pilot candidate", "In pilot", "Parked"]),
      ],
      titleKeys: ["use_case"],
      subtitleKeys: ["status"],
    }),
  ],
};

const platform: SectionDef = {
  key: "platform",
  number: 9,
  title: "Platform, security & constraints",
  short: "Platform",
  icon: "shield",
  intro: "What they already own and what limits the design: tenant, licenses, sensitive data, who may see what.",
  blocks: [
    {
      kind: "fields",
      fields: [
        pick("tenant", "Cloud tenant", ["Microsoft 365 / Azure", "Google Workspace", "AWS", "None", "Other"]),
        txt("bi_tool", "BI / reporting tools in use today"),
        txt("licensing", "Licenses already owned", "Power BI Pro, Fabric capacity, SQL, etc."),
        txt("preferred_platform", "Platform preference, if any"),
        txt("it_support", "Who supports IT today"),
        multi("sensitive", "Sensitive data in scope", ["Customer PII", "Payroll / HR", "Payment card", "Health information", "Financials", "None"]),
        area("access_model", "Who should see what", "By role and by location. Can a location manager see other locations?"),
        txt("retention", "History to keep / load", "e.g. 3 years back, 7 years retained"),
        txt("compliance", "Compliance or contract constraints"),
        area("changes", "Systems changing in the next 12 months"),
        txt("deadlines", "Deadlines driving the timeline"),
      ],
    },
  ],
};

const decisions: SectionDef = {
  key: "decisions",
  number: 10,
  title: "Decisions & next steps",
  short: "Next steps",
  icon: "alert",
  intro: "Close the session by reading these back. Everything committed in the room gets an owner and a date.",
  blocks: [
    table({
      key: "items",
      title: "Decisions, open questions and actions",
      singular: "Item",
      columns: [
        txt("item", "Item"),
        pick("type", "Type", ["Decision", "Open question", "Action", "Vendor dependency"]),
        txt("owner", "Owner / who answers"),
        q("needed_by", "Needed by", "date"),
        pick("status", "Status", ["Open", "Committed", "Done", "Blocked"]),
        notesCol,
      ],
      titleKeys: ["item"],
      subtitleKeys: ["type", "owner"],
    }),
    {
      kind: "fields",
      fields: [area("committed", "What was committed in the room"), txt("next_session", "Next session / follow-up date")],
    },
  ],
};

export const DATA_DISCOVERY_TEMPLATE: TemplateDef = {
  key: DATA_DISCOVERY_KEY,
  title: "Data Workflow / Intelligence Discovery",
  description: "Sources, owners, KPIs and data flows, captured in one on-site session with the client.",
  sections: [cover, goals, sources, reports, kpis, truth, flows, alerts, ai, platform, decisions],
};
