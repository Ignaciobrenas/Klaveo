// Ejecutor de migraciones SQL versionadas sobre PostgreSQL
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadConfig } from "../config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = [
  path.resolve(__dirname, "../../migrations"),
  path.resolve(__dirname, "../migrations"),
  path.resolve(process.cwd(), "migrations"),
].find((p) => fs.existsSync(p)) ?? path.resolve(__dirname, "../../migrations");

export async function runMigrations(databaseUrl: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  const appliedNow: string[] = [];

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const existing = await client.query<{ version: string }>(
      "SELECT version FROM schema_migrations",
    );
    const doneSet = new Set(existing.rows.map((r) => r.version));

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      if (doneSet.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
        await client.query("COMMIT");
        appliedNow.push(file);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    await client.end();
  }

  return appliedNow;
}

if (process.argv[1] && process.argv[1].endsWith("migrate.ts")) {
  const config = loadConfig();
  if (!config.DATABASE_URL) {
    console.error("DATABASE_URL es obligatorio para ejecutar migraciones");
    process.exit(1);
  }
  runMigrations(config.DATABASE_URL)
    .then((list) => {
      console.info(
        list.length > 0
          ? `Migraciones aplicadas: ${list.join(", ")}`
          : "La base de datos ya estaba actualizada.",
      );
    })
    .catch((err) => {
      console.error("Error al aplicar migraciones:", err);
      process.exit(1);
    });
}
