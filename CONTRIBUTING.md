# Guía de contribución a Klaveo

Gracias por tu interés en mejorar Klaveo.

## Estándares de código

- **TypeScript estricto:** no deshabilites comprobaciones de tipos ni introduzcas `any` sin justificación.
- **Comentarios en español:** documenta decisiones técnicas y bloques complejos en español claro.
- **Iconografía consistente:** utiliza exclusivamente iconos de Lucide (`lucide-react`); no introduzcas emojis en código, textos de interfaz ni mensajes de commit.
- **Commits convencionales:** sigue el formato `tipo(ambito): descripcion`, validado por `commitlint`.

## Revisión obligatoria

Los cambios en `packages/crypto`, migraciones SQL o flujos de autenticación requieren revisión cruzada obligatoria y pruebas unitarias o de propiedades asociadas antes de integrarse en `main`.

## Flujo de trabajo local

1. Instala dependencias con `pnpm install`.
2. Ejecuta `pnpm lint`, `pnpm typecheck` y `pnpm test` antes de abrir un pull request.
3. Incluye vectores de prueba o casos de regresión para cualquier corrección de error.
