import { checkEnv } from "@/lib/env";

// Roda uma vez quando o servidor sobe: env faltando derruba o boot com a lista, não um 500 depois.
export function register() {
  checkEnv();
}
