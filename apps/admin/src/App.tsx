// Consola de administracion empresarial de Klaveo con modo oscuro/claro, bordes redondeados e i18n completo (es/ca/en)
import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderLock,
  LayoutDashboard,
  LogOut,
  Plus,
  Search,
  Shield,
  UserPlus,
  Users,
} from "lucide-react";
import { AdminAuthGate, type AdminSessionInfo } from "./AdminAuthGate.js";
import {
  type OrgPolicies,
  orgPoliciesSchema,
  type OrgRole,
  translate,
} from "@klaveo/shared";
import {
  AnimatedActivityIcon,
  type AnimatedIconProps,
  AnimatedKeyIcon,
  AnimatedPage,
  AnimatedSettingsIcon,
  AnimatedShieldCheckIcon,
  AnimatedUsersIcon,
  Badge,
  Banner,
  Button,
  DataTable,
  Dialog,
  Input,
  KlaveoLogo,
  KlaveoMotionProvider,
  LocaleToggle,
  MotionCard,
  ScoreGauge,
  Select,
  SpotlightCard,
  Switch,
  type TableColumn,
  ThemeToggle,
  ToastProvider,
  useLocale,
  useTheme,
  useToast,
  VaultSecurityBento,
} from "@klaveo/ui";

type AdminTab = "overview" | "members" | "collections" | "policies" | "events" | "reports" | "sso";

interface AdminMember {
  id: string;
  name: string;
  email: string;
  role: OrgRole;
  twoFactor: boolean;
  status: "active" | "invited" | "revoked";
  recoveryEnrolled: boolean;
  lastAccessEs: string;
  lastAccessEn: string;
}

interface AdminEvent {
  id: string;
  createdAt: string;
  actor: string;
  type: string;
  target: string;
  ip: string;
}

const INITIAL_MEMBERS: AdminMember[] = [];

const INITIAL_EVENTS: AdminEvent[] = [];

