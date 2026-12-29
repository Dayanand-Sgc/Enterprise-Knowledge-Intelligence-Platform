import type { CitationRef, EnterpriseDocument, SafeUser } from "../types.ts";

/**
 * Centralized server-side authorization evaluator.
 * Every retrieval, search, summary, compare, and chat history read MUST pass through here.
 * Admin has full organizational visibility; Managers and Employees must match role, department,
 * explicit user grant, or document ownership.
 */
export function canViewDocument(user: Pick<SafeUser, "id" | "role" | "department">, doc: EnterpriseDocument): boolean {
  if (user.role === "admin") return true;
  if (doc.ownerId === user.id) return true;
  if (doc.permissions.allowedUserIds.includes(user.id)) return true;
  if (doc.permissions.allowedRoles.includes(user.role)) {
    // Public / All-department documents or matching department grants
    if (
      doc.permissions.allowedDepartments.includes("All") ||
      doc.permissions.allowedDepartments.includes(user.department) ||
      doc.department === "All" ||
      doc.department === user.department
    ) {
      return true;
    }
  }
  // Explicit department access for Managers when role is included or department matches
  if (
    user.role === "manager" &&
    doc.permissions.allowedRoles.includes("manager") &&
    doc.permissions.allowedDepartments.includes(user.department)
  ) {
    return true;
  }
  return false;
}

export function canManagePermissions(user: Pick<SafeUser, "id" | "role">, doc?: EnterpriseDocument): boolean {
  if (user.role === "admin") return true;
  if (doc && user.role === "manager" && doc.ownerId === user.id) return true;
  return false;
}

export function canDeleteDocument(user: Pick<SafeUser, "id" | "role">, doc: EnterpriseDocument): boolean {
  if (user.role === "admin") return true;
  if (doc.ownerId === user.id) return true;
  return false;
}

export function getAuthorizedDocumentIds(
  user: Pick<SafeUser, "id" | "role" | "department">,
  documents: EnterpriseDocument[]
): Set<string> {
  const authorized = new Set<string>();
  for (const doc of documents) {
    if (canViewDocument(user, doc)) {
      authorized.add(doc.id);
    }
  }
  return authorized;
}

/**
 * Live permission re-check applied whenever reading historical conversation citations.
 * Ensures revoking access immediately masks previously cited excerpts.
 */
export function redactCitationsForUser(
  user: Pick<SafeUser, "id" | "role" | "department">,
  citations: CitationRef[] | undefined,
  docsById: Map<string, EnterpriseDocument>
): CitationRef[] | undefined {
  if (!citations) return undefined;
  return citations.map((citation) => {
    const doc = docsById.get(citation.documentId);
    if (!doc || !canViewDocument(user, doc)) {
      return {
        ...citation,
        documentTitle: "Restricted Document",
        fileName: "access-revoked",
        excerpt: "Access to this source document has been revoked or removed.",
        sectionTitle: "Redacted",
        revoked: true,
      };
    }
    return { ...citation, revoked: false };
  });
}
