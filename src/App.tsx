import React, { useEffect, useState } from "react";
import {
  Activity,
  Compass,
  FileStack,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { api, setAuthToken } from "./api";
import { AdminSecurityView } from "./components/AdminSecurityView";
import { AssistantView } from "./components/AssistantView";
import { AuthView } from "./components/AuthView";
import { BlueprintView } from "./components/BlueprintView";
import { DashboardView } from "./components/DashboardView";
import { DocumentsView } from "./components/DocumentsView";
import { EvaluationView } from "./components/EvaluationView";
import { SearchView } from "./components/SearchView";
import type { AppRoute, SafeUser } from "./types";

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "assistant", label: "Knowledge Assistant", icon: MessageSquareText },
  { id: "search", label: "Semantic Search", icon: Search },
  { id: "documents", label: "Documents", icon: FileStack },
  { id: "admin", label: "Admin & Security", icon: ShieldCheck },
  { id: "evaluation", label: "Evaluation Suite", icon: FlaskConical },
  { id: "blueprint", label: "Project Blueprint", icon: Compass },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  overview: "Overview",
  assistant: "Knowledge Assistant",
  search: "Semantic Search",
  documents: "Documents",
  admin: "Admin & Security",
  evaluation: "Evaluation Suite",
  blueprint: "Project Blueprint",
};

export default function App() {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [route, setRoute] = useState<AppRoute>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [personas, setPersonas] = useState<SafeUser[]>([]);
  const [switchingRole, setSwitchingRole] = useState(false);

  useEffect(() => {
    if (user) {
      api
        .getPersonas()
        .then((res) => setPersonas(res.personas))
        .catch(() => setPersonas([]));
    }
  }, [user]);

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setRoute("overview");
  };

  const handleQuickPersonaSwitch = async (personaId: string) => {
    if (!personaId || personaId === user?.id) return;
    setSwitchingRole(true);
    try {
      const res = await api.demoLogin(personaId);
      setAuthToken(res.token);
      setUser(res.user);
    } finally {
      setSwitchingRole(false);
    }
  };

  if (!user) {
    return (
      <AuthView
        onAuthenticated={(signedInUser) => {
          setUser(signedInUser);
          setRoute("overview");
        }}
      />
    );
  }

  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0F172A]/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[252px] bg-white border-r border-[#E2E8F0] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-[60px] px-5 border-b border-[#EEF2F6] flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setRoute("overview");
              setSidebarOpen(false);
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="h-8 w-8 rounded-lg bg-[#0F172A] flex items-center justify-center">
              <ShieldCheck className="h-4.5 w-4.5 text-white" />
            </div>
            <span className="font-display text-[17px] font-semibold tracking-tight text-[#0F172A]">
              VaultIQ
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-[#64748B]"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setRoute(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-[#EFF6FF] text-[#1D4ED8]"
                    : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#1D4ED8]" : "text-[#64748B]"}`} />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Account footer */}
        <div className="p-4 border-t border-[#EEF2F6] space-y-3">
          <div className="flex items-center gap-3">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-full object-cover shrink-0 bg-[#E2E8F0]"
              />
            ) : (
              <div className="h-9 w-9 rounded-full bg-[#0F172A] text-white text-[12px] font-semibold flex items-center justify-center shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-[#0F172A] truncate">{user.name}</div>
              <div className="text-[11.5px] text-[#64748B] truncate capitalize">
                {user.role} · {user.department}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="h-[60px] bg-white border-b border-[#E2E8F0] px-4 sm:px-7 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-[#475569] hover:bg-[#F1F5F9]"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-[13.5px] min-w-0 truncate">
              <span className="text-[#64748B] hidden sm:inline">VaultIQ</span>
              <span className="text-[#CBD5E1] hidden sm:inline">/</span>
              <span className="font-display font-semibold text-[#0F172A] truncate">
                {ROUTE_TITLES[route]}
              </span>
            </div>
          </div>

          {user.isDemo && personas.length > 0 ? (
            <div className="flex items-center gap-2.5 shrink-0">
              <Activity className="h-3.5 w-3.5 text-[#64748B] hidden sm:inline" />
              <label htmlFor="role-switcher" className="text-[12.5px] text-[#64748B] hidden sm:inline">
                Test Role:
              </label>
              <select
                id="role-switcher"
                value={user.id}
                disabled={switchingRole}
                onChange={(e) => void handleQuickPersonaSwitch(e.target.value)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none cursor-pointer"
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="text-[12.5px] text-[#64748B] capitalize whitespace-nowrap shrink-0">
              {user.role} · {user.department}
            </div>
          )}
        </header>

        {/* Active workspace viewport */}
        <main className="flex-1 p-5 sm:p-7 max-w-[1380px] w-full mx-auto">
          {route === "overview" && <DashboardView user={user} onNavigate={setRoute} />}
          {route === "assistant" && <AssistantView user={user} />}
          {route === "search" && <SearchView user={user} />}
          {route === "documents" && <DocumentsView user={user} />}
          {route === "admin" && <AdminSecurityView user={user} />}
          {route === "evaluation" && <EvaluationView />}
          {route === "blueprint" && <BlueprintView />}
        </main>
      </div>
    </div>
  );
}
