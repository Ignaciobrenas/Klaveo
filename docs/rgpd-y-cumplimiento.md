# Protección de datos (RGPD) y cumplimiento

## Principio de minimización

Klaveo está diseñado bajo privacidad desde el diseño (artículo 25 del RGPD):
- **Datos conocidos por el servidor:** correo electrónico, nombre opcional, dispositivos conectados, dirección IP de sesión y metadatos de organización.
- **Datos desconocidos por el servidor:** contraseñas, códigos TOTP, tarjetas, notas, nombres de carpetas, nombres de colecciones y adjuntos (todos cifrados en cliente).

## Alojamiento y subencargados

- Despliegue recomendado en proveedor europeo dentro del Espacio Económico Europeo (EEE).
- Subencargados documentables según despliegue del cliente: proveedor VPS/IaaS, servidor SMTP transaccional y almacenamiento S3 europeo para copias cifradas con `age`.

## Derechos de los interesados

- **Acceso y portabilidad:** exportación de cuenta y bóveda bajo confirmación de contraseña maestra.
- **Supresión:** borrado definitivo de cuenta, dispositivos, sesiones y elementos personales con purga programada de copias según retención.
- **Retención de eventos:** configurable por organización (30 a 3650 días, 365 días por defecto).

## Hoja de ruta de certificaciones

- Verificación continua frente a **OWASP ASVS nivel 2**.
- Preparación de controles técnicos alineados con el **Esquema Nacional de Seguridad (ENS)** e **ISO/IEC 27001** para clientes del sector público y gran empresa.
