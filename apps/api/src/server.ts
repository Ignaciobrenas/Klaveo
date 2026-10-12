// Punto de arranque HTTP de la API Klaveo con migraciones automaticas opcionales y cierre ordenado
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { runMigrations } from "./db/migrate.js";
import { startBackgroundWorkers } from "./jobs.js";

async function main() {
  const config = loadConfig();

  if (config.DATABASE_URL && process.env["AUTO_MIGRATE"] === "true") {
    await runMigrations(config.DATABASE_URL);
  }

  const { app } = await buildApp({ config });
  const worker = await startBackgroundWorkers(config, app.log);

  const shutdown = async () => {
    app.log.info("Cerrando servidor API de Klaveo...");
    await worker?.stop();
    await app.close();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await app.listen({ port: config.PORT, host: config.HOST });
}

main().catch((err) => {
  console.error("Fallo al arrancar Klaveo API:", err);
  process.exit(1);
});
