ALTER TABLE "entries" ADD COLUMN "day" date DEFAULT current_date NOT NULL;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lifters" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "lifters" ADD COLUMN "diary_ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lifters" ADD COLUMN "diary_started_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "entries_lifter_day_idx" ON "entries" USING btree ("lifter_id","day");--> statement-breakpoint
-- Existing notes: already seen (nobody wakes up to a dozen "new"), on the day of their workout (else when written),
-- in the zone of the lifter's newest push subscription if Postgres knows it, else UTC.
UPDATE "entries" e SET "read_at" = now(), "day" = (
  coalesce((SELECT w."start_time" FROM "workouts" w WHERE w."lifter_id" = e."lifter_id" AND w."id" = e."workout_id"), e."created_at")
  AT TIME ZONE coalesce(
    (SELECT p."time_zone" FROM "push_subscriptions" p JOIN pg_timezone_names z ON z.name = p."time_zone" WHERE p."lifter_id" = e."lifter_id" ORDER BY p."created_at" DESC LIMIT 1),
    'UTC')
)::date;--> statement-breakpoint
-- Lifters who already have a diary skip the first-login writing.
UPDATE "lifters" l SET "diary_ready_at" = now() WHERE EXISTS (SELECT 1 FROM "entries" e WHERE e."lifter_id" = l."id");
