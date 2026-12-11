// Pruebas unitarias completas del paquete @klaveo/crypto
import { describe, expect, it } from "vitest";
import {
  base32ToBytes,
  base64UrlToBytes,
  buildCipherAad,
  buildHibpKAnonymityHash,
  buildOtpAuthUri,
  bytesToBase32,
  bytesToBase64Url,
  bytesToHex,
  changeMasterPassword,
  computeIntegritySeal,
  computePublicKeyFingerprint,
  constantTimeEqual,
  createCipherKey,
  createKdfParams,
  decryptJson,
  decryptString,
  deriveMasterKeys,
  encryptJson,
  encryptJsonPadded,
  encryptString,
  evaluatePasswordStrength,
  generateOrganizationKeyForMember,
  generatePassphrase,
  generatePassword,
  generateProtectedUserKey,
  generateRecoveryKey,
  generateTotp,
  generateTotpSecret,
  generateTotpWithNext,
  generateUserRsaKeyPair,
  hexToBytes,
  padPlaintext,
  parseAnyOtpAuthInput,
  parseHibpRangeResponse,
  parseOtpAuthUri,
  parseRecoveryKey,
  rewrapCipherKey,
  rotateUserKey,
  shareOrganizationKeyWithMember,
  unlockUserKey,
  unlockUserPrivateKey,
  unpadPlaintext,
  unwrapCipherKey,
  unwrapOrganizationKey,
  unwrapUserKeyWithRecoveryKey,
  utf8ToBytes,
  validateKdfParams,
  VaultKeySession,
  verifyIntegritySeal,
  verifyTotp,
  wrapUserKeyWithRecoveryKey,
  zeroize,
} from "./index.js";

// Parametros KDF ligeros exclusivos para acelerar pruebas automatizadas
const TEST_KDF = {
  algorithm: "argon2id" as const,
  memoryKiB: 16384,
  iterations: 2,
  parallelism: 1,
};

describe("Codificacion y memoria", () => {
  it("convierte correctamente Base64URL, Hex y Base32", () => {
    const sample = utf8ToBytes("Klaveo zero-knowledge 2026");
    expect(base64UrlToBytes(bytesToBase64Url(sample))).toEqual(sample);
    expect(hexToBytes(bytesToHex(sample))).toEqual(sample);
    expect(base32ToBytes(bytesToBase32(sample))).toEqual(sample);
  });

  it("compara buffers en tiempo constante y limpia memoria con zeroize", () => {
    const a = new Uint8Array([1, 2, 3, 4]);
    const b = new Uint8Array([1, 2, 3, 4]);
    const c = new Uint8Array([1, 2, 3, 5]);
    expect(constantTimeEqual(a, b)).toBe(true);
    expect(constantTimeEqual(a, c)).toBe(false);

    zeroize(a);
    expect(Array.from(a)).toEqual([0, 0, 0, 0]);
  });

  it("gestiona el ciclo de vida de VaultKeySession", async () => {
    const kdf = createKdfParams(TEST_KDF);
    const material = await deriveMasterKeys("ClaveMaestraSegura!2026", base64UrlToBytes(kdf.salt), kdf);
    const { userKey } = await generateProtectedUserKey(material.protectionKey, "usr-1");

    const session = new VaultKeySession();
    expect(session.isUnlocked()).toBe(false);
    expect(() => session.requireUserKey()).toThrow();

    session.unlock({ userKey });
    expect(session.isUnlocked()).toBe(true);
    expect(session.requireUserKey()).toBe(userKey);
    expect(session.getUnlockedAt()).toBeTypeOf("number");

    session.lock();
    expect(session.isUnlocked()).toBe(false);
    expect(session.getUnlockedAt()).toBeNull();
  });
});

