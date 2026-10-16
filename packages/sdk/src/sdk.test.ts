// Pruebas unitarias y de contrato del SDK @klaveo/sdk
import { describe, expect, it, vi } from "vitest";
import { KlaveoApiError, KlaveoClient } from "./index.js";

describe("KlaveoClient SDK", () => {
  it("reintenta automaticamente una peticion tras refrescar un token caducado", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. Primera peticion /sync devuelve 401
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "AUTH_TOKEN_EXPIRED", message: "Caducado" } }), {
          status: 401,
          headers: { "content-type": "application/json" },
        }),
      )
      // 2. /auth/refresh emite nuevo token
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accessToken: "nuevo_jwt", refreshToken: "nuevo_rft" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      // 3. Reintento /sync responde 200
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ revision: 7, folders: [], ciphers: [], collections: [], organizations: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    const onTokens = vi.fn();
    const client = new KlaveoClient({
      baseUrl: "https://vault.klaveo.dev",
      fetchImpl: fetchMock,
      onTokensUpdated: onTokens,
    });
    client.setTokens("viejo_jwt", "viejo_rft");

    const data = await client.sync();
    expect(data.revision).toBe(7);
    expect(onTokens).toHaveBeenCalledWith({ accessToken: "nuevo_jwt", refreshToken: "nuevo_rft" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("envuelve errores de la API en KlaveoApiError con codigo estable", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "POLICY_VIOLATION", message: "Exportacion deshabilitada" },
        }),
        { status: 403, headers: { "content-type": "application/json" } },
      ),
    );
    const client = new KlaveoClient({
      baseUrl: "https://vault.klaveo.dev",
      fetchImpl: fetchMock,
    });

    await expect(client.prelogin("usuario@empresa.es")).rejects.toMatchObject({
      name: "KlaveoApiError",
      statusCode: 403,
      code: "POLICY_VIOLATION",
    });
    expect(KlaveoApiError).toBeDefined();
  });
});
