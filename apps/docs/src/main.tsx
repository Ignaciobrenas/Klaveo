// Portal interactivo de documentacion de Klaveo con modo oscuro/claro, bordes redondeados e i18n es/en
import React, { useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
import { BookOpen, Database, KeyRound, Lock, Search, Server, ShieldAlert } from "lucide-react";
import { translate, type TranslationKey } from "@klaveo/shared";
import {
  KlaveoLogo,
  LocaleToggle,
  ThemeToggle,
  useLocale,
  useTheme,
} from "@klaveo/ui";
import "./styles.css";

interface DocSection {
  id: string;
  titleKey: TranslationKey;
  summaryKey: TranslationKey;
  bodyKey: TranslationKey;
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

  const t = (key: TranslationKey) => translate(locale, key);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DOC_SECTIONS;
    return DOC_SECTIONS.filter(
      (s) =>
        t(s.titleKey).toLowerCase().includes(q) ||
        t(s.summaryKey).toLowerCase().includes(q) ||
        t(s.bodyKey).toLowerCase().includes(q),
    );
  }, [query, locale]);

  const current = filtered.find((s) => s.id === activeId) ?? filtered[0] ?? DOC_SECTIONS[0]!;

  return (
    <div className="flex min-h-screen bg-bg text-text">
      <aside className="flex w-[272px] shrink-0 flex-col border-r border-border bg-surface p-4">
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
                className={`flex h-9 items-center gap-2.5 rounded-control px-3 text-left text-[13px] transition-colors cursor-pointer ${
                  active ? "bg-raised text-text font-medium" : "text-muted hover:bg-raised/60 hover:text-text"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span className="truncate">{t(sec.titleKey)}</span>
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
        <article className="mx-auto max-w-3xl rounded-panel border border-border bg-surface p-8 shadow-panel">
          <span className="text-caption">{t("docs.header")}</span>
          <h1 className="mt-1 text-display font-semibold text-text">{t(current.titleKey)}</h1>
          <p className="mt-3 text-[16px] text-accent">{t(current.summaryKey)}</p>
          <p className="mt-5 text-body text-text/90">{t(current.bodyKey)}</p>
          {current.code && (
            <pre className="mt-6 overflow-x-auto rounded-card border border-border bg-bg p-4 text-[13px] text-accent text-secret">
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
