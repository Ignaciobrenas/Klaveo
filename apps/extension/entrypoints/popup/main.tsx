// Popup de la extension (360 x 520) con temas oscuro/claro, bordes redondeados e i18n completo (es/en)
import React, { useEffect, useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
import {
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { generatePassword, generateTotp } from "@klaveo/crypto";
import { translate } from "@klaveo/shared";
import {
  Button,
  KlaveoLogo,
  LocaleToggle,
  PasswordField,
  ThemeToggle,
  useLocale,
  useTheme,
} from "@klaveo/ui";
import type { ExtensionCipherEntry, ExtensionMessage } from "../../lib/messages";
import "../style.css";

type PopupTab = "vault" | "generator" | "totp";

function PopupApp() {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  const [unlocked, setUnlocked] = useState(false);
  const [email, setEmail] = useState("ignacio@empresa.es");
  const [masterPassword, setMasterPassword] = useState("");
  const [tab, setTab] = useState<PopupTab>("vault");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<ExtensionCipherEntry[]>([]);
  const [allItems, setAllItems] = useState<ExtensionCipherEntry[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [generatedPw, setGeneratedPw] = useState(() =>
    generatePassword({ length: 20, uppercase: true, lowercase: true, digits: true, symbols: true }),
  );
  const [totpMap, setTotpMap] = useState<Record<string, { code: string; remaining: number }>>({});

  const loadVaultState = async () => {
    const status = (await browser.runtime.sendMessage({
      type: "GET_STATUS",
    } satisfies ExtensionMessage)) as { unlocked: boolean; email: string };
    setUnlocked(status.unlocked);
    setEmail(status.email);
    if (status.unlocked) {
      const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
      const res = (await browser.runtime.sendMessage({
        type: "GET_MATCHES_FOR_URL",
        url: activeTab?.url ?? "",
      } satisfies ExtensionMessage)) as {
        matches: ExtensionCipherEntry[];
        all: ExtensionCipherEntry[];
      };
      setMatches(res.matches ?? []);
      setAllItems(res.all ?? []);
    }
  };

  useEffect(() => {
    void loadVaultState();
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    let active = true;
    const tick = async () => {
      const next: Record<string, { code: string; remaining: number }> = {};
      for (const item of allItems) {
        const secret = item.data.login?.totpSecret;
        if (!secret) continue;
        const r = await generateTotp({ secret });
        next[item.id] = { code: r.code, remaining: r.remainingSeconds };
      }
      if (active) setTotpMap(next);
    };
    void tick();
    const id = window.setInterval(() => void tick(), 1000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [unlocked, allItems]);

  const notify = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2600);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!masterPassword.trim()) return;
    await browser.runtime.sendMessage({
      type: "UNLOCK_VAULT",
      masterPassword,
    } satisfies ExtensionMessage);
    setMasterPassword("");
    await loadVaultState();
  };

  const handleFill = async (entryId: string) => {
    await browser.runtime.sendMessage({
      type: "FILL_ACTIVE_TAB",
      entryId,
    } satisfies ExtensionMessage);
    notify(t("ext.filledToast"));
  };

  const filteredAll = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (i) =>
        i.data.name.toLowerCase().includes(q) ||
        (i.data.login?.username.toLowerCase().includes(q) ?? false),
    );
  }, [allItems, query]);

  if (!unlocked) {
    return (
      <div className="flex h-full flex-col justify-between p-5 bg-bg">
        <div>
          <div className="flex items-center justify-between gap-2">
            <KlaveoLogo size={22} showWordmark />
            <div className="flex items-center gap-1">
              <LocaleToggle locale={locale} onChange={setLocale} />
              <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
            </div>
          </div>

          <div className="mt-5 rounded-panel border border-border bg-surface p-4 shadow-panel">
            <h1 className="text-[17px] font-semibold text-text">{t("auth.unlockTitle")}</h1>
            <p className="mt-0.5 text-caption">{email}</p>

            <form onSubmit={handleUnlock} className="mt-4 flex flex-col gap-3.5">
              <PasswordField
                label={t("auth.masterPassword")}
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <Button type="submit" className="w-full">
                {t("auth.unlock")}
              </Button>
            </form>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3 text-caption">
          <span>Zero-knowledge · storage.session</span>
          <button
            type="button"
            onClick={() => void browser.runtime.openOptionsPage()}
            className="text-accent hover:underline cursor-pointer"
          >
            {t("ext.options")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex items-center gap-2 border-b border-border bg-surface p-2.5">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("vault.searchPlaceholder")}
            className="h-8 w-full rounded-control border border-border bg-bg pl-8 pr-2 text-[13px] text-text placeholder:text-muted"
          />
        </div>
        <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
        <button
          type="button"
          onClick={async () => {
            await browser.runtime.sendMessage({ type: "LOCK_VAULT" } satisfies ExtensionMessage);
            setUnlocked(false);
          }}
          aria-label={t("vault.lock")}
          title={t("vault.lock")}
          className="flex h-8 w-8 items-center justify-center rounded-control border border-border bg-bg text-muted hover:text-text cursor-pointer"
        >
          <Lock className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </header>

      {feedback && (
        <div className="border-b border-border bg-raised px-3 py-1.5 text-[12px] text-accent">
          {feedback}
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-3">
        {tab === "vault" && (
          <div className="flex flex-col gap-3">
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-muted">{t("ext.forThisSite")}</div>
              {matches.length === 0 ? (
                <div className="rounded-card border border-border bg-surface px-3 py-2.5 text-[12px] text-muted">
                  {t("ext.noSiteMatches")}
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {matches.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface px-3 py-2 shadow-sm"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium text-text">
                          {m.data.name}
                        </div>
                        <div className="truncate text-caption">{m.data.login?.username}</div>
                      </div>
                      <Button size="compact" onClick={() => void handleFill(m.id)}>
                        {t("ext.fill")}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 text-[12px] font-medium text-muted">{t("ext.allItems")}</div>
              <div className="divide-y divide-border rounded-card border border-border bg-surface overflow-hidden">
                {filteredAll.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-text">{item.data.name}</div>
                      <div className="truncate text-caption">{item.data.login?.username}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={t("vault.copyPassword")}
                        onClick={() => {
                          void navigator.clipboard.writeText(item.data.login?.password ?? "");
                          notify(
                            t("vault.copiedClipboard", {
                              label: t("vault.password"),
                              seconds: 30,
                            }),
                          );
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <Button size="compact" variant="secondary" onClick={() => void handleFill(item.id)}>
                        {t("ext.fill")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "generator" && (
          <div className="flex flex-col gap-3">
            <div className="rounded-card border border-border bg-surface p-3.5 text-secret break-all text-[15px] text-accent">
              {generatedPw}
            </div>
            <div className="flex gap-2">
              <Button
                className="flex-1"
                size="compact"
                onClick={() => {
                  void navigator.clipboard.writeText(generatedPw);
                  notify(
                    t("vault.copiedClipboard", { label: t("vault.password"), seconds: 30 }),
                  );
                }}
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                {t("common.copy")}
              </Button>
              <Button
                size="compact"
                variant="secondary"
                onClick={() =>
                  setGeneratedPw(
                    generatePassword({
                      length: 20,
                      uppercase: true,
                      lowercase: true,
                      digits: true,
                      symbols: true,
                    }),
                  )
                }
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                {t("gen.new")}
              </Button>
            </div>
          </div>
        )}

        {tab === "totp" && (
          <div className="flex flex-col gap-2">
            {allItems
              .filter((i) => i.data.login?.totpSecret)
              .map((item) => {
                const state = totpMap[item.id];
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-card border border-border bg-surface px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-[13px] font-medium text-text">{item.data.name}</div>
                      <div className="text-[16px] font-semibold tracking-widest text-accent text-secret">
                        {state ? `${state.code.slice(0, 3)} ${state.code.slice(3)}` : "------"}
                      </div>
                    </div>
                    <Button
                      size="compact"
                      variant="secondary"
                      onClick={() => {
                        if (state) {
                          void navigator.clipboard.writeText(state.code);
                          notify(t("vault.copiedClipboard", { label: "TOTP", seconds: 30 }));
                        }
                      }}
                    >
                      {state ? `${state.remaining} s` : "--"}
                    </Button>
                  </div>
                );
              })}
          </div>
        )}
      </main>

      <footer className="grid grid-cols-4 border-t border-border bg-surface text-[12px]">
        <button
          type="button"
          onClick={() => setTab("vault")}
          className={`flex h-10 items-center justify-center gap-1 cursor-pointer ${
            tab === "vault" ? "text-accent font-medium" : "text-muted hover:text-text"
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} />
          {t("nav.vault")}
        </button>
        <button
          type="button"
          onClick={() => setTab("generator")}
          className={`flex h-10 items-center justify-center gap-1 cursor-pointer ${
            tab === "generator" ? "text-accent font-medium" : "text-muted hover:text-text"
          }`}
        >
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
          {t("nav.generator")}
        </button>
        <button
          type="button"
          onClick={() => setTab("totp")}
          className={`flex h-10 items-center justify-center gap-1 cursor-pointer ${
            tab === "totp" ? "text-accent font-medium" : "text-muted hover:text-text"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
          TOTP
        </button>
        <button
          type="button"
          onClick={() => void browser.runtime.openOptionsPage()}
          aria-label={t("ext.options")}
          className="flex h-10 items-center justify-center gap-1 text-muted hover:text-text cursor-pointer"
        >
          <Settings className="h-3.5 w-3.5" strokeWidth={1.5} />
          {t("nav.settings")}
        </button>
      </footer>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>,
);
