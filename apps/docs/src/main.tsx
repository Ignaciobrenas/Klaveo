// Portal interactivo de documentacion de Klaveo con animaciones, bloques copiables, tema claro/oscuro e i18n es/en
import React, { useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  Check,
  Copy,
  Database,
  KeyRound,
  Lock,
  QrCode,
  Search,
  Server,
  ShieldAlert,
} from "lucide-react";
import { translate, type Locale, type TranslationKey } from "@klaveo/shared";
import {
  AnimatedPage,
  KlaveoLogo,
  KlaveoMotionProvider,
  LocaleToggle,
  ThemeToggle,
  useLocale,
  useTheme,
} from "@klaveo/ui";
import "./styles.css";

interface DocSection {
  id: string;
  titleKey?: TranslationKey;
  summaryKey?: TranslationKey;
  bodyKey?: TranslationKey;
  titleMap?: Record<Locale, string>;
  summaryMap?: Record<Locale, string>;
  bodyMap?: Record<Locale, string>;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  code?: string;
}

const DOC_SECTIONS: DocSection[] = [
  {
    id: "instalacion",
    titleKey: "docs.secInstallTitle",
    summaryKey: "docs.secInstallSummary",
    bodyKey: "docs.secInstallBody",
    icon: Server,
    code: "bash infra/scripts/install.sh vault.company.com\n# Update without downtime:\ndocker compose pull && docker compose up -d",
  },
  {
    id: "autenticador",
    titleMap: {
      es: "Autenticador 2FA y captura QR",
      en: "2FA Authenticator & QR Capture",
      ca: "Autenticador 2FA i captura QR",
    },
    summaryMap: {
      es: "Códigos TOTP RFC 6238 cifrados en tu bóveda con escáner local, migración desde Google Authenticator y relleno automático.",
      en: "RFC 6238 TOTP codes encrypted in your vault with local QR scanning, Google Authenticator migration, and multi-box autofill.",
      ca: "Codis TOTP RFC 6238 xifrats a la volta amb escàner local, migració des de Google Authenticator i emplenament automàtic.",
    },
    bodyMap: {
      es: "El autenticador interno de Klaveo almacena tus secretos TOTP cifrados con AES-256-GCM y AAD dedicado. Puedes capturar códigos QR 2FA directamente desde la cámara del dispositivo, pegando una captura de pantalla en el cliente web, importando lotes otpauth-migration:// de Google Authenticator o haciendo clic en «Capturar QR de esta página» en la extensión del navegador. La extensión detecta automáticamente tanto campos OTP únicos como cuadrículas de 6 a 8 cajas individuales.",
      en: "Klaveo's built-in authenticator stores your TOTP secrets encrypted with AES-256-GCM and dedicated AAD. Capture 2FA QR codes locally via device camera, by pasting a screenshot in the web client, importing Google Authenticator otpauth-migration:// batches, or clicking 'Capture QR from this page' inside the browser extension. The extension automatically detects both single OTP fields and 6-to-8 split digit grids.",
      ca: "L'autenticador intern de Klaveo desa els secrets TOTP xifrats amb AES-256-GCM i AAD dedicat. Pots capturar codis QR 2FA localment amb la càmera, enganxant una captura de pantalla, important lots otpauth-migration:// o directament des de l'extensió del navegador.",
    },
    icon: QrCode,
    code: "# Formatos admitidos localmente (sin salir del navegador):\notpauth://totp/GitHub:ignacio@empresa.es?secret=JBSWY3DPEHPK3PXP&issuer=GitHub\notpauth-migration://offline?data=...",
  },
  {
    id: "criptografia",
    titleKey: "docs.secCryptoTitle",
    summaryKey: "docs.secCryptoSummary",
    bodyKey: "docs.secCryptoBody",
    icon: Lock,
    code: "Master Password + Salt (16 B)\n  -> Argon2id -> Master Key\n     |-- HKDF 'auth' -> Auth hash (re-hashed on server)\n     '-- HKDF 'enc'  -> Protection key -> wraps User Key (256 b)",
  },
  {
    id: "sso-scim",
    titleKey: "docs.secSsoTitle",
    summaryKey: "docs.secSsoSummary",
    bodyKey: "docs.secSsoBody",
    icon: KeyRound,
    code: "GET  /api/v1/scim/v2/Users\nPOST /api/v1/scim/v2/Users\nGET  /api/v1/scim/v2/Groups",
  },
  {
    id: "copias",
    titleKey: "docs.secBackupsTitle",
    summaryKey: "docs.secBackupsSummary",
    bodyKey: "docs.secBackupsBody",
    icon: Database,
    code: "./infra/scripts/restore.sh /backups/daily/klaveo-20261201.sql.gz.age ./backup_identity.key",
  },
  {
    id: "amenazas",
    titleKey: "docs.secThreatsTitle",
    summaryKey: "docs.secThreatsSummary",
    bodyKey: "docs.secThreatsBody",
    icon: ShieldAlert,
  },
  {
    id: "migracion",
    titleKey: "docs.secMigrationTitle",
    summaryKey: "docs.secMigrationSummary",
    bodyKey: "docs.secMigrationBody",
    icon: BookOpen,
  },
];

