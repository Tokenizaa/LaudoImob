import type { ReactNode } from 'react';

function isSafeUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw, 'https://basetecnica.local');
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Renders inline Markdown safely as React nodes (never uses dangerouslySetInnerHTML).
 * Supports **bold**, *italic*, `code`, [links](https://...), and @menções.
 */
function renderInline(text: string, keyPrefix: string, isOnBrand = false): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className={`font-mono text-[0.875em] px-1.5 py-0.5 rounded ${
            isOnBrand ? 'bg-white/20 text-white' : 'bg-surface-subtle text-ink border border-line'
          }`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch && isSafeUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 ${
              isOnBrand ? 'text-white hover:opacity-85' : 'text-brand-ink hover:opacity-80'
            }`}
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

interface MarkdownRendererProps {
  content: string;
  isOnBrand?: boolean;
}

export function MarkdownRenderer({ content, isOnBrand = false }: MarkdownRendererProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // consume closing fence
      blocks.push(
        <pre
          key={`code-${i}`}
          className={`my-2 overflow-x-auto rounded-lg p-3 font-mono text-[13px] leading-relaxed ${
            isOnBrand
              ? 'bg-black/25 text-white'
              : 'bg-surface-subtle text-ink border border-line'
          }`}
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // Markdown table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (raw: string) =>
        raw
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(parseRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-[13px] border-collapse">
            <thead className={isOnBrand ? 'bg-white/15' : 'bg-surface-subtle'}>
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className={`px-3 py-2 text-left font-semibold border-b border-line ${
                      isOnBrand ? 'text-white' : 'text-ink-secondary'
                    }`}
                  >
                    {renderInline(h, `th-${i}-${hIdx}`, isOnBrand)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-line last:border-b-0">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-3 py-2 ${isOnBrand ? 'text-white' : 'text-ink'}`}
                    >
                      {renderInline(cell, `td-${i}-${rIdx}-${cIdx}`, isOnBrand)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'text-base font-semibold mt-2 mb-1'
          : level === 2
            ? 'text-[15px] font-semibold mt-2 mb-1'
            : 'text-[14px] font-semibold mt-1.5 mb-0.5';
      blocks.push(
        <p key={`h-${i}`} className={cls}>
          {renderInline(text, `h-${i}`, isOnBrand)}
        </p>,
      );
      i++;
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 space-y-1 list-disc pl-5">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${i}-${idx}`, isOnBrand)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-1.5 space-y-1 list-decimal pl-5">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${i}-${idx}`, isOnBrand)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Blank line spacer
    if (line.trim() === '') {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      i++;
      continue;
    }

    // Regular paragraph
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed break-words">
        {renderInline(line, `p-${i}`, isOnBrand)}
      </p>,
    );
    i++;
  }

  return <div className="space-y-0.5 text-[15px]">{blocks}</div>;
}
