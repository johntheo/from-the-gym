// Sem estas o app não funciona: instrumentation.ts confere no boot (ver .env.example).
const REQUIRED = ["SESSION_SECRET", "TOKEN_ENCRYPTION_KEY", "HEVY_CLIENT_ID", "HEVY_CLIENT_SECRET", "HEVY_REDIRECT_URI"];

export function checkEnv(): void {
  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (!databaseUrl()) missing.unshift("DATABASE_URL");
  if (missing.length) throw new Error(`Faltam variáveis de ambiente: ${missing.join(", ")} (ver .env.example)`);
}

/** Valor de uma variável obrigatória; erro claro em vez de seguir com string vazia. */
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variável de ambiente ${name} vazia (ver .env.example)`);
  return v;
}

// A integração Neon da Vercel cria as variáveis com prefixo FTG_; DATABASE_URL (local, CI) tem precedência. Vazio conta como ausente.
export function databaseUrl(e: Record<string, string | undefined> = process.env): string | undefined {
  return e.DATABASE_URL || e.FTG_DATABASE_URL || undefined;
}

/** Migrações preferem a URL sem pooler (DDL e advisory locks não passam bem pelo PgBouncer). */
export function migrationUrl(e: Record<string, string | undefined> = process.env): string | undefined {
  return e.DATABASE_URL_UNPOOLED || e.FTG_DATABASE_URL_UNPOOLED || databaseUrl(e);
}
