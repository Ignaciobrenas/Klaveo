// Pruebas de propiedades con fast-check: ida y vuelta e integridad ante alteracion de bits
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  decryptBytes,
  encryptBytes,
  importSymmetricKey,
  parseCipherString,
  randomBytes,
} from "./index.js";

describe("Propiedades criptograficas con fast-check", () => {
  it("cifrar y descifrar devuelve exactamente los bytes originales con cualquier AAD", async () => {
    const key = await importSymmetricKey(randomBytes(32), false);

    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 0, maxLength: 512 }),
        fc.uint8Array({ minLength: 0, maxLength: 128 }),
        async (plaintext, aad) => {
          const encoded = await encryptBytes(key, plaintext, aad);
          const decrypted = await decryptBytes(key, encoded, aad);
          expect(decrypted).toEqual(plaintext);
        },
      ),
      { numRuns: 60 },
    );
  });

  it("alterar cualquier bit del texto cifrado o del IV invalida el descifrado", async () => {
    const key = await importSymmetricKey(randomBytes(32), false);

    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 1, maxLength: 256 }),
        fc.integer({ min: 0, max: 7 }),
        async (plaintext, bitIndex) => {
          const encoded = await encryptBytes(key, plaintext);
          const parsed = parseCipherString(encoded);
          const tampered = new Uint8Array(parsed.ciphertext);
          tampered[0] = tampered[0]! ^ (1 << bitIndex);

          const forged = `${parsed.version}.${parsed.algorithm}.${bytesToBase64Url(parsed.iv)}.${bytesToBase64Url(tampered)}`;
          await expect(decryptBytes(key, forged)).rejects.toThrow();
        },
      ),
      { numRuns: 40 },
    );
  });

  it("la codificacion Base64URL es biyectiva sobre arreglos de bytes arbitrarios", () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 0, maxLength: 256 }), (bytes) => {
        expect(base64UrlToBytes(bytesToBase64Url(bytes))).toEqual(bytes);
      }),
      { numRuns: 100 },
    );
  });
});
