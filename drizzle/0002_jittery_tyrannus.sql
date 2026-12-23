CREATE TABLE "exercise_templates" (
	"lifter_id" uuid NOT NULL,
	"id" text NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "exercise_templates_lifter_id_id_pk" PRIMARY KEY("lifter_id","id")
);
--> statement-breakpoint
CREATE TABLE "workouts" (
	"lifter_id" uuid NOT NULL,
	"id" text NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "workouts_lifter_id_id_pk" PRIMARY KEY("lifter_id","id")
);
--> statement-breakpoint
ALTER TABLE "lifters" ADD COLUMN "synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exercise_templates" ADD CONSTRAINT "exercise_templates_lifter_id_lifters_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."lifters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workouts" ADD CONSTRAINT "workouts_lifter_id_lifters_id_fk" FOREIGN KEY ("lifter_id") REFERENCES "public"."lifters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workouts_lifter_start_idx" ON "workouts" USING btree ("lifter_id","start_time");