function AdminConsoleInner() {
  const { pushToast } = useToast();
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const [adminSession, setAdminSession] = useState<AdminSessionInfo | null>(null);
  const [tab, setTab] = useState<AdminTab>(() => {
    try {
      const saved = localStorage.getItem("klaveo-admin-tab-v1") as AdminTab | null;
      return saved && ["overview", "members", "collections", "policies", "events", "reports", "sso"].includes(saved)
        ? saved
        : "overview";
    } catch {
      return "overview";
    }
  });
  const handleSelectTab = (next: AdminTab) => {
    setTab(next);
    try {
      localStorage.setItem("klaveo-admin-tab-v1", next);
    } catch {
      // Ignorar errores de almacenamiento
    }
  };
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);

  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);

  const [members, setMembers] = useState<AdminMember[]>(INITIAL_MEMBERS);
  const [memberQuery, setMemberQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [twoFaFilter, setTwoFaFilter] = useState<string>("all");
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(new Set());
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrgRole>("member");

  const [collections, setCollections] = useState<
    Array<{ id: string; name: string; items: number; groups: string; permEs: string; permEn: string }>
  >([]);

  const [policies, setPolicies] = useState<OrgPolicies>(() =>
    orgPoliciesSchema.parse({ requireTwoFactor: true, maxVaultTimeoutMinutes: 15 }),
  );

  const [events, setEvents] = useState<AdminEvent[]>(INITIAL_EVENTS);
  const [eventFilter, setEventFilter] = useState("");

  const [ssoProtocol, setSsoProtocol] = useState<"oidc" | "saml">("oidc");
  const [ssoEnabled, setSsoEnabled] = useState(false);
  const [ssoIssuer, setSsoIssuer] = useState("");
  const [verifiedDomains, setVerifiedDomains] = useState("");
  const [scimTokenPreview, setScimTokenPreview] = useState<string | null>(null);
  const [newCollectionName, setNewCollectionName] = useState("");

  useEffect(() => {
    if (!adminSession?.connected || !adminSession.client || !adminSession.orgId) return;
    const client = adminSession.client;
    const orgId = adminSession.orgId;
    void (async () => {
      try {
        const [orgRes, evtRes, ssoRes] = await Promise.all([
          client.getOrganization(orgId),
          client.getOrgEvents(orgId, "json").catch(() => ({ events: [] })),
          client.getSso(orgId).catch(() => ({ sso: null })),
        ]);
        setPolicies(orgPoliciesSchema.parse(orgRes.organization.policies ?? {}));
        setMembers(
          orgRes.members.map((m) => ({
            id: m.id,
            name: m.name || m.email.split("@")[0] || m.email,
            email: m.email,
            role: m.role,
            twoFactor: m.twoFactorEnabled,
            status: m.status === "confirmed" ? "active" : m.status === "revoked" ? "revoked" : "invited",
            recoveryEnrolled: m.recoveryEnrolled,
            lastAccessEs: m.createdAt.slice(0, 10),
            lastAccessEn: m.createdAt.slice(0, 10),
          })),
        );
        setCollections(
          orgRes.collections.map((c) => ({
            id: c.id,
            name: c.nameEnc,
            items: 0,
            groups: `${Object.keys(c.memberPermissions).length}`,
            permEs: "Gestionar",
            permEn: "Manage",
          })),
        );
        setEvents(
          evtRes.events.map((ev) => ({
            id: ev.id,
            createdAt: ev.createdAt.slice(0, 16).replace("T", " "),
            actor: ev.actorEmail ?? adminSession.email,
            type: ev.type,
            target: ev.targetId ?? "-",
            ip: ev.ip,
          })),
        );
        if (ssoRes.sso) {
          setSsoEnabled(ssoRes.sso.enabled);
          setSsoProtocol(ssoRes.sso.protocol);
          setSsoIssuer(ssoRes.sso.oidcIssuerUrl ?? ssoRes.sso.samlEntryPoint ?? "");
          setVerifiedDomains(ssoRes.sso.verifiedDomains.join(", "));
        }
      } catch {
        // Mantener estado actual si falla la carga inicial
      }
    })();
  }, [adminSession]);

  const roleLabel = (role: OrgRole) => {
    const map: Record<OrgRole, string> = {
      owner: t("admin.roleOwner"),
      admin: t("admin.roleAdmin"),
      manager: t("admin.roleManager"),
      member: t("admin.roleMember"),
      auditor: t("admin.roleAuditor"),
    };
    return map[role];
  };

  const statusLabel = (s: AdminMember["status"]) =>
    s === "active"
      ? t("admin.statusActive")
      : s === "revoked"
        ? t("admin.statusRevoked")
        : t("admin.statusInvited");

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q) && !m.email.toLowerCase().includes(q)) {
        return false;
      }
      if (roleFilter !== "all" && m.role !== roleFilter) return false;
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (twoFaFilter === "active" && !m.twoFactor) return false;
      if (twoFaFilter === "missing" && m.twoFactor) return false;
      return true;
    });
  }, [members, memberQuery, roleFilter, statusFilter, twoFaFilter]);

  const memberColumns: TableColumn<AdminMember>[] = [
    {
      key: "name",
      header: t("admin.colName"),
      sortable: true,
      sortValue: (m) => m.name,
      render: (m) => (
        <div>
          <div className="font-medium text-text">{m.name}</div>
          <div className="text-caption">{m.email}</div>
        </div>
      ),
    },
    {
      key: "role",
      header: t("admin.colRole"),
      sortable: true,
      sortValue: (m) => m.role,
      render: (m) => <Badge variant="neutral">{roleLabel(m.role)}</Badge>,
    },
    {
      key: "twoFactor",
      header: t("admin.col2fa"),
      render: (m) =>
        m.twoFactor ? (
          <Badge variant="primary">{t("common.enabled")}</Badge>
        ) : (
          <Badge variant="warning">{t("admin.twoFaMissing")}</Badge>
        ),
    },
    {
      key: "status",
      header: t("admin.colStatus"),
      sortable: true,
      sortValue: (m) => m.status,
      render: (m) => (
        <Badge
          variant={m.status === "active" ? "primary" : m.status === "revoked" ? "danger" : "info"}
        >
          {statusLabel(m.status)}
        </Badge>
      ),
    },
    {
      key: "lastAccess",
      header: t("admin.colAccess"),
      render: (m) => (
        <span className="text-muted">{locale === "en" ? m.lastAccessEn : m.lastAccessEs}</span>
      ),
    },
  ];

  const handleBulkRevoke = async () => {
    const ids = Array.from(selectedMembers);
    if (adminSession?.connected && adminSession.client && adminSession.orgId) {
      await Promise.allSettled(
        ids.map((id) => adminSession.client!.revokeMember(adminSession.orgId!, id)),
      );
    }
    setMembers((prev) =>
      prev.map((m) => (selectedMembers.has(m.id) ? { ...m, status: "revoked" } : m)),
    );
    setEvents((prev) => [
      {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString().slice(0, 16).replace("T", " "),
        actor: adminSession?.email ?? "admin@klaveo.local",
        type: "org.members_bulk_revoked",
        target: `${selectedMembers.size} members`,
        ip: "127.0.0.1",
      },
      ...prev,
    ]);
    setSelectedMembers(new Set());
    pushToast({ message: t("admin.revokedToast") });
  };

  const handleExportEventsCsv = () => {
    const header = "date,actor,type,target,ip";
    const lines = events.map((e) => `${e.createdAt},${e.actor},${e.type},${e.target},${e.ip}`);
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "klaveo-audit-events.csv";
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ message: t("admin.eventsExportedToast") });
  };

  const nav: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<AnimatedIconProps>;
  }> = [
    { id: "overview", label: t("admin.overview"), icon: LayoutDashboard },
    { id: "members", label: t("admin.members"), icon: AnimatedUsersIcon },
    { id: "collections", label: t("admin.groups"), icon: FolderLock },
    { id: "policies", label: t("admin.policies"), icon: AnimatedSettingsIcon },
    { id: "events", label: t("admin.events"), icon: AnimatedActivityIcon },
    { id: "reports", label: t("admin.reports"), icon: AnimatedShieldCheckIcon },
    { id: "sso", label: t("admin.ssoScim"), icon: AnimatedKeyIcon },
  ];

  const missing2faCount = members.filter((m) => !m.twoFactor && m.status !== "revoked").length;
  const activeMembersCount = members.filter((m) => m.status !== "revoked").length;
  const twoFaAdoptionPct =
    activeMembersCount === 0
      ? 100
      : Math.round(((activeMembersCount - missing2faCount) / activeMembersCount) * 100);
  const recoveryPct =
    members.length === 0
      ? 100
      : Math.round((members.filter((m) => m.recoveryEnrolled).length / members.length) * 100);
  const complianceScore = Math.min(
    100,
    Math.round(
      twoFaAdoptionPct * 0.55 +
        recoveryPct * 0.25 +
        (policies.requireTwoFactor ? 12 : 0) +
        (policies.maxVaultTimeoutMinutes && policies.maxVaultTimeoutMinutes <= 30 ? 8 : 0),
    ),
  );

  if (!adminSession) {
    return (
      <AdminAuthGate
        locale={locale}
        theme={theme}
        onLocaleChange={setLocale}
        onThemeChange={setTheme}
        onAuthenticated={setAdminSession}
      />
    );
  }

  const activeAdminNav = nav.find((n) => n.id === tab) ?? nav[0]!;
  const adminInitials = (adminSession.email.slice(0, 2) || "AD").toUpperCase();

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#15271F] text-text">
      {/* Barra lateral fija estilo Bitwarden Admin Console */}
      <aside className="flex w-[244px] shrink-0 flex-col bg-[#15271F] text-[#E4EEE8]">
        <div className="flex h-14 items-center justify-between border-b border-[#264236] px-4">
          <KlaveoLogo
            size={24}
            showWordmark
            wordmarkClassName="text-[#FFFFFF] font-semibold tracking-tight text-[17px]"
          />
          <span className="rounded bg-[#1B3228] border border-[#264236] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider text-[#7CCBA2]">
            ADMIN
          </span>
        </div>

        <div className="border-b border-[#264236] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="truncate text-[13px] font-medium text-[#E4EEE8]">{adminSession.orgName}</div>
            <Badge variant={adminSession.connected ? "primary" : "info"}>
              {adminSession.connected ? "API" : "Local"}
            </Badge>
          </div>
          <div className="truncate text-[11.5px] text-[#93AB9D]">{adminSession.email}</div>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 p-2 overflow-y-auto" aria-label={t("admin.badge")}>
          {nav.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                onMouseEnter={() => setHoveredNav(item.id)}
                onMouseLeave={() => setHoveredNav(null)}
                className={`flex h-9 items-center gap-2.5 rounded-control px-3 text-[13px] transition-colors cursor-pointer ${
                  active
                    ? "bg-[#2E8B62] text-[#FFFFFF] font-medium"
                    : "text-[#C5D6CC] hover:bg-[#1B3228] hover:text-[#FFFFFF]"
                }`}
              >
                <Icon
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.6}
                  animate={hoveredNav === item.id}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#264236] p-2.5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setAdminSession(null)}
            className="flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13px] text-[#C5D6CC] hover:bg-[#1B3228] hover:text-[#E0675F] cursor-pointer"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.5} />
            <span>{t("auth.signOut")}</span>
          </button>
          <div className="px-2 text-[11px] text-[#93AB9D]">{t("admin.zeroKnowledgeFooter")}</div>
        </div>
      </aside>

      {/* Marco principal redondeado estilo Bitwarden */}
      <div className="flex flex-1 flex-col overflow-hidden bg-bg lg:mt-2 lg:rounded-tl-[14px] lg:border-l lg:border-t lg:border-border">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="truncate text-[17px] font-semibold tracking-tight text-text">
              {activeAdminNav.label}
            </h1>
            <Badge variant="neutral">{adminSession.orgName}</Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button size="compact" variant="secondary" onClick={handleExportEventsCsv}>
              <Download className="h-3.5 w-3.5" strokeWidth={1.6} />
              CSV
            </Button>
            <Button size="compact" onClick={() => setInviteOpen(true)}>
              <UserPlus className="h-3.5 w-3.5" strokeWidth={1.6} />
              {t("admin.sendInvite")}
            </Button>
            <LocaleToggle locale={locale} onChange={setLocale} />
            <ThemeToggle theme={theme} onChange={setTheme} locale={locale} compact />
            <span
              title={adminSession.email}
              className="hidden sm:flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-white"
            >
              {adminInitials}
            </span>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
            <AnimatePresence mode="wait">
            {tab === "overview" && (
              <AnimatedPage key="admin-overview" className="flex flex-col gap-6">
                <header>
                  <h2 className="text-[18px] font-semibold text-text">{t("admin.overviewTitle")}</h2>
                  <p className="mt-1 text-caption">{t("admin.overviewSubtitle")}</p>
                </header>

              {missing2faCount > 0 && (
                <Banner
                  variant="warning"
                  title={t("admin.missing2faAlert", { count: missing2faCount })}
                  action={
                    <Button size="compact" variant="secondary" onClick={() => handleSelectTab("members")}>
                      {t("admin.reviewMembers")}
                    </Button>
                  }
                >
                  {t("admin.missing2faDesc")}
                </Banner>
              )}

              <VaultSecurityBento
                title={t("admin.overviewTitle")}
                subtitle={t("admin.zeroKnowledgeFooter")}
                statusLabel={adminSession.connected ? "API" : "Local"}
              />

              <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4 items-stretch">
                <MotionCard
                  index={0}
                  className="flex flex-col items-center justify-center rounded-panel border border-border bg-surface p-5 shadow-panel"
                >
                  <ScoreGauge score={complianceScore} label={t("auth2fa.scoreTitle")} size={118} />
                </MotionCard>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {[
                    { label: t("admin.kpiActiveMembers"), value: members.filter((m) => m.status === "active").length, icon: Users },
                    { label: t("admin.kpi2faAdoption"), value: `${twoFaAdoptionPct} %`, icon: Shield },
                    { label: t("admin.kpiCollections"), value: collections.length, icon: FolderLock },
                    { label: t("admin.kpiEvents24h"), value: events.length, icon: Activity },
                  ].map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                      <SpotlightCard key={kpi.label} className="p-4">
                        <div className="flex items-center justify-between text-muted text-[12px]">
                          <span>{kpi.label}</span>
                          <Icon className="h-4 w-4 text-accent" strokeWidth={1.5} />
                        </div>
                        <div className="mt-2 text-[24px] font-semibold text-text text-secret">
                          {kpi.value}
                        </div>
                      </SpotlightCard>
                    );
                  })}
                </div>
              </div>
            </AnimatedPage>
          )}

          {tab === "members" && (
            <AnimatedPage key="admin-members" className="flex flex-col gap-6">
              <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-title text-text">{t("admin.members")}</h1>
                  <p className="mt-1 text-caption">{t("admin.membersSubtitle")}</p>
                </div>
                <Button onClick={() => setInviteOpen(true)}>
                  <UserPlus className="h-4 w-4" strokeWidth={1.5} />
                  {t("admin.inviteMembers")}
                </Button>
              </header>

              <div className="flex flex-wrap items-center gap-2 rounded-panel border border-border bg-surface p-3 shadow-panel">
                <div className="relative flex-1 min-w-[200px]">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                    strokeWidth={1.5}
                  />
                  <input
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                    placeholder={t("admin.searchMembers")}
                    className="h-8 w-full rounded-control border border-border bg-bg pl-9 pr-3 text-[13px] text-text placeholder:text-muted"
                  />
                </div>
                <Select
                  compact
                  aria-label={t("admin.colRole")}
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  options={[
                    { value: "all", label: t("admin.filterRoleAll") },
                    { value: "owner", label: t("admin.roleOwner") },
                    { value: "admin", label: t("admin.roleAdmin") },
                    { value: "manager", label: t("admin.roleManager") },
                    { value: "member", label: t("admin.roleMember") },
                    { value: "auditor", label: t("admin.roleAuditor") },
                  ]}
                />
                <Select
                  compact
                  aria-label={t("admin.colStatus")}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={[
                    { value: "all", label: t("admin.filterStatusAll") },
                    { value: "active", label: t("admin.statusActive") },
                    { value: "invited", label: t("admin.statusInvited") },
                    { value: "revoked", label: t("admin.statusRevoked") },
                  ]}
                />
                <Select
                  compact
                  aria-label={t("admin.col2fa")}
                  value={twoFaFilter}
                  onChange={(e) => setTwoFaFilter(e.target.value)}
                  options={[
                    { value: "all", label: t("admin.filter2faAll") },
                    { value: "active", label: t("admin.filter2faActive") },
                    { value: "missing", label: t("admin.filter2faMissing") },
                  ]}
                />
                {selectedMembers.size > 0 && (
                  <Button size="compact" variant="danger" onClick={handleBulkRevoke}>
                    {t("admin.revokeBulk", { count: selectedMembers.size })}
                  </Button>
                )}
              </div>

              <DataTable
                rows={filteredMembers}
                columns={memberColumns}
                selectable
                selectedIds={selectedMembers}
                onSelectionChange={setSelectedMembers}
              />
            </AnimatedPage>
          )}

          {tab === "collections" && (
            <AnimatedPage key="admin-collections" className="flex flex-col gap-6">
              <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-title text-text">{t("admin.groups")}</h1>
                  <p className="mt-1 text-caption">{t("admin.groupsSubtitle")}</p>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = newCollectionName.trim();
                    if (!name) return;
                    void (async () => {
                      let id: string = crypto.randomUUID();
                      if (adminSession?.connected && adminSession.client && adminSession.orgId) {
                        const res = await adminSession.client.createCollection(adminSession.orgId, name);
                        id = res.id;
                      }
                      setCollections((prev) => [
                        ...prev,
                        {
                          id,
                          name,
                          items: 0,
                          groups: "-",
                          permEs: "Editar",
                          permEn: "Edit",
                        },
                      ]);
                      setNewCollectionName("");
                      pushToast({ message: t("admin.collectionCreatedToast") });
                    })();
                  }}
                  className="flex items-center gap-2"
                >
                  <Input
                    compact
                    value={newCollectionName}
                    onChange={(e) => setNewCollectionName(e.target.value)}
                    placeholder={t("admin.colCollection")}
                  />
                  <Button type="submit" variant="secondary">
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                    {t("admin.newCollection")}
                  </Button>
                </form>
              </header>
              <DataTable
                rows={collections}
                columns={[
                  { key: "name", header: t("admin.colCollection"), render: (c) => <span className="font-medium">{c.name}</span> },
                  { key: "items", header: t("admin.colItems"), render: (c) => <span className="text-secret">{c.items}</span> },
                  { key: "groups", header: t("admin.colGroups"), render: (c) => <span className="text-muted">{c.groups}</span> },
                  {
                    key: "permission",
                    header: t("admin.colPermission"),
                    render: (c) => <Badge variant="primary">{locale === "en" ? c.permEn : c.permEs}</Badge>,
                  },
                ]}
              />
            </AnimatedPage>
          )}

          {tab === "policies" && (
            <AnimatedPage key="admin-policies" className="flex flex-col gap-6">
              <header className="flex items-center justify-between">
                <div>
                  <h1 className="text-title text-text">{t("admin.policiesTitle")}</h1>
                  <p className="mt-1 text-caption">{t("admin.policiesSubtitle")}</p>
                </div>
                <Button
                  onClick={() => {
                    void (async () => {
                      if (adminSession?.connected && adminSession.client && adminSession.orgId) {
                        await adminSession.client.updatePolicies(adminSession.orgId, policies);
                      }
                      pushToast({ message: t("admin.policiesSavedToast") });
                    })();
                  }}
                >
                  {t("common.save")}
                </Button>
              </header>

              <div className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-5">
                <Switch
                  checked={policies.requireTwoFactor}
                  onCheckedChange={(v) => setPolicies({ ...policies, requireTwoFactor: v })}
                  label={t("admin.polRequire2fa")}
                  description={t("admin.polRequire2faDesc")}
                />
                <Switch
                  checked={policies.disableExport}
                  onCheckedChange={(v) => setPolicies({ ...policies, disableExport: v })}
                  label={t("admin.polDisableExport")}
                  description={t("admin.polDisableExportDesc")}
                />
                <Switch
                  checked={policies.disablePersonalVault}
                  onCheckedChange={(v) => setPolicies({ ...policies, disablePersonalVault: v })}
                  label={t("admin.polDisablePersonal")}
                  description={t("admin.polDisablePersonalDesc")}
                />
                <Switch
                  checked={policies.disableSends}
                  onCheckedChange={(v) => setPolicies({ ...policies, disableSends: v })}
                  label={t("admin.polDisableSends")}
                  description={t("admin.polDisableSendsDesc")}
                />
                <Switch
                  checked={policies.requireSso}
                  onCheckedChange={(v) => setPolicies({ ...policies, requireSso: v })}
                  label={t("admin.polRequireSso")}
                  description={t("admin.polRequireSsoDesc")}
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-border pt-4">
                  <Input
                    label={t("admin.polMinMasterLen")}
                    type="number"
                    min={10}
                    max={64}
                    value={policies.masterPasswordMinLength}
                    onChange={(e) =>
                      setPolicies({ ...policies, masterPasswordMinLength: Number(e.target.value) || 12 })
                    }
                  />
                  <Input
                    label={t("admin.polMaxTimeout")}
                    type="number"
                    min={1}
                    max={1440}
                    value={policies.maxVaultTimeoutMinutes ?? 15}
                    onChange={(e) =>
                      setPolicies({ ...policies, maxVaultTimeoutMinutes: Number(e.target.value) || 15 })
                    }
                  />
                  <Input
                    label={t("admin.polMinKdf")}
                    type="number"
                    min={16384}
                    value={policies.minKdfMemoryKiB}
                    onChange={(e) =>
                      setPolicies({ ...policies, minKdfMemoryKiB: Number(e.target.value) || 65536 })
                    }
                  />
                </div>
              </div>
            </AnimatedPage>
          )}

          {tab === "events" && (
            <AnimatedPage key="admin-events" className="flex flex-col gap-6">
              <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-title text-text">{t("admin.eventsTitle")}</h1>
                  <p className="mt-1 text-caption">{t("admin.eventsSubtitle")}</p>
                </div>
                <Button variant="secondary" onClick={handleExportEventsCsv}>
                  <Download className="h-4 w-4" strokeWidth={1.5} />
                  {t("admin.exportEventsCsv")}
                </Button>
              </header>

              <Input
                compact
                placeholder={t("admin.filterEvents")}
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
              />

              <DataTable
                rows={events.filter(
                  (e) =>
                    !eventFilter.trim() ||
                    e.type.toLowerCase().includes(eventFilter.toLowerCase()) ||
                    e.actor.toLowerCase().includes(eventFilter.toLowerCase()),
                )}
                columns={[
                  { key: "createdAt", header: t("admin.colDate"), render: (e) => <span className="text-secret text-muted">{e.createdAt}</span> },
                  { key: "type", header: t("admin.colEvent"), render: (e) => <Badge variant="info">{e.type}</Badge> },
                  { key: "actor", header: t("admin.colActor"), render: (e) => <span>{e.actor}</span> },
                  { key: "target", header: t("admin.colTarget"), render: (e) => <span className="text-muted">{e.target}</span> },
                  { key: "ip", header: t("admin.colIp"), render: (e) => <span className="text-secret text-muted">{e.ip}</span> },
                ]}
              />
            </AnimatedPage>
          )}

          {tab === "reports" && (
            <AnimatedPage key="admin-reports" className="flex flex-col gap-5">
              <header>
                <h1 className="text-title text-text">{t("admin.reportsTitle")}</h1>
                <p className="mt-1 text-caption">{t("admin.reportsSubtitle")}</p>
              </header>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <MotionCard
                  index={0}
                  className="flex flex-col items-center justify-center rounded-panel border border-border bg-surface p-5 shadow-panel"
                >
                  <ScoreGauge score={complianceScore} label={t("auth2fa.scoreTitle")} size={112} />
                </MotionCard>
                <MotionCard index={1} className="rounded-panel border border-border bg-surface p-5 shadow-panel">
                  <div className="flex items-center gap-2 font-medium text-text">
                    <AlertTriangle className="h-4 w-4 text-warning" strokeWidth={1.5} />
                    {t("admin.reportNo2faTitle")}
                  </div>
                  <p className="mt-2 text-[28px] font-semibold text-secret">{missing2faCount}</p>
                  <p className="mt-1 text-caption">{t("admin.reportNo2faDesc")}</p>
                </MotionCard>
                <MotionCard index={2} className="rounded-panel border border-border bg-surface p-5 shadow-panel">
                  <div className="flex items-center gap-2 font-medium text-text">
                    <CheckCircle2 className="h-4 w-4 text-accent" strokeWidth={1.5} />
                    {t("admin.reportRecoveryTitle")}
                  </div>
                  <p className="mt-2 text-[28px] font-semibold text-secret">
                    {members.filter((m) => m.recoveryEnrolled).length} / {members.length}
                  </p>
                  <p className="mt-1 text-caption">{t("admin.reportRecoveryDesc")}</p>
                </MotionCard>
              </div>
            </AnimatedPage>
          )}

          {tab === "sso" && (
            <AnimatedPage key="admin-sso" className="flex flex-col gap-6">
              <header>
                <h1 className="text-title text-text">{t("admin.ssoTitle")}</h1>
                <p className="mt-1 text-caption">{t("admin.ssoSubtitle")}</p>
              </header>

              <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
                <Switch
                  checked={ssoEnabled}
                  onCheckedChange={setSsoEnabled}
                  label={t("admin.ssoEnable")}
                  description={t("admin.ssoEnableDesc")}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Select
                    label={t("admin.ssoProtocol")}
                    value={ssoProtocol}
                    onChange={(e) => setSsoProtocol(e.target.value as "oidc" | "saml")}
                    options={[
                      { value: "oidc", label: "OpenID Connect (OIDC)" },
                      { value: "saml", label: "SAML 2.0" },
                    ]}
                  />
                  <Input
                    label={t("admin.ssoDomains")}
                    value={verifiedDomains}
                    onChange={(e) => setVerifiedDomains(e.target.value)}
                  />
                </div>
                <Input
                  label={ssoProtocol === "oidc" ? "OIDC Issuer URL" : "SAML 2.0 Entry Point URL"}
                  value={ssoIssuer}
                  onChange={(e) => setSsoIssuer(e.target.value)}
                />
                <div>
                  <Button
                    onClick={() => {
                      void (async () => {
                        if (adminSession?.connected && adminSession.client && adminSession.orgId) {
                          const domains = verifiedDomains
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          await adminSession.client.updateSso(adminSession.orgId, {
                            protocol: ssoProtocol,
                            enabled: ssoEnabled,
                            oidcIssuerUrl: ssoProtocol === "oidc" ? ssoIssuer || undefined : undefined,
                            samlEntryPoint: ssoProtocol === "saml" ? ssoIssuer || undefined : undefined,
                            verifiedDomains: domains,
                          });
                        }
                        pushToast({ message: t("admin.ssoSavedToast") });
                      })();
                    }}
                  >
                    {t("admin.ssoSave")}
                  </Button>
                </div>
              </section>

              <section className="rounded-panel border border-border bg-surface p-5 shadow-panel flex flex-col gap-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-text">{t("admin.scimTitle")}</div>
                    <div className="text-caption text-secret">
                      Endpoint: {window.location.origin}/api/v1/scim/v2
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      void (async () => {
                        if (adminSession?.connected && adminSession.client && adminSession.orgId) {
                          const res = await adminSession.client.createScimToken(adminSession.orgId);
                          setScimTokenPreview(res.token);
                        } else {
                          setScimTokenPreview(`scim_${crypto.randomUUID().replace(/-/g, "")}`);
                        }
                        pushToast({ message: t("admin.scimToast") });
                      })();
                    }}
                  >
                    {t("admin.scimGenerate")}
                  </Button>
                </div>
                {scimTokenPreview && (
                  <Banner variant="info" title={t("admin.scimOnce")}>
                    <code className="text-secret break-all">{scimTokenPreview}</code>
                  </Banner>
                )}
              </section>
            </AnimatedPage>
          )}
          </AnimatePresence>
          </div>
        </main>
      </div>

      <Dialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        title={t("admin.inviteDialogTitle")}
        description={t("admin.inviteDialogDesc")}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const email = inviteEmail.trim().toLowerCase();
            if (!email) return;
            void (async () => {
              if (adminSession?.connected && adminSession.client && adminSession.orgId) {
                await adminSession.client.inviteMember(adminSession.orgId, email, inviteRole);
              }
              setMembers((prev) => [
                {
                  id: crypto.randomUUID(),
                  name: email.split("@")[0]!,
                  email,
                  role: inviteRole,
                  twoFactor: false,
                  status: "invited",
                  recoveryEnrolled: false,
                  lastAccessEs: "nunca",
                  lastAccessEn: "never",
                },
                ...prev,
              ]);
              setInviteEmail("");
              setInviteOpen(false);
              pushToast({ message: t("admin.inviteSentToast") });
            })();
          }}
          className="flex flex-col gap-4"
        >
          <Input
            label={t("admin.corpEmail")}
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder={t("auth.emailPlaceholder")}
            required
          />
          <Select
            label={t("admin.orgRole")}
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as OrgRole)}
            options={[
              { value: "member", label: t("admin.roleMember") },
              { value: "manager", label: t("admin.roleManager") },
              { value: "admin", label: t("admin.roleAdmin") },
              { value: "auditor", label: t("admin.roleAuditor") },
            ]}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("admin.sendInvite")}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

export const App: React.FC = () => (
  <KlaveoMotionProvider>
    <ToastProvider>
      <AdminConsoleInner />
    </ToastProvider>
  </KlaveoMotionProvider>
);
