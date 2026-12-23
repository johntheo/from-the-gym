import { index, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Disconnect apaga a linha do lifter: tabelas futuras com dados dele devem usar FK com onDelete: "cascade".
export const lifters = pgTable("lifters", {
  id: uuid("id").primaryKey().defaultRandom(),
  hevyUserId: text("hevy_user_id").notNull().unique(),
  username: text("username").notNull(),
  // Tokens Hevy criptografados (AES-256-GCM, ver src/lib/crypto.ts).
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }).notNull(),
  // Cursor do /v1/workouts/events?since=. Null = ainda não baixou o histórico.
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

const lifterId = () =>
  uuid("lifter_id")
    .notNull()
    .references(() => lifters.id, { onDelete: "cascade" });

// Cache dos treinos, só para calcular fatos (sem tela de histórico). `data` é o Workout da API como veio.
export const workouts = pgTable(
  "workouts",
  {
    lifterId: lifterId(),
    id: text("id").notNull(),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    data: jsonb("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.lifterId, t.id] }), index("workouts_lifter_start_idx").on(t.lifterId, t.startTime)],
);

// Por lifter porque inclui os exercícios custom dele. `data` é o ExerciseTemplate da API.
export const exerciseTemplates = pgTable(
  "exercise_templates",
  {
    lifterId: lifterId(),
    id: text("id").notNull(),
    data: jsonb("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.lifterId, t.id] })],
);
