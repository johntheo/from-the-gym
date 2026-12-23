import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Disconnect apaga a linha do lifter: tabelas futuras com dados dele devem usar FK com onDelete: "cascade".
export const lifters = pgTable("lifters", {
  id: uuid("id").primaryKey().defaultRandom(),
  hevyUserId: text("hevy_user_id").notNull().unique(),
  username: text("username").notNull(),
  // Tokens Hevy criptografados (AES-256-GCM, ver src/lib/crypto.ts).
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
