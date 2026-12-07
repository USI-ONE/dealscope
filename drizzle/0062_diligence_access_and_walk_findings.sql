-- Per-person Business Diligence access, and site-walk findings synced into
-- diligence engagements. Additive only: everyone keeps access by default.
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS diligence_access boolean NOT NULL DEFAULT true;
--> statement-breakpoint
ALTER TABLE diligence_findings ADD COLUMN IF NOT EXISTS source_ref text;
--> statement-breakpoint
ALTER TABLE diligence_findings ADD COLUMN IF NOT EXISTS source_project_id uuid REFERENCES discovery_projects(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS dil_fnd_source_unq ON diligence_findings (engagement_id, source_ref) WHERE source_ref IS NOT NULL;