describe("Jerarquia de claves, cifrado de elementos y rotacion", () => {
  it("valida parametros KDF frente a minimos", () => {
    const valid = createKdfParams();
    expect(() => validateKdfParams(valid)).not.toThrow();
    expect(() =>
      validateKdfParams({ ...valid, memoryKiB: 1024 }),
    ).toThrow();
    expect(() =>
      validateKdfParams({ ...valid, iterations: 1 }),
    ).toThrow();
  });

  it("deriva claves, envuelve clave de usuario y cifra un elemento con AAD", async () => {
    const kdf = createKdfParams(TEST_KDF);
    const { authHash, protectionKey } = await deriveMasterKeys(
      "BosqueProfundo#9876",
      base64UrlToBytes(kdf.salt),
      kdf,
    );
    expect(authHash.length).toBeGreaterThan(20);

    const userId = "user-01";
    const cipherId = "cipher-01";
    const { userKey, protectedUserKey } = await generateProtectedUserKey(protectionKey, userId);
    const unlockedUserKey = await unlockUserKey(protectionKey, protectedUserKey, userId);

    const { cipherKey, wrappedCipherKey } = await createCipherKey(unlockedUserKey, {
      userId,
      cipherId,
    });
    const aad = buildCipherAad({ userId, cipherId, purpose: "cipher-data" });
    const secretPayload = { name: "GitHub", username: "ignacio", password: "s3cr3t-value!" };
    const encrypted = await encryptJson(cipherKey, secretPayload, aad);

    expect(encrypted.startsWith("v1.aes256gcm.")).toBe(true);

    const unwrappedItemKey = await unwrapCipherKey(userKey, wrappedCipherKey, {
      userId,
      cipherId,
    });
    const decrypted = await decryptJson<typeof secretPayload>(unwrappedItemKey, encrypted, aad);
    expect(decrypted).toEqual(secretPayload);

    // El descifrado debe fallar si se intenta intercambiar el AAD de otro elemento
    const wrongAad = buildCipherAad({ userId, cipherId: "cipher-02", purpose: "cipher-data" });
    await expect(decryptJson(unwrappedItemKey, encrypted, wrongAad)).rejects.toThrow();
  });

  it("cambia la contraseña maestra sin recifrar los elementos existentes", async () => {
    const kdf1 = createKdfParams(TEST_KDF);
    const m1 = await deriveMasterKeys("PrimeraMaestra!2026", base64UrlToBytes(kdf1.salt), kdf1);
    const { userKey, protectedUserKey } = await generateProtectedUserKey(m1.protectionKey, "u-1");
    const cipherText = await encryptString(userKey, "secreto-persistente");

    const kdf2 = createKdfParams(TEST_KDF);
    const changed = await changeMasterPassword({
      currentMasterPassword: "PrimeraMaestra!2026",
      currentKdfParams: kdf1,
      newMasterPassword: "SegundaMaestra#2026",
      newKdfParams: kdf2,
      protectedUserKey,
      userId: "u-1",
    });

    expect(changed.currentAuthHash).toBe(m1.authHash);
    expect(changed.newAuthHash).not.toBe(m1.authHash);

    const m2 = await deriveMasterKeys("SegundaMaestra#2026", base64UrlToBytes(kdf2.salt), kdf2);
    const unlockedAfter = await unlockUserKey(
      m2.protectionKey,
      changed.newProtectedUserKey,
      "u-1",
    );
    expect(await decryptString(unlockedAfter, cipherText)).toBe("secreto-persistente");
  });

  it("rota la clave de usuario y re-envuelve carpetas, elementos y clave privada RSA", async () => {
    const kdf = createKdfParams(TEST_KDF);
    const { protectionKey } = await deriveMasterKeys(
      "ClaveRotacion#2026",
      base64UrlToBytes(kdf.salt),
      kdf,
    );
    const userId = "u-rot";
    const { userKey } = await generateProtectedUserKey(protectionKey, userId);
    const rsaBundle = await generateUserRsaKeyPair(userKey, userId, 2048);

    const { cipherKey, wrappedCipherKey } = await createCipherKey(userKey, {
      userId,
      cipherId: "c-1",
    });
    const dataEnc = await encryptString(cipherKey, "dato-protegido");
    const folderAad = buildCipherAad({ userId, cipherId: "f-1", purpose: "folder-name" });
    const folderNameEnc = await encryptString(userKey, "Infraestructura", folderAad);

    const rotated = await rotateUserKey({
      protectionKey,
      currentUserKey: userKey,
      userId,
      protectedPrivateKey: rsaBundle.protectedPrivateKey,
      ciphers: [{ id: "c-1", keyEnc: wrappedCipherKey, dataEnc }],
      folders: [{ id: "f-1", nameEnc: folderNameEnc }],
    });

    const newUnlockedKey = await unlockUserKey(
      protectionKey,
      rotated.newProtectedUserKey,
      userId,
    );
    const itemKeyAfter = await unwrapCipherKey(newUnlockedKey, rotated.ciphers[0]!.keyEnc, {
      userId,
      cipherId: "c-1",
    });
    expect(await decryptString(itemKeyAfter, dataEnc)).toBe("dato-protegido");
    expect(await decryptString(newUnlockedKey, rotated.folders[0]!.nameEnc, folderAad)).toBe(
      "Infraestructura",
    );
    const unlockedPriv = await unlockUserPrivateKey(
      newUnlockedKey,
      rotated.newProtectedPrivateKey!,
      userId,
    );
    expect(unlockedPriv.type).toBe("private");
  });
});

