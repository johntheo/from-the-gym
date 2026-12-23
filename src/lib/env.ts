// Sem estas o app não funciona: instrumentation.ts confere no boot (ver .env.example).
const REQUIRED = ["DATABASE_URL", "SESSION_SECRET", "TOKEN_ENCRYPTION_KEY", "HEVY_CLIENT_ID", "HEVY_CLIENT_SECRET", "HEVY_REDIRECT_URI"];

export function checkEnv(): void {
  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Faltam variáveis de ambiente: ${missing.join(", ")} (ver .env.example)`);
}

/** Valor de uma variável obrigatória; erro claro em vez de seguir com string vazia. */
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variável de ambiente ${name} vazia (ver .env.example)`);
  return v;
}