function DocsApp() {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const [activeId, setActiveId] = useState(DOC_SECTIONS[0]!.id);
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const t = (key: TranslationKey) => translate(locale, key);

  const sectionTitle = (s: DocSection) =>
    s.titleKey ? t(s.titleKey) : (s.titleMap?.[locale] ?? s.titleMap?.es ?? "");
  const sectionSummary = (s: DocSection) =>
    s.summaryKey ? t(s.summaryKey) : (s.summaryMap?.[locale] ?? s.summaryMap?.es ?? "");
  const sectionBody = (s: DocSection) =>
    s.bodyKey ? t(s.bodyKey) : (s.bodyMap?.[locale] ?? s.bodyMap?.es ?? "");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DOC_SECTIONS;
    return DOC_SECTIONS.filter(
      (s) =>
        sectionTitle(s).toLowerCase().includes(q) ||
        sectionSummary(s).toLowerCase().includes(q) ||
        sectionBody(s).toLowerCase().includes(q),
    );
  }, [query, locale]);

  const current = filtered.find((s) => s.id === activeId) ?? filtered[0] ?? DOC_SECTIONS[0]!;

  const handleCopyCode = (id: string, code: string) => {
    void navigator.clipboard.writeText(code);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  };

  return (
    <div className="klaveo-ambient flex min-h-screen bg-bg text-text">
      <aside className="flex w-[272px] shrink-0 flex-col border-r border-border bg-surface/95 p-4">
        <KlaveoLogo size={24} showWordmark />
        <div className="mt-4 relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("docs.searchPlaceholder")}
            className="h-9 w-full rounded-control border border-border bg-bg pl-9 pr-3 text-[13px] text-text placeholder:text-muted"
          />
        </div>
        <nav className="mt-4 flex flex-1 flex-col gap-1">
          {filtered.map((sec) => {
            const Icon = sec.icon;
            const active = current.id === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveId(sec.id)}
                className={`relative flex h-9 items-center gap-2.5 rounded-control px-3 text-left text-[13px] transition-colors cursor-pointer ${
                  active ? "text-text font-medium" : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="docs-nav-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-control bg-raised border border-border/80"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span className="relative z-10 truncate">{sectionTitle(sec)}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-4 border-t border-border pt-3 flex items-center justify-between gap-1.5">
          <LocaleToggle locale={locale} onChange={setLocale} />
          <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
        </div>
      </aside>

      <main className="flex-1 px-8 py-10">
        <AnimatePresence mode="wait">
          <AnimatedPage key={current.id}>
            <article className="mx-auto max-w-3xl rounded-panel border border-border bg-surface p-8 shadow-panel">
              <span className="text-caption">{t("docs.header")}</span>
              <h1 className="mt-1 text-display font-semibold text-text">{sectionTitle(current)}</h1>
              <p className="mt-3 text-[16px] text-accent">{sectionSummary(current)}</p>
              <p className="mt-5 text-body text-text/90 leading-relaxed">{sectionBody(current)}</p>
              {current.code && (
                <div className="relative mt-6">
                  <button
                    type="button"
                    onClick={() => handleCopyCode(current.id, current.code!)}
                    aria-label={t("common.copy")}
                    className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1 text-[12px] text-muted hover:text-text hover:bg-raised transition-colors cursor-pointer"
                  >
                    {copiedId === current.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                        <span>{locale === "en" ? "Copied" : "Copiado"}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>{t("common.copy")}</span>
                      </>
                    )}
                  </button>
                  <pre className="overflow-x-auto rounded-card border border-border bg-bg p-4 pr-24 text-[13px] text-accent text-secret">
                    {current.code}
                  </pre>
                </div>
              )}
            </article>
          </AnimatedPage>
        </AnimatePresence>
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <KlaveoMotionProvider>
      <DocsApp />
    </KlaveoMotionProvider>
  </React.StrictMode>,
);