describe("Criptografia de organizaciones RSA-OAEP", () => {
  it("comparte una clave de organizacion entre propietario y miembro y mueve un elemento", async () => {
    const kdf = createKdfParams(TEST_KDF);
    const { protectionKey } = await deriveMasterKeys("OrgPass#2026", base64UrlToBytes(kdf.salt), kdf);
    const owner = await generateProtectedUserKey(protectionKey, "owner");
    const member = await generateProtectedUserKey(protectionKey, "member");

    const ownerRsa = await generateUserRsaKeyPair(owner.userKey, "owner", 2048);
    const memberRsa = await generateUserRsaKeyPair(member.userKey, "member", 2048);

    const { orgKey, wrappedOrgKey } = await generateOrganizationKeyForMember(
      ownerRsa.publicKeySpki,
    );
    const wrappedForMember = await shareOrganizationKeyWithMember({
      adminPrivateKey: ownerRsa.privateKey,
      adminWrappedOrgKey: wrappedOrgKey,
      targetMemberPublicKeySpki: memberRsa.publicKeySpki,
    });

    const memberOrgKey = await unwrapOrganizationKey(memberRsa.privateKey, wrappedForMember);

    // Crear elemento personal y moverlo a la organizacion
    const { cipherKey, wrappedCipherKey } = await createCipherKey(owner.userKey, {
      userId: "owner",
      cipherId: "c-shared",
    });
    const encryptedData = await encryptString(cipherKey, "credencial-aws-prod");

    const orgWrappedCipherKey = await rewrapCipherKey({
      sourceParentKey: owner.userKey,
      targetParentKey: orgKey,
      wrappedCipherKey,
      sourceContext: { userId: "owner", cipherId: "c-shared" },
      targetContext: { orgId: "org-1", cipherId: "c-shared" },
    });

    const memberItemKey = await unwrapCipherKey(memberOrgKey, orgWrappedCipherKey, {
      orgId: "org-1",
      cipherId: "c-shared",
    });
    expect(await decryptString(memberItemKey, encryptedData)).toBe("credencial-aws-prod");
  });
});

