// Popup de la extension (360 x 520): coincidencias del sitio primero, buscador, generador, TOTP y ajustes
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
import { Button, Input, KlaveoLogo, PasswordField } from "@klaveo/ui";
import type { ExtensionCipherEntry, ExtensionMessage } from "../../lib/messages";
import "../style.css";

type PopupTab = "vault" | "generator" | "totp";

function PopupApp() {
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
    notify("Credenciales rellenadas en la pestana activa.");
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
          <KlaveoLogo size={24} showWordmark />
          <h1 className="mt-5 text-[18px] font-semibold text-text">Desbloquear la boveda</h1>
          <p className="mt-1 text-caption">{email}</p>

          <form onSubmit={handleUnlock} className="mt-5 flex flex-col gap-4">
            <PasswordField
              label="Contraseña maestra"
              value={masterPassword}
              onChange={(e) => setMasterPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
            <Button type="submit" className="w-full">
              Desbloquear
            </Button>
          </form>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3 text-caption">
          <span>Zero-knowledge en storage.session</span>
          <button
            type="button"
            onClick={() => void browser.runtime.openOptionsPage()}
            className="text-accent hover:underline cursor-pointer"
          >
            Opciones
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-bg">
      {/* Encabezado con buscador y bloqueo */}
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
            placeholder="Buscar en la boveda"
            className="h-8 w-full rounded-control border border-border bg-bg pl-8 pr-2 text-[13px] text-text placeholder:text-muted"
          />
        </div>
        <button
          type="button"
          onClick={async () => {
            await browser.runtime.sendMessage({ type: "LOCK_VAULT" } satisfies ExtensionMessage);
            setUnlocked(false);
          }}
          aria-label="Bloquear boveda"
          title="Bloquear boveda"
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

      {/* Cuerpo principal */}
      <main className="flex-1 overflow-y-auto p-3">
        {tab === "vault" && (
          <div className="flex flex-col gap-3">
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-muted">Para este sitio</div>
              {matches.length === 0 ? (
                <div className="rounded-control border border-border bg-surface px-3 py-2.5 text-[12px] text-muted">
                  Sin coincidencias directas para la pestana actual.
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {matches.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium text-text">
                          {m.data.name}
                        </div>
                        <div className="truncate text-caption">{m.data.login?.username}</div>
                      </div>
                      <Button size="compact" onClick={() => void handleFill(m.id)}>
                        Rellenar
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 text-[12px] font-medium text-muted">Todos los elementos</div>
              <div className="divide-y divide-border rounded-control border border-border bg-surface">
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
                        aria-label="Copiar contraseña"
                        onClick={() => {
                          void navigator.clipboard.writeText(item.data.login?.password ?? "");
                          notify("Contraseña copiada. Se borrara en 30 s.");
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-text cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <Button size="compact" variant="secondary" onClick={() => void handleFill(item.id)}>
                        Rellenar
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
            <div className="rounded-control border border-border bg-surface p-3 text-secret break-all text-[15px] text-accent">
              {generatedPw}
            </div>
            <div className="flex gap-2">
              <Button
                className="flex-1"
                size="compact"
                onClick={() => {
                  void navigator.clipboard.writeText(generatedPw);
                  notify("Contraseña generada copiada.");
                }}
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                Copiar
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
                Nueva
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
                    className="flex items-center justify-between rounded-control border border-border bg-surface px-3 py-2.5"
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
                          notify("Codigo TOTP copiado.");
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

      {/* Barra inferior */}
      <footer className="grid grid-cols-4 border-t border-border bg-surface text-[12px]">
        <button
          type="button"
          onClick={() => setTab("vault")}
          className={`flex h-10 items-center justify-center gap-1 cursor-pointer ${
            tab === "vault" ? "text-accent font-medium" : "text-muted hover:text-text"
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} />
          Boveda
        </button>
        <button
          type="button"
          onClick={() => setTab("generator")}
          className={`flex h-10 items-center justify-center gap-1 cursor-pointer ${
            tab === "generator" ? "text-accent font-medium" : "text-muted hover:text-text"
          }`}
        >
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
          Generar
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
          aria-label="Abrir opciones"
          className="flex h-10 items-center justify-center gap-1 text-muted hover:text-text cursor-pointer"
        >
          <Settings className="h-3.5 w-3.5" strokeWidth={1.5} />
          Ajustes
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
