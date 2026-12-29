import React, { useEffect, useState } from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { api } from "../api";
import type { AuditLogEntry, EnterpriseDocument, SafeUser, UserRole } from "../types";

interface AdminSecurityViewProps {
  user: SafeUser;
}

export function AdminSecurityView({ user }: AdminSecurityViewProps) {
  const [tab, setTab] = useState<"users" | "matrix" | "audit">("matrix");
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [docs, setDocs] = useState<EnterpriseDocument[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [logFilter, setLogFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = async () => {
    if (user.role !== "admin") return;
    setLoading(true);
    setError(null);
    try {
      const [matrixRes, logsRes] = await Promise.all([
        api.getPermissionMatrix(),
        api.getAuditLogs(logFilter),
      ]);
      setDocs(matrixRes.documents);
      setUsers(matrixRes.users);
      setLogs(logsRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin console data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [user.role, logFilter]);

  if (user.role !== "admin") {
    return (
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-10 text-center space-y-3 max-w-xl mx-auto mt-10">
        <ShieldAlert className="h-8 w-8 text-[#B45309] mx-auto" />
        <h2 className="font-display text-[20px] font-semibold text-[#0F172A]">
          Administrator Privileges Required
        </h2>
        <p className="text-[14px] text-[#475569]">
          Your current session is signed in as <span className="font-medium capitalize">{user.role}</span> ({user.department}). Switch to the Administrator persona (Priya Nair) to manage roles, document access matrices, and full security audit logs.
        </p>
      </div>
    );
  }

  const handleRoleToggle = async (doc: EnterpriseDocument, role: UserRole) => {
    if (role === "admin") return;
    const current = doc.permissions.allowedRoles;
    const next = current.includes(role) ? current.filter((r) => r !== role) : [...current, role];
    try {
      const res = await api.updatePermissions(doc.id, {
        allowedRoles: next.includes("admin") ? next : ["admin", ...next],
        allowedDepartments: doc.permissions.allowedDepartments,
        sensitivity: doc.sensitivity,
      });
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? res.document : d)));
      setNotice(`Updated "${doc.title}" role grant for ${role}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update permission matrix.");
    }
  };

  const handleUserRoleChange = async (targetUser: SafeUser, role: UserRole) => {
    try {
      const res = await api.updateUserRole(targetUser.id, role);
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? res.user : u)));
      setNotice(`Updated ${targetUser.name} role to ${role}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Role update failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#0F172A]">
            Admin &amp; Access Security
          </h2>
          <p className="text-[14px] text-[#475569] mt-1">
            Manage RBAC roles, live document permission matrices, and audit trail events.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Segmented tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-fit">
        {(
          [
            { id: "matrix", label: "Permission Matrix" },
            { id: "users", label: "Users & Roles" },
            { id: "audit", label: "Audit Log" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id ? "bg-white text-[#0F172A] shadow-sm" : "text-[#475569] hover:text-[#0F172A]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-[13px] text-[#166534]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-[13px] text-[#991B1B]">
          {error}
        </div>
      )}

      {tab === "matrix" && (
        <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EEF2F6]">
            <h3 className="font-display text-[15px] font-semibold text-[#0F172A]">
              Live Document Role Access Matrix
            </h3>
            <p className="text-[12.5px] text-[#64748B] mt-0.5">
              Changes apply immediately to vector retrieval filtering and revoke previously cited excerpts.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-3 px-6">Document</th>
                  <th className="py-3 px-3">Sensitivity</th>
                  <th className="py-3 px-3">Departments</th>
                  <th className="py-3 px-3 text-center">Admin</th>
                  <th className="py-3 px-3 text-center">Manager</th>
                  <th className="py-3 px-6 text-center">Employee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#64748B]">
                      Loading matrix…
                    </td>
                  </tr>
                ) : (
                  docs.map((doc) => (
                    <tr key={doc.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-6">
                        <div className="font-medium text-[#0F172A]">{doc.title}</div>
                        <div className="text-[12px] text-[#64748B]">{doc.department} · {doc.chunkCount} chunks</div>
                      </td>
                      <td className="py-3 px-3 text-[12.5px] text-[#475569]">{doc.sensitivity}</td>
                      <td className="py-3 px-3 text-[12.5px] text-[#475569]">
                        {doc.permissions.allowedDepartments.join(", ")}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <input type="checkbox" checked disabled className="h-4 w-4 accent-[#1D4ED8]" />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={doc.permissions.allowedRoles.includes("manager")}
                          onChange={() => void handleRoleToggle(doc, "manager")}
                          className="h-4 w-4 accent-[#1D4ED8] cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-6 text-center">
                        <input
                          type="checkbox"
                          checked={doc.permissions.allowedRoles.includes("employee")}
                          onChange={() => void handleRoleToggle(doc, "employee")}
                          className="h-4 w-4 accent-[#1D4ED8] cursor-pointer"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-3 px-6">User</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Account Type</th>
                  <th className="py-3 px-6 text-right">Assigned Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-6">
                      <div className="font-medium text-[#0F172A]">{u.name}</div>
                      <div className="text-[12px] text-[#64748B] font-mono">{u.email}</div>
                    </td>
                    <td className="py-3 px-3 text-[#334155]">{u.department}</td>
                    <td className="py-3 px-3 text-[#64748B]">{u.isDemo ? "RBAC Sandbox" : "Registered"}</td>
                    <td className="py-3 px-6 text-right">
                      <select
                        value={u.role}
                        disabled={u.id === user.id}
                        onChange={(e) => void handleUserRoleChange(u, e.target.value as UserRole)}
                        className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12.5px] capitalize disabled:opacity-60"
                      >
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                        <option value="employee">Employee</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg w-fit">
            {(["ALL", "ALLOWED", "DENIED", "FLAGGED"] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setLogFilter(status)}
                className={`px-3 py-1 text-[12px] font-medium rounded-md transition-colors cursor-pointer ${
                  logFilter === status
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                {status === "ALL" ? "All Events" : status.charAt(0) + status.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                    <th className="py-3 px-5">Timestamp</th>
                    <th className="py-3 px-3">User &amp; Role</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-5">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6] text-[12.5px]">
                  {logs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-5 font-mono text-[11.5px] text-[#64748B] whitespace-nowrap tabular-nums">
                        {new Date(entry.timestamp).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-medium text-[#0F172A]">{entry.userName}</div>
                        <div className="text-[11.5px] text-[#64748B] capitalize">{entry.userRole}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11.5px] text-[#334155] whitespace-nowrap">
                        {entry.action}
                      </td>
                      <td
                        className={`py-3 px-3 font-mono text-[11.5px] font-semibold whitespace-nowrap ${
                          entry.status === "DENIED"
                            ? "text-[#B91C1C]"
                            : entry.status === "FLAGGED"
                              ? "text-[#B45309]"
                              : "text-[#15803D]"
                        }`}
                      >
                        {entry.status}
                      </td>
                      <td className="py-3 px-5 text-[#334155] max-w-[380px]">{entry.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