describe("Generador, TOTP, fortaleza y HIBP", () => {
  it("genera contraseñas cumpliendo minimos y frases de paso", () => {
    const pw = generatePassword({
      length: 24,
      uppercase: true,
      lowercase: true,
      digits: true,
      symbols: true,
      excludeAmbiguous: true,
      minDigits: 3,
      minSymbols: 3,
    });
    expect(pw.length).toBe(24);
    expect((pw.match(/[0-9]/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect((pw.match(/[^A-Za-z0-9]/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(pw).not.toMatch(/[Il1O0]/);

    const phrase = generatePassphrase({
      words: 5,
      separator: "-",
      capitalize: true,
      includeNumber: true,
    });
    expect(phrase.split("-")).toHaveLength(5);
    expect(phrase).toMatch(/[0-9]/);
  });

  it("construye, analiza y verifica codigos TOTP y URIs otpauth", async () => {
    const secret = generateTotpSecret();
    const uri = buildOtpAuthUri({
      issuer: "Klaveo",
      accountName: "ignacio@empresa.es",
      secret,
    });
    const parsed = parseOtpAuthUri(uri);
    expect(parsed.issuer).toBe("Klaveo");
    expect(parsed.secret).toBe(secret);

    const now = 1_765_000_000_000;
    const { code, remainingSeconds } = await generateTotp({ secret, timestampMs: now });
    expect(code).toMatch(/^\d{6}$/);
    expect(remainingSeconds).toBeGreaterThan(0);
    expect(remainingSeconds).toBeLessThanOrEqual(30);
    expect(await verifyTotp(code, { secret, timestampMs: now })).toBe(true);
    expect(await verifyTotp("000000", { secret, timestampMs: now })).toBe(false);

    // Probar siguiente codigo y progreso
    const withNext = await generateTotpWithNext({ secret, timestampMs: now });
    expect(withNext.code).toBe(code);
    expect(withNext.nextCode).toMatch(/^\d{6}$/);
    expect(withNext.progress).toBeGreaterThan(0);
    expect(withNext.progress).toBeLessThanOrEqual(1);

    // Probar decodificador Protobuf otpauth-migration:// (Google Authenticator)
    const rawSecret = utf8ToBytes("1234567890");
    const nameBytes = utf8ToBytes("GitHub:ignacio@empresa.es");
    const issuerBytes = utf8ToBytes("GitHub");
    const inner = new Uint8Array([
      0x0a, rawSecret.length, ...rawSecret,
      0x12, nameBytes.length, ...nameBytes,
      0x1a, issuerBytes.length, ...issuerBytes,
      0x20, 0x01, // SHA1
      0x28, 0x01, // 6 digitos
    ]);
    const outer = new Uint8Array([0x0a, inner.length, ...inner]);
    const b64 = btoa(String.fromCharCode(...outer));
    const migrated = parseAnyOtpAuthInput(`otpauth-migration://offline?data=${encodeURIComponent(b64)}`);
    expect(migrated).toHaveLength(1);
    expect(migrated[0]!.issuer).toBe("GitHub");
    expect(migrated[0]!.label).toBe("GitHub:ignacio@empresa.es");
    expect(migrated[0]!.secret).toBe(bytesToBase32(rawSecret));
  });

  it("evalua fortaleza localmente y calcula hash k-anonimo HIBP", async () => {
    const weak = evaluatePasswordStrength("123456");
    expect(weak.score).toBeLessThanOrEqual(1);
    expect(weak.suggestions.length).toBeGreaterThan(0);

    const strong = evaluatePasswordStrength("Abeto-Esmeralda9-Bosque-Cuarzo!42");
    expect(strong.score).toBe(4);
    expect(strong.label).toBe("Muy fuerte");

    // SHA-1 de "password" = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
    const hibp = await buildHibpKAnonymityHash("password");
    expect(hibp.prefix).toBe("5BAA6");
    expect(hibp.suffix).toBe("1E4C9B93F3F0682250B6CF8331B7EE68FD8");
    const mockResponse = `00000000000000000000000000000000000:1\n${hibp.suffix}:9545824\n`;
    expect(parseHibpRangeResponse(mockResponse, hibp.suffix)).toBe(9545824);
  });
});

describe("Cifrado v2 con padding, recuperacion 256-bit, sello HMAC y huella RSA", () => {
  it("oculta la longitud del texto plano con padding ISO 7816-4 en formato v2", async () => {
    const raw = utf8ToBytes("hola");
    const padded = padPlaintext(raw, 64);
    expect(padded.length).toBe(64);
    expect(unpadPlaintext(padded)).toEqual(raw);

    const kdf = createKdfParams(TEST_KDF);
    const { protectionKey } = await deriveMasterKeys("ClaveV2!2026", base64UrlToBytes(kdf.salt), kdf);
    const aad = buildCipherAad({ userId: "u-v2", cipherId: "c-v2", purpose: "cipher-data" });

    const encShort = await encryptJsonPadded(protectionKey, { p: "a" }, aad, 64);
    const encMedium = await encryptJsonPadded(
      protectionKey,
      { p: "contrasena-mucho-mas-larga-12345" },
      aad,
      64,
    );
    expect(encShort.startsWith("v2.aes256gcm-pad.")).toBe(true);
    expect(encMedium.startsWith("v2.aes256gcm-pad.")).toBe(true);
    // Ambos caben en el mismo bloque de 64 bytes -> longitud cifrada identica
    expect(encShort.length).toBe(encMedium.length);

    const dec = await decryptJson<{ p: string }>(protectionKey, encMedium, aad);
    expect(dec.p).toBe("contrasena-mucho-mas-larga-12345");
  });

  it("separa localVerifier de authHash y verifica sellos HMAC-SHA256 de integridad", async () => {
    const kdf = createKdfParams(TEST_KDF);
    const material = await deriveMasterKeys("SelloHmac!2026", base64UrlToBytes(kdf.salt), kdf);
    expect(material.localVerifier).not.toBe(material.authHash);
    expect(material.localVerifier.length).toBeGreaterThan(20);

    const canonical = JSON.stringify({ version: 2, userId: "u-1", ciphers: ["a", "b"] });
    const seal = await computeIntegritySeal(material.cacheMacKey, canonical);
    expect(seal.startsWith("v1.hmacsha256.")).toBe(true);
    expect(await verifyIntegritySeal(material.cacheMacKey, canonical, seal)).toBe(true);
    expect(await verifyIntegritySeal(material.cacheMacKey, canonical + " ", seal)).toBe(false);
  });

  it("genera clave de recuperacion de 256 bits, envuelve userKey y la recupera", async () => {
    const kdf = createKdfParams(TEST_KDF);
    const { protectionKey } = await deriveMasterKeys("MasterRec!2026", base64UrlToBytes(kdf.salt), kdf);
    const { userKey, protectedUserKey } = await generateProtectedUserKey(protectionKey, "usr-rec");
    const secret = await encryptString(userKey, "dato-critico-recuperable");

    const recoveryKey = generateRecoveryKey();
    expect(recoveryKey.startsWith("KLAV-")).toBe(true);
    expect(parseRecoveryKey(recoveryKey).length).toBe(32);

    const recoveryWrappedUserKey = await wrapUserKeyWithRecoveryKey({
      protectionKey,
      protectedUserKey,
      recoveryKey,
      userId: "usr-rec",
    });

    const recoveredUserKey = await unwrapUserKeyWithRecoveryKey({
      recoveryWrappedUserKey,
      recoveryKey,
      userId: "usr-rec",
    });
    expect(await decryptString(recoveredUserKey, secret)).toBe("dato-critico-recuperable");

    // Una clave de recuperacion distinta debe fallar
    const wrongRecoveryKey = generateRecoveryKey();
    await expect(
      unwrapUserKeyWithRecoveryKey({
        recoveryWrappedUserKey,
        recoveryKey: wrongRecoveryKey,
        userId: "usr-rec",
      }),
    ).rejects.toThrow();
  });

  it("calcula una huella determinista de 5 palabras para claves publicas RSA", async () => {
    const kdf = createKdfParams(TEST_KDF);
    const { protectionKey } = await deriveMasterKeys("HuellaRsa!2026", base64UrlToBytes(kdf.salt), kdf);
    const { userKey } = await generateProtectedUserKey(protectionKey, "usr-fp");
    const rsa = await generateUserRsaKeyPair(userKey, "usr-fp", 2048);

    const fp1 = await computePublicKeyFingerprint(rsa.publicKeySpki, "alice@klaveo.es");
    const fp2 = await computePublicKeyFingerprint(rsa.publicKeySpki, "ALICE@KLAVEO.ES");
    expect(fp1.words).toHaveLength(5);
    expect(fp1.phrase).toBe(fp2.phrase);
    expect(fp1.hex).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  });
});
