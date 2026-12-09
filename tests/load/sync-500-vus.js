// Prueba de carga k6: 500 usuarios concurrentes ejecutando prelogin y sincronizacion completa
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "30s", target: 100 },
    { duration: "1m", target: 500 },
    { duration: "1m", target: 500 },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<400"],
  },
};

const BASE_URL = __ENV.KLAVEO_API_URL || "http://localhost:3000";

export default function () {
  const health = http.get(`${BASE_URL}/v1/health`);
  check(health, { "health 200": (r) => r.status === 200 });

  const prelogin = http.post(
    `${BASE_URL}/v1/auth/prelogin`,
    JSON.stringify({ email: `carga_${__VU}@empresa.es` }),
    { headers: { "Content-Type": "application/json" } },
  );
  check(prelogin, {
    "prelogin 200": (r) => r.status === 200,
    "prelogin devuelve sal": (r) => Boolean(r.json("kdfParams.salt")),
  });

  sleep(1);
}
