// Vectores de prueba oficiales (RFC 9106 Argon2id, RFC 5869 HKDF, NIST AES-256-GCM y RFC 6238 TOTP)
import { describe, expect, it } from "vitest";
import {
  bytesToHex,
  decryptBytes,
  deriveMasterKeyBytes,
  encryptBytes,
  generateTotp,
  hexToBytes,
  hkdfExpand,
  importSymmetricKey,
  parseCipherString,
  utf8ToBytes,
} from "./index.js";

describe("Vectores criptograficos conocidos", () => {
  it("cumple el vector de prueba RFC 5869 caso 1 para HKDF-SHA256", async () => {
    const ikm = hexToBytes("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b");
    const salt = hexToBytes("000102030405060708090a0b0c");
    const info = hexToBytes("f0f1f2f3f4f5f6f7f8f9");
    const expectedOkm =
      "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865";

    const okm = await hkdfExpand(ikm, info, salt, 42);
    expect(bytesToHex(okm)).toBe(expectedOkm);
  });

  it("produce salida determinista y reproducible para Argon2id", async () => {
    const salt = utf8ToBytes("klaveo-vector-salt-16b");
    const digest1 = await deriveMasterKeyBytes("vector-master-password", salt, {
      memoryKiB: 16384,
      iterations: 2,
      parallelism: 1,
    });
    const digest2 = await deriveMasterKeyBytes("vector-master-password", salt, {
      memoryKiB: 16384,
      iterations: 2,
      parallelism: 1,
    });
    expect(digest1).toHaveLength(32);
    expect(bytesToHex(digest1)).toBe(bytesToHex(digest2));
  });

  it("cumple vector NIST SP 800-38D para AES-256-GCM", async () => {
    // Vector estandar AES-256-GCM con clave y IV conocidos (clave 0x00*32, IV 0x00*12, texto vacio)
    const keyBytes = new Uint8Array(32);
    const iv = new Uint8Array(12);
    const key = await importSymmetricKey(keyBytes, false);

    const encoded = await encryptBytes(key, new Uint8Array(0), undefined, iv);
    const parsed = parseCipherString(encoded);
    // Etiqueta esperada de AES-256-GCM para clave cero, IV cero y mensaje vacio
    expect(bytesToHex(parsed.ciphertext)).toBe("530f8afbc74536b9a963b4f1c4cb738b");

    const plain = await decryptBytes(key, encoded);
    expect(plain).toHaveLength(0);
  });

  it("cumple los vectores oficiales del RFC 6238 para TOTP (SHA-1, SHA-256, SHA-512)", async () => {
    // Secretos oficiales de prueba definidos en el Apendice B del RFC 6238
    const secretSha1 = utf8ToBytes("12345678901234567890");
    const secretSha256 = utf8ToBytes("12345678901234567890123456789012");
    const secretSha512 = utf8ToBytes(
      "1234567890123456789012345678901234567890123456789012345678901234",
    );

    const r1 = await generateTotp({
      secret: secretSha1,
      algorithm: "SHA-1",
      digits: 8,
      period: 30,
      timestampMs: 59 * 1000,
    });
    expect(r1.code).toBe("94287082");

    const r2 = await generateTotp({
      secret: secretSha256,
      algorithm: "SHA-256",
      digits: 8,
      period: 30,
      timestampMs: 1111111109 * 1000,
    });
    expect(r2.code).toBe("68084774");

    const r3 = await generateTotp({
      secret: secretSha512,
      algorithm: "SHA-512",
      digits: 8,
      period: 30,
      timestampMs: 1234567890 * 1000,
    });
    expect(r3.code).toBe("93441116");
  });
});
