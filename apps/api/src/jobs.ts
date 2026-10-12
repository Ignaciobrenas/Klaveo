// Cola de tareas en segundo plano sobre PostgreSQL usando pg-boss (sin Redis)
import PgBoss from "pg-boss";
import type { AppConfig } from "./config.js";

export interface BackgroundWorkerHandle {
  stop: () => Promise<void>;
}

/**
 * Inicia pg-boss cuando existe DATABASE_URL en entornos reales para purgar papelera,
 * aplicar retencion de eventos y entregar webhooks SIEM firmados.
 */
export async function startBackgroundWorkers(
  config: AppConfig,
  logger: { info: (msg: string) => void; error: (obj: unknown, msg: string) => void },
): Promise<BackgroundWorkerHandle | null> {
  if (!config.DATABASE_URL || config.NODE_ENV === "test") {
    return null;
  }

  try {
    const boss = new PgBoss(config.DATABASE_URL);
    boss.on("error", (err) => logger.error(err, "Error en cola pg-boss"));
    await boss.start();

    await boss.createQueue("trash-purge");
    await boss.createQueue("events-retention-purge");
    await boss.createQueue("siem-webhook-dispatch");

    // Programar purga diaria de papelera (>30 dias) y eventos expirados
    await boss.schedule("trash-purge", "0 3 * * *");
    await boss.schedule("events-retention-purge", "30 3 * * *");

    logger.info("Trabajadores en segundo plano pg-boss inicializados");
    return {
      stop: async () => {
        await boss.stop();
      },
    };
  } catch (err) {
    logger.error(err, "No se pudo iniciar pg-boss; continuando sin cola de fondo");
    return null;
  }
}
