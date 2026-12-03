# Diseño criptográfico de Klaveo

Todas las primitivas residen en `packages/crypto` y se ejecutan exclusivamente mediante WebCrypto y `hash-wasm` (Argon2id WASM).

## Jerarquía de claves

```text
Contraseña maestra + sal aleatoria (16 bytes)
        |  Argon2id (64 MiB, 3 iteraciones, paralelismo 4)
        v
   Clave maestra (256 bits)
        |-- HKDF-SHA256 ("klaveo-v1-auth") --> Hash de autenticación --> servidor (re-hasheado con Argon2id)
        '-- HKDF-SHA256 ("klaveo-v1-enc")  --> Clave de protección (AES-256-GCM no exportable)
                                                     |  AES-256-GCM + AAD
                                                     v
                                           Clave de usuario (256 bits aleatoria)
                                              |-- Clave privada RSA-OAEP 4096 (envuelta)
                                              |-- Claves de elemento (una por elemento)
                                              '-- Claves de organización (envueltas con RSA-OAEP pública)
```

## Formato versionado de texto cifrado

- Simétrico: `v1.aes256gcm.<iv_base64url>.<ct_y_tag_base64url>` con IV aleatorio de 96 bits y etiqueta de 128 bits.
- Asimétrico (envoltura de clave de organización): `v1.rsaoaep4096.<payload_base64url>`.

## Verificación independiente y vectores

El paquete `@klaveo/crypto` valida en cada ejecución de CI:
- Vector oficial **RFC 5869** caso 1 para HKDF-SHA256.
- Vector determinista para Argon2id.
- Vector oficial **NIST SP 800-38D** para AES-256-GCM.
- Vectores oficiales del Apéndice B de **RFC 6238** para TOTP (SHA-1, SHA-256 y SHA-512).
- Pruebas de propiedades con `fast-check` verificando ida y vuelta y fallo garantizado ante la alteración de cualquier bit.
