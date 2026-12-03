CREATE TABLE "dataset_promotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dataset_version_id" uuid NOT NULL,
	"previous_dataset_version_id" uuid,
	"promoted_by" text NOT NULL,
	"database_role" text DEFAULT current_user NOT NULL,
	"promoted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dataset_promotions_promoted_by" CHECK (char_length(btrim("dataset_promotions"."promoted_by")) between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "dataset_promotions" ADD CONSTRAINT "dataset_promotions_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_promotions" ADD CONSTRAINT "dataset_promotions_previous_dataset_version_id_dataset_versions_id_fk" FOREIGN KEY ("previous_dataset_version_id") REFERENCES "public"."dataset_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dataset_promotions_promoted_at_idx" ON "dataset_promotions" USING btree ("promoted_at" DESC NULLS LAST);