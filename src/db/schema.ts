import { sql } from "drizzle-orm";
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
  // Retenção: apagamos após 90 dias sem visita e 7 dias depois que o refresh token falhar.
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  tokenFailedAt: timestamp("token_failed_at", { withTimezone: true }),
  // The browser's zone (tz cookie) from the last home visit: the day of a page written with no request (webhook, after()).
  timeZone: text("time_zone"),
  // First diary (src/lib/first-diary.ts): null = still being written. Started = when a home visit claimed the writing.
  diaryReadyAt: timestamp("diary_ready_at", { withTimezone: true }),
  diaryStartedAt: timestamp("diary_started_at", { withTimezone: true }),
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

// IDs do webhook workout.created já processados (dedupe por workoutId), guardados por 30 dias.
// `lifterId` só enquanto a página não sai: apagado no sucesso (ou no Erase). Sem tentativas, fica até a retenção (30 dias).
// `failedAt`: a página falhou; o reenvio da Hevy ou o cron diário tenta de novo, até MAX_ATTEMPTS (src/lib/deliveries.ts).
export const webhookDeliveries = pgTable("webhook_deliveries", {
  workoutId: text("workout_id").primaryKey(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  lifterId: uuid("lifter_id").references(() => lifters.id, { onDelete: "cascade" }),
  attempts: integer("attempts").notNull().default(1),
  failedAt: timestamp("failed_at", { withTimezone: true }),
  // When the current try started: a try that never finished (the function died) is retried after a while.
  claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
});

// Entradas do diário e recados escritos pelo elenco (src/writer). `source`: "llm" ou "fallback" (texto pronto).
export const entries = pgTable(
  "entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    lifterId: lifterId(),
    kind: text("kind", { enum: ["entry", "note"] }).notNull(),
    fact: text("fact").notNull(),
    type: text("type").notNull(),
    character: text("character").notNull(),
    role: text("role").notNull(),
    text: text("text").notNull(),
    source: text("source", { enum: ["llm", "fallback"] }).notNull(),
    // "Get a note now": a recado the lifter asked for. Doesn't count toward the daily limits (src/recados/rules.ts).
    demo: boolean("demo").notNull().default(false),
    // Treino Hevy de onde a página saiu (webhook). Null no Logbook e em entradas antigas: não dá para anexar.
    workoutId: text("workout_id"),
    // "Add to my Hevy workout": marcado antes do POST e mantido depois do 201, para nunca anexar duas vezes.
    attachedAt: timestamp("attached_at", { withTimezone: true }),
    // Set when the upload timed out (Hevy may have it anyway): the workout's photo count before the POST.
    // The next try or preview GETs the workout first: more photos = added, same count = free for a new upload.
    attachPendingMedia: integer("attach_pending_media"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // The diary day, in the lifter's zone when it was written (workout start for a page, writing time for a recado).
    // The app always sets it; the default only keeps old inserts valid.
    day: date("day").notNull().default(sql`current_date`),
    // Null = "new" (tape on the note, counted on the bell).
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [index("entries_lifter_created_idx").on(t.lifterId, t.createdAt), index("entries_lifter_day_idx").on(t.lifterId, t.day)],
);

// Web Push do navegador do lifter (recados). Um por navegador; `timeZone` é o fuso do navegador (IANA), para os limites de horário.
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    endpoint: text("endpoint").primaryKey(),
    lifterId: lifterId(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    timeZone: text("time_zone").notNull(),
    // Pushes in a row the service refused (not 404/410); the row goes at MAX_PUSH_FAILURES.
    failures: integer("failures").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_lifter_idx").on(t.lifterId)],
);
