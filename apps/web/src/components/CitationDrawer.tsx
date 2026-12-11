'use client';

import { Citation } from '@/lib/api';

interface CitationDrawerProps {
  citation: Citation | null;
  onClose: () => void;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

const SEPARATOR_REGEX =
  /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?\s*$/;

function ExcerptRenderer({ excerpt }: { excerpt: string }) {
  const lines = excerpt.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const current = lines[i];
    const next = i + 1 < lines.length ? lines[i + 1] : '';

    if (current.includes('|') && SEPARATOR_REGEX.test(next)) {
      const headers = parseTableRow(current);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }

      elements.push(
        <div
          key={`table-${i}`}
          className="my-2 overflow-x-auto rounded-lg border border-zinc-800"
        >
          <table className="min-w-full border-collapse text-left text-xs">
            <thead className="bg-zinc-900 text-zinc-200">
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="border-b border-zinc-800 px-2.5 py-1.5 font-semibold"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 bg-zinc-950/60 text-zinc-300">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1.5 align-top">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    const proseLines: string[] = [];
    while (
      i < lines.length &&
      !(
        lines[i].includes('|') &&
        i + 1 < lines.length &&
        SEPARATOR_REGEX.test(lines[i + 1])
      )
    ) {
      proseLines.push(lines[i]);
      i += 1;
    }

    const prose = proseLines.join('\n').trim();
    if (prose) {
      elements.push(
        <p
          key={`prose-${i}`}
          className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-300"
        >
          {prose}
        </p>
      );
    }
  }

  return <div className="space-y-2">{elements}</div>;
}

export function CitationDrawer({ citation, onClose }: CitationDrawerProps) {
  if (!citation) return null;

  return (
    <aside className="flex h-full w-full flex-col border-t border-zinc-800 bg-zinc-950 lg:w-96 lg:shrink-0 lg:border-l lg:border-t-0">
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Citation [{citation.index}]
          </p>
          <h2 className="mt-0.5 text-sm font-semibold text-zinc-100">
            Source Inspector
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close source inspector"
          className="rounded-lg border border-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:border-zinc-700 hover:text-zinc-100"
        >
          Close
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
          <p className="text-xs font-semibold text-zinc-100">
            {citation.documentTitle}
          </p>
          <div className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
              v{citation.versionNumber}
            </span>
            <span>·</span>
            <span className="font-medium text-emerald-300">
              Page {citation.pageNumber}
            </span>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Retrieved Excerpt
          </p>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5">
            <ExcerptRenderer excerpt={citation.excerpt} />
          </div>
        </div>
      </div>
    </aside>
  );
}
