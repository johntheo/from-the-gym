CREATE TABLE "entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lifter_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"fact" text NOT NULL,
	"type" text NOT NULL,
	"character" text NOT NULL,
	"role" text NOT NULL,
	"text" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_lifter_id_lifters_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."lifters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entries_lifter_created_idx" ON "entries" USING btree ("lifter_id","created_at");