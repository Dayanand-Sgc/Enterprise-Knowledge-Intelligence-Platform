import React, { useEffect, useState } from "react";
import {
  FileText,
  GitCompare,
  Layers,
  Lock,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api } from "../api";
import { SafeMarkdown } from "./SafeMarkdown";
import type {
  Department,
  DocumentChunkView,
  EnterpriseDocument,
  SafeUser,
  SensitivityLevel,
  UserRole,
} from "../types";

interface DocumentsViewProps {
  user: SafeUser;
}

const DEPARTMENTS: Department[] = [
  "All",
  "Engineering",
  "Human Resources",
  "Operations",
  "Finance",
  "Executive",
];

const SENSITIVITIES: SensitivityLevel[] = ["Public", "Internal", "Confidential", "Restricted"];
const ROLES: UserRole[] = ["admin", "manager", "employee"];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentsView({ user }: DocumentsViewProps) {
  const [documents, setDocuments] = useState<EnterpriseDocument[]>([]);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [query, setQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modals state
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadDept, setUploadDept] = useState<Department>(user.department === "All" ? "Engineering" : user.department);
  const [uploadSensitivity, setUploadSensitivity] = useState<SensitivityLevel>("Internal");
  const [uploadVersion, setUploadVersion] = useState("v1.0");
  const [uploadChunkSize, setUploadChunkSize] = useState(720);
  const [uploadChunkOverlap, setUploadChunkOverlap] = useState(140);
  const [uploadRoles, setUploadRoles] = useState<UserRole[]>(
    user.role === "employee" ? ["admin", "manager", "employee"] : ["admin", user.role]
  );
  const [uploadAllowedDepts, setUploadAllowedDepts] = useState<Department[]>([
    user.department === "All" ? "All" : user.department,
  ]);
  const [uploading, setUploading] = useState(false);

  const [permDoc, setPermDoc] = useState<EnterpriseDocument | null>(null);
  const [permRoles, setPermRoles] = useState<UserRole[]>(["admin"]);
  const [permDepts, setPermDepts] = useState<Department[]>(["All"]);
  const [permSensitivity, setPermSensitivity] = useState<SensitivityLevel>("Internal");

  const [chunkModalDoc, setChunkModalDoc] = useState<EnterpriseDocument | null>(null);
  const [chunks, setChunks] = useState<DocumentChunkView[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);

  const [summaryModal, setSummaryModal] = useState<{ title: string; text: string; loading: boolean } | null>(null);

  const [showCompare, setShowCompare] = useState(false);
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");
  const [compareResult, setCompareResult] = useState<{ titles: string; text: string } | null>(null);
  const [comparing, setComparing] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listDocuments(query, deptFilter);
      setDocuments(res.documents);
      setHiddenCount(res.hiddenCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load documents.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user.id, user.role, deptFilter]);

  const toggleItem = <T extends string>(arr: T[], item: T): T[] =>
    arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setError("Choose a PDF, DOCX, TXT, CSV, MD, or JSON file first.");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("title", uploadTitle);
      fd.append("department", uploadDept);
      fd.append("sensitivity", uploadSensitivity);
      fd.append("version", uploadVersion);
      fd.append("chunkSize", String(uploadChunkSize));
      fd.append("chunkOverlap", String(uploadChunkOverlap));
      fd.append("allowedRoles", JSON.stringify(uploadRoles.length ? uploadRoles : ["admin"]));
      fd.append("allowedDepartments", JSON.stringify(uploadAllowedDepts.length ? uploadAllowedDepts : [uploadDept]));

      const res = await api.uploadDocument(fd);
      setShowUpload(false);
      setUploadFile(null);
      setUploadTitle("");
      setNotice(
        `Uploaded "${res.document.title}" — extracted ${res.document.pageCount} page(s) into ${res.document.chunkCount} chunk(s).`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const openPermissions = (doc: EnterpriseDocument) => {
    setPermDoc(doc);
    setPermRoles(doc.permissions.allowedRoles);
    setPermDepts(doc.permissions.allowedDepartments);
    setPermSensitivity(doc.sensitivity);
  };

  const handleSavePermissions = async () => {
    if (!permDoc) return;
    setError(null);
    try {
      await api.updatePermissions(permDoc.id, {
        allowedRoles: permRoles.includes("admin") ? permRoles : ["admin", ...permRoles],
        allowedDepartments: permDepts.length ? permDepts : [permDoc.department],
        sensitivity: permSensitivity,
      });
      setNotice(`Updated access permissions for "${permDoc.title}".`);
      setPermDoc(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update permissions.");
    }
  };

  const handleDelete = async (doc: EnterpriseDocument) => {
    setError(null);
    try {
      const res = await api.deleteDocument(doc.id);
      setNotice(`Deleted "${doc.title}" and purged ${res.removedChunks} vector chunk(s).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document.");
    }
  };

  const openChunks = async (doc: EnterpriseDocument) => {
    setChunkModalDoc(doc);
    setLoadingChunks(true);
    try {
      const res = await api.getDocumentChunks(doc.id);
      setChunks(res.chunks);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chunks.");
      setChunkModalDoc(null);
    } finally {
      setLoadingChunks(false);
    }
  };

  const handleSummarize = async (doc: EnterpriseDocument) => {
    setSummaryModal({ title: doc.title, text: "", loading: true });
    try {
      const res = await api.summarizeDocument(doc.id);
      setSummaryModal({ title: res.title, text: res.summary, loading: false });
    } catch (err) {
      setSummaryModal(null);
      setError(err instanceof Error ? err.message : "Failed to summarize document.");
    }
  };

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compareA || !compareB || compareA === compareB) {
      setError("Select two different authorized documents to compare.");
      return;
    }
    setComparing(true);
    setError(null);
    setCompareResult(null);
    try {
      const res = await api.compareDocuments(compareA, compareB);
      setCompareResult({ titles: `${res.docATitle} vs ${res.docBTitle}`, text: res.comparison });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Comparison failed.");
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#0F172A]">
            Enterprise Document Repository
          </h2>
          <p className="text-[14px] text-[#475569] mt-1">
            {documents.length} authorized document(s) visible
            {hiddenCount > 0 ? ` · ${hiddenCount} restricted document(s) hidden by your role` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {documents.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setCompareA(documents[0]?.id ?? "");
                setCompareB(documents[1]?.id ?? "");
                setCompareResult(null);
                setShowCompare(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <GitCompare className="h-4 w-4" />
              Compare
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowUpload(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            Upload Document
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#166534] flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-[#166534] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B] flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-[#991B1B] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & filter bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void load();
            }}
            placeholder="Filter documents by title, filename, or department…"
            className="w-full rounded-lg border border-[#CBD5E1] bg-white pl-10 pr-4 py-2 text-[13.5px] text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13.5px] text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
        >
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {d === "All" ? "All departments" : d}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
        >
          Apply
        </button>
      </div>

      {/* Dense enterprise document table */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                <th className="py-3 px-5">Document</th>
                <th className="py-3 px-3">Scope &amp; Sensitivity</th>
                <th className="py-3 px-3">Index</th>
                <th className="py-3 px-3">Allowed Roles</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#64748B]">
                    Loading authorized documents…
                  </td>
                </tr>
              ) : documents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-[#64748B]">
                    No documents match your filter. Upload a document to begin indexing.
                  </td>
                </tr>
              ) : (
                documents.map((doc) => {
                  const canManage = user.role === "admin" || (user.role === "manager" && doc.ownerId === user.id);
                  const canDel = user.role === "admin" || doc.ownerId === user.id;
                  return (
                    <tr key={doc.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3.5 px-5 min-w-[260px]">
                        <div className="flex items-start gap-2.5">
                          <FileText className="h-4 w-4 text-[#64748B] mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-[#0F172A] truncate max-w-[320px]">
                              {doc.title}
                            </div>
                            <div className="text-[12px] text-[#64748B] mt-0.5">
                              {doc.fileName} · {doc.version} · {formatBytes(doc.fileSizeBytes)}
                              {doc.injectionFlags > 0 && (
                                <span className="text-[#B45309] font-medium">
                                  {" "}
                                  · {doc.injectionFlags} injection pattern flagged
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="text-[#0F172A]">{doc.department}</div>
                        <div
                          className={`text-[12px] ${
                            doc.sensitivity === "Restricted"
                              ? "text-[#B91C1C]"
                              : doc.sensitivity === "Confidential"
                                ? "text-[#B45309]"
                                : "text-[#64748B]"
                          }`}
                        >
                          {doc.sensitivity}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-[12px] text-[#475569] tabular-nums whitespace-nowrap">
                        <div>{doc.pageCount} pg · {doc.chunkCount} ch</div>
                        <div className="text-[11px] text-[#94A3B8]">{doc.wordCount} words</div>
                      </td>
                      <td className="py-3.5 px-3 text-[12.5px] text-[#475569] capitalize">
                        <div>{doc.permissions.allowedRoles.join(", ")}</div>
                        <div className="text-[11.5px] text-[#64748B]">
                          {doc.permissions.allowedDepartments.join(", ")}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleSummarize(doc)}
                            title="AI Summarize"
                            className="p-1.5 rounded-md text-[#475569] hover:text-[#1D4ED8] hover:bg-[#EFF6FF] cursor-pointer"
                          >
                            <Sparkles className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void openChunks(doc)}
                            title="Inspect indexed chunks"
                            className="p-1.5 rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                          >
                            <Layers className="h-4 w-4" />
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => openPermissions(doc)}
                              title="Manage permissions"
                              className="p-1.5 rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                            >
                              <Lock className="h-4 w-4" />
                            </button>
                          )}
                          {canDel && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(doc)}
                              title="Delete document & vector chunks"
                              className="p-1.5 rounded-md text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upload Modal */}
      {showUpload && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
              <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">
                Upload &amp; Index Enterprise Document
              </h3>
              <button type="button" onClick={() => setShowUpload(false)} className="text-[#64748B] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleUpload(e)} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-[13px] font-medium text-[#0F172A] mb-1.5">
                  File (PDF, DOCX, TXT, CSV, MD, JSON · max 10 MB)
                </label>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.csv,.md,.json"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13px] text-[#334155]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[13px] font-medium text-[#0F172A] mb-1">Title (optional)</label>
                  <input
                    type="text"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="Inferred from filename"
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-[#0F172A] mb-1">Version</label>
                  <input
                    type="text"
                    value={uploadVersion}
                    onChange={(e) => setUploadVersion(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13.5px] font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-[#0F172A] mb-1">Department</label>
                  <select
                    value={uploadDept}
                    onChange={(e) => setUploadDept(e.target.value as Department)}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13.5px]"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-[#0F172A] mb-1">Sensitivity</label>
                  <select
                    value={uploadSensitivity}
                    onChange={(e) => setUploadSensitivity(e.target.value as SensitivityLevel)}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13.5px]"
                  >
                    {SENSITIVITIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#475569] mb-1">Chunk Size (chars)</label>
                  <input
                    type="number"
                    min={250}
                    max={2000}
                    value={uploadChunkSize}
                    onChange={(e) => setUploadChunkSize(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13px] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#475569] mb-1">Overlap (chars)</label>
                  <input
                    type="number"
                    min={40}
                    max={500}
                    value={uploadChunkOverlap}
                    onChange={(e) => setUploadChunkOverlap(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13px] font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <div className="text-[13px] font-medium text-[#0F172A] mb-1.5">Allowed Roles</div>
                <div className="flex flex-wrap gap-4 text-[13px]">
                  {ROLES.map((r) => (
                    <label key={r} className="inline-flex items-center gap-2 capitalize cursor-pointer">
                      <input
                        type="checkbox"
                        checked={r === "admin" || uploadRoles.includes(r)}
                        disabled={r === "admin"}
                        onChange={() => setUploadRoles((prev) => toggleItem(prev, r))}
                        className="rounded border-[#CBD5E1]"
                      />
                      {r}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[13px] font-medium text-[#0F172A] mb-1.5">Allowed Departments</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[13px]">
                  {DEPARTMENTS.map((d) => (
                    <label key={d} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uploadAllowedDepts.includes(d)}
                        onChange={() => setUploadAllowedDepts((prev) => toggleItem(prev, d))}
                        className="rounded border-[#CBD5E1]"
                      />
                      {d}
                    </label>
                  ))}
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowUpload(false)}
                  className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-[13.5px] font-medium text-[#334155] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
                >
                  {uploading ? "Extracting & Indexing…" : "Upload & Index"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permissions Modal */}
      {permDoc && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">Manage Access Policy</h3>
                <p className="text-[12.5px] text-[#64748B] mt-0.5">{permDoc.title}</p>
              </div>
              <button type="button" onClick={() => setPermDoc(null)} className="text-[#64748B] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#0F172A] mb-1">Sensitivity Tier</label>
              <select
                value={permSensitivity}
                onChange={(e) => setPermSensitivity(e.target.value as SensitivityLevel)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13.5px]"
              >
                {SENSITIVITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="text-[13px] font-medium text-[#0F172A] mb-1.5">Allowed Roles</div>
              <div className="flex flex-wrap gap-4 text-[13px]">
                {ROLES.map((r) => (
                  <label key={r} className="inline-flex items-center gap-2 capitalize cursor-pointer">
                    <input
                      type="checkbox"
                      checked={r === "admin" || permRoles.includes(r)}
                      disabled={r === "admin"}
                      onChange={() => setPermRoles((prev) => toggleItem(prev, r))}
                    />
                    {r}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[13px] font-medium text-[#0F172A] mb-1.5">Allowed Departments</div>
              <div className="grid grid-cols-2 gap-2 text-[13px]">
                {DEPARTMENTS.map((d) => (
                  <label key={d} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permDepts.includes(d)}
                      onChange={() => setPermDepts((prev) => toggleItem(prev, d))}
                    />
                    {d}
                  </label>
                ))}
              </div>
            </div>
            <p className="text-[12px] text-[#64748B]">
              Permission changes take effect immediately across search, RAG retrieval, and historical chat citation redaction.
            </p>
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPermDoc(null)}
                className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-[13px] font-medium text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSavePermissions()}
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1E40AF] cursor-pointer"
              >
                Save Policy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chunk Inspector Modal */}
      {chunkModalDoc && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[#E2E8F0] bg-white shadow-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">Indexed Chunks</h3>
                <p className="text-[12px] text-[#64748B]">{chunkModalDoc.title} · {chunks.length} chunk(s)</p>
              </div>
              <button type="button" onClick={() => setChunkModalDoc(null)} className="text-[#64748B] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              {loadingChunks ? (
                <div className="text-[13.5px] text-[#64748B]">Loading vector chunks…</div>
              ) : (
                chunks.map((c) => (
                  <div key={c.id} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#64748B] font-mono">
                      <span>Chunk #{c.chunkIndex} · Page {c.pageNumber} · {c.sectionTitle}</span>
                      <span>
                        ~{c.tokenCount} tokens · {c.embeddingSource}
                        {c.hasInjectionPattern ? " · INJECTION FLAGGED" : ""}
                      </span>
                    </div>
                    <p className="text-[13.5px] leading-relaxed text-[#1E293B] whitespace-pre-wrap">{c.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI Summarize Modal */}
      {summaryModal && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-xl border border-[#E2E8F0] bg-white shadow-xl max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">Executive Summary</h3>
                <p className="text-[12px] text-[#64748B]">{summaryModal.title}</p>
              </div>
              <button type="button" onClick={() => setSummaryModal(null)} className="text-[#64748B] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              {summaryModal.loading ? (
                <div className="text-[13.5px] text-[#64748B]">Generating grounded summary with Gemini…</div>
              ) : (
                <SafeMarkdown text={summaryModal.text} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Document Compare Modal */}
      {showCompare && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-xl border border-[#E2E8F0] bg-white shadow-xl max-h-[86vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
              <h3 className="font-display text-[16px] font-semibold text-[#0F172A]">Compare Authorized Documents</h3>
              <button type="button" onClick={() => setShowCompare(false)} className="text-[#64748B] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5">
              <form onSubmit={(e) => void handleCompare(e)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12.5px] font-medium text-[#475569] mb-1">Document A</label>
                    <select
                      value={compareA}
                      onChange={(e) => setCompareA(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13px]"
                    >
                      {documents.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12.5px] font-medium text-[#475569] mb-1">Document B</label>
                    <select
                      value={compareB}
                      onChange={(e) => setCompareB(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-[13px]"
                    >
                      {documents.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={comparing}
                  className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
                >
                  {comparing ? "Analyzing both documents…" : "Run Comparison"}
                </button>
              </form>

              {compareResult && (
                <div className="pt-4 border-t border-[#EEF2F6] space-y-2">
                  <div className="font-display text-[14.5px] font-semibold text-[#0F172A]">
                    {compareResult.titles}
                  </div>
                  <SafeMarkdown text={compareResult.text} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
