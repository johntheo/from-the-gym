import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseUrl } from "@/lib/env";
import * as schema from "./schema";

// prepare: false porque a URL com pooler da Neon (PgBouncer, modo transação) não aceita prepared statements.
const client = postgres(databaseUrl() ?? "", { prepare: false });

export const db = drizzle(client, { schema });
