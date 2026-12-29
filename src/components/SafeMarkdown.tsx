import React from "react";
import type { CitationRef } from "../types";

interface SafeMarkdownProps {
  text: string;
  citations?: CitationRef[];
  onCitationClick?: (citation: CitationRef) => void;
}

/**
 * Renders limited Markdown (headings, bold, inline code, bullet/ordered lists)
 * and interactive citation buttons [1], [2] using pure React elements.
 * Zero dangerouslySetInnerHTML usage.
 */
export function SafeMarkdown({ text, citations = [], onCitationClick }: SafeMarkdownProps) {
  const citationMap = new Map<number, CitationRef>();
  for (const c of citations) {
    citationMap.set(c.index, c);
  }

  const renderInline = (line: string, keyPrefix: string): React.ReactNode[] => {
    // Tokenize **bold**, `code`, and [N] citation references
    const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[\d+\])/g;
    const parts = line.split(pattern);
    return parts.map((part, idx) => {
      const key = `${keyPrefix}-${idx}`;
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return (
          <strong key={key} className="font-semibold text-[#0F172A]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
        return (
          <code
            key={key}
            className="font-mono text-[12.5px] bg-[#F1F5F9] text-[#0F172A] px-1.5 py-0.5 rounded"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (/^\[\d+\]$/.test(part)) {
        const num = Number(part.slice(1, -1));
        const ref = citationMap.get(num);
        if (ref && onCitationClick) {
          return (
            <button
              key={key}
              type="button"
              onClick={() => onCitationClick(ref)}
              title={ref.revoked ? "Source access revoked" : `${ref.documentTitle} · Page ${ref.pageNumber}`}
              className={`inline-flex items-center justify-center font-mono text-[11px] font-medium px-1.5 py-0 mx-0.5 rounded transition-colors align-baseline cursor-pointer ${
                ref.revoked
                  ? "bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2]"
                  : "bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]"
              }`}
            >
              {num}
            </button>
          );
        }
        return (
          <span key={key} className="font-mono text-[11px] text-[#64748B] mx-0.5">
            [{num}]
          </span>
        );
      }
      return <React.Fragment key={key}>{part}</React.Fragment>;
    });
  };

  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;

  const flushList = (keyIdx: number) => {
    if (!listItems) return;
    if (listItems.ordered) {
      blocks.push(
        <ol key={`ol-${keyIdx}`} className="list-decimal pl-5 space-y-1.5 my-2 text-[14.5px] leading-relaxed text-[#1E293B]">
          {listItems.items.map((item, i) => (
            <li key={i}>{renderInline(item, `ol-${keyIdx}-${i}`)}</li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`ul-${keyIdx}`} className="list-disc pl-5 space-y-1.5 my-2 text-[14.5px] leading-relaxed text-[#1E293B]">
          {listItems.items.map((item, i) => (
            <li key={i}>{renderInline(item, `ul-${keyIdx}-${i}`)}</li>
          ))}
        </ul>
      );
    }
    listItems = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)/);
    const orderedMatch = line.match(/^\d+\.\s+(.+)/);
    const headingMatch = line.match(/^(#{1,3})\s+(.+)/);

    if (headingMatch) {
      flushList(idx);
      blocks.push(
        <h4 key={`h-${idx}`} className="font-display font-semibold text-[#0F172A] text-[15px] mt-3 mb-1">
          {renderInline(headingMatch[2], `h-${idx}`)}
        </h4>
      );
      return;
    }

    if (bulletMatch) {
      if (!listItems || listItems.ordered) {
        flushList(idx);
        listItems = { ordered: false, items: [] };
      }
      listItems.items.push(bulletMatch[1]);
      return;
    }

    if (orderedMatch) {
      if (!listItems || !listItems.ordered) {
        flushList(idx);
        listItems = { ordered: true, items: [] };
      }
      listItems.items.push(orderedMatch[1]);
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="text-[14.5px] leading-relaxed text-[#1E293B] my-2 first:mt-0 last:mb-0">
        {renderInline(line, `p-${idx}`)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="space-y-0.5">{blocks}</div>;
}
