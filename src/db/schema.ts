import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// shortcut: só o mínimo para provar o pipeline de migrations; o ticket do OAuth (#29) completa a tabela.
export const lifters = pgTable("lifters", {
  id: uuid("id").primaryKey().defaultRandom(),
  hevyUserId: text("hevy_user_id").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
