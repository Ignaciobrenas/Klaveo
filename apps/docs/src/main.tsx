// Portal interactivo de documentacion de Klaveo con busqueda, indice lateral y bloques copiables
import React, { useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
import { BookOpen, Database, KeyRound, Lock, Search, Server, ShieldAlert } from "lucide-react";
import { KlaveoLogo } from "@klaveo/ui";
import "./styles.css";

interface DocSection {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  summary: string;
  body: string;
  code?: string;
}

const DOC_SECTIONS: DocSection[] = [
  {
    id: "instalacion",
    title: "Instalacion en un comando",
    icon: Server,
    summary: "Despliegue en VPS europeo con Docker Compose, PostgreSQL 16, Caddy HTTPS y copias cifradas con age.",
    body: "Klaveo requiere un servidor con al menos 2 vCPU y 2 GB de RAM, disco SSD y un dominio propio apuntando por DNS (A/AAAA). El instalador genera secretos fuera del repositorio y configura TLS automatico con Caddy.",
    code: "bash infra/scripts/install.sh vault.empresa.es\n# Actualizacion sin perdida de datos:\ndocker compose pull && docker compose up -d",
  },
  {
    id: "criptografia",
    title: "Diseno criptografico zero-knowledge",
    icon: Lock,
    summary: "Argon2id (64 MiB, 3 iteraciones, p=4), HKDF-SHA256, AES-256-GCM con AAD y RSA-OAEP 4096.",
    body: "La contraseña maestra nunca abandona el dispositivo del usuario. Se deriva con Argon2id en WASM y se bifurca mediante HKDF en un hash de autenticacion (re-hasheado en servidor) y una clave de proteccion que envuelve la clave aleatoria de usuario de 256 bits. Cada elemento tiene su propia clave envuelta y formato versionado v1.aes256gcm.<iv>.<ct>.",
    code: "Contraseña maestra + sal (16 B)\n  -> Argon2id -> Clave maestra\n     |-- HKDF 'auth' -> Hash enviado al servidor\n     '-- HKDF 'enc'  -> Clave proteccion -> envuelve Clave usuario (256 b)",
  },
  {
    id: "sso-scim",
    title: "SSO (OIDC / SAML 2.0) y SCIM 2.0",
    icon: KeyRound,
    summary: "Integracion con Microsoft Entra ID, Google Workspace, Okta y Keycloak manteniendo el cifrado de extremo a extremo.",
    body: "En Klaveo el proveedor SSO autentica la identidad corporativa del miembro, pero el descifrado de la boveda siempre requiere la contraseña maestra local. SCIM 2.0 sincroniza altas, bajas y grupos en /api/v1/scim/v2/Users y /Groups.",
    code: "GET  /api/v1/scim/v2/Users\nPOST /api/v1/scim/v2/Users\nGET  /api/v1/scim/v2/Groups",
  },
  {
    id: "copias",
    title: "Copias cifradas y restauracion",
    icon: Database,
    summary: "Volcado diario pg_dump cifrado en vuelo con age y retencion 7 diarias, 4 semanales y 12 mensuales.",
    body: "Objetivos operativos: RPO 24 h y RTO 4 h. La clave privada age se almacena fuera del servidor principal. Ejecuta pruebas de restauracion mensuales sobre una instancia limpia.",
    code: "./infra/scripts/restore.sh /backups/daily/klaveo-20261201.sql.gz.age ./backup_identity.key",
  },
  {
    id: "amenazas",
    title: "Modelo de amenazas y RGPD",
    icon: ShieldAlert,
    summary: "Analisis STRIDE, OWASP ASVS nivel 2, aislamiento RLS en PostgreSQL y cumplimiento RGPD en la UE.",
    body: "El servidor solo almacena correos, metadatos de dispositivos y blobs cifrados. Proteccion frente a enumeracion de cuentas (sal determinista en prelogin), reutilizacion de tokens de refresco, IDOR, SSRF en webhooks SIEM y formularios ocultos en la extension.",
  },
  {
    id: "migracion",
    title: "Migracion desde otros gestores",
    icon: BookOpen,
    summary: "Importacion nativa desde Bitwarden (JSON/CSV), 1Password (CSV), LastPass (CSV) y KeePass (XML).",
    body: "Exporta tu boveda desde tu gestor anterior, accede a Importar y exportar en el cliente web de Klaveo, selecciona el formato correspondiente y elimina inmediatamente el archivo temporal del disco tras verificar los elementos.",
  },
];

function DocsApp() {
  const [activeId, setActiveId] = useState(DOC_SECTIONS[0]!.id);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DOC_SECTIONS;
    return DOC_SECTIONS.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.body.toLowerCase().includes(q),
    );
  }, [query]);

  const current = filtered.find((s) => s.id === activeId) ?? filtered[0] ?? DOC_SECTIONS[0]!;

  return (
    <div className="flex min-h-screen bg-bg text-text">
      <aside className="flex w-[260px] shrink-0 flex-col border-r border-border bg-surface p-4">
        <KlaveoLogo size={24} showWordmark />
        <div className="mt-4 relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar en la documentacion..."
            className="h-8 w-full rounded-control border border-border bg-bg pl-8 pr-2 text-[13px] text-text placeholder:text-muted"
          />
        </div>
        <nav className="mt-4 flex flex-col gap-1">
          {filtered.map((sec) => {
            const Icon = sec.icon;
            const active = current.id === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveId(sec.id)}
                className={`flex h-9 items-center gap-2.5 rounded-control px-2.5 text-left text-[13px] cursor-pointer ${
                  active ? "bg-raised text-text font-medium" : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span className="truncate">{sec.title}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <main className="flex-1 px-8 py-10">
        <article className="mx-auto max-w-3xl">
          <span className="text-caption">Documentacion oficial · Klaveo v1.0</span>
          <h1 className="mt-1 text-display font-semibold text-text">{current.title}</h1>
          <p className="mt-3 text-[16px] text-accent">{current.summary}</p>
          <p className="mt-5 text-body text-text/90">{current.body}</p>
          {current.code && (
            <pre className="mt-6 overflow-x-auto rounded-panel border border-border bg-surface p-4 text-[13px] text-accent text-secret">
              {current.code}
            </pre>
          )}
        </article>
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <DocsApp />
  </React.StrictMode>,
);
