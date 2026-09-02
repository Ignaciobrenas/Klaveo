# Política de seguridad de Klaveo

La seguridad de las credenciales de los usuarios es el propósito central de Klaveo. Agradecemos la divulgación responsable de cualquier vulnerabilidad.

## Versiones soportadas

| Versión | Estado de soporte |
|---|---|
| 1.x | Soportada con parches de seguridad |
| < 1.0 | Sin soporte |

## Cómo informar de una vulnerabilidad

**No abras un issue público** para fallos de seguridad.

Envía un informe cifrado o privado a `security@klaveo.dev` indicando:

1. Componente afectado (`packages/crypto`, `apps/api`, `apps/web`, `apps/extension`, etc.).
2. Pasos reproducibles o prueba de concepto mínima.
3. Impacto estimado sobre la confidencialidad, integridad o disponibilidad.

## Plazos de respuesta

- **Acuse de recibo:** en un máximo de 48 horas laborables.
- **Evaluación inicial y severidad:** en un máximo de 5 días laborables.
- **Plan de corrección:** parches críticos en menos de 7 días desde la confirmación.
- **Divulgación coordinada:** publicación de aviso de seguridad una vez desplegado el parche y tras un periodo de gracia para administradores de instancias auto-alojadas.

## Alcance prioritario

- Debilidades en `packages/crypto` (derivación de claves, envoltura, AES-GCM, RSA-OAEP, generador o TOTP).
- Fugas de secretos hacia el servidor, logs o portapapeles.
- Fallos de autorización multi-organización, IDOR, bypass de 2FA o reutilización de tokens de refresco.
- Escapes de aislamiento o autorrelleno indebido en la extensión de navegador.
