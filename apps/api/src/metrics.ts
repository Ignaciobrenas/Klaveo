// Registro ligero de metricas en formato de exposicion Prometheus

export class MetricsRegistry {
  private counters = new Map<string, number>();
  private latencySumMs = 0;
  private latencyCount = 0;

  public inc(name: string, delta = 1): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + delta);
  }

  public observeLatency(ms: number): void {
    this.latencySumMs += ms;
    this.latencyCount += 1;
  }

  public renderPrometheus(): string {
    const lines: string[] = [
      "# HELP klaveo_http_requests_total Total de peticiones HTTP procesadas",
      "# TYPE klaveo_http_requests_total counter",
      `klaveo_http_requests_total ${this.counters.get("http_requests_total") ?? 0}`,
      "# HELP klaveo_http_errors_5xx_total Total de errores internos 5xx",
      "# TYPE klaveo_http_errors_5xx_total counter",
      `klaveo_http_errors_5xx_total ${this.counters.get("http_errors_5xx_total") ?? 0}`,
      "# HELP klaveo_auth_login_failures_total Intentos de inicio de sesion fallidos",
      "# TYPE klaveo_auth_login_failures_total counter",
      `klaveo_auth_login_failures_total ${this.counters.get("auth_login_failures_total") ?? 0}`,
      "# HELP klaveo_vault_sync_total Sincronizaciones de boveda servidas",
      "# TYPE klaveo_vault_sync_total counter",
      `klaveo_vault_sync_total ${this.counters.get("vault_sync_total") ?? 0}`,
      "# HELP klaveo_http_latency_avg_ms Latencia media de peticiones HTTP en milisegundos",
      "# TYPE klaveo_http_latency_avg_ms gauge",
      `klaveo_http_latency_avg_ms ${this.latencyCount > 0 ? (this.latencySumMs / this.latencyCount).toFixed(2) : "0"}`,
    ];
    return `${lines.join("\n")}\n`;
  }
}
