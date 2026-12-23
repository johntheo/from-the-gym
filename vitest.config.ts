import "dotenv/config";
import path from "node:path";
import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./src/lib/env";

// The tests write and delete rows: they run on TEST_DATABASE_URL only (local, *_test), never on .env's DATABASE_URL.
const url = testDatabaseUrl();

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { env: { DATABASE_URL: url, DATABASE_URL_UNPOOLED: url, FTG_DATABASE_URL: "", FTG_DATABASE_URL_UNPOOLED: "" } },
});
