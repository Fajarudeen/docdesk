import { Fragment, type ReactNode } from "react";
import type { Source } from "@/lib/api";

// The model cites sources by their search rank ([2], [5]...). Readers should see 1, 2, 3 in the
// order the citations first appear, so map each rank to a display number.
export function citationOrder(text: string, sources: Source[]): Map<number, number> {
  const order = new Map<number, number>();
  for (const m of text.matchAll(/\[(\d+)\]/g)) {
    const n = Number(m[1]);
    if (sources.some((s) => s.n === n) && !order.has(n)) order.set(n, order.size + 1);
  }
  return order;
}

type Props = {
  text: string;
  sources: Source[];
  order: Map<number, number>;
  onCite: (source: Source) => void;
};

// A small markdown subset (paragraphs, bullet and numbered lists, **bold**) rendered as real elements.
// Text goes through React, never innerHTML, so nothing in a model answer can inject markup.
export function Answer({ text, sources, order, onCite }: Props) {
  const inline = (line: string): ReactNode[] => {
    const out: ReactNode[] = [];
    let lastCite: number | null = null;
    line.split(/(\*\*[^*]+\*\*|\[\d+\])/g).forEach((part, i) => {
      if (!part) return;
      const cite = part.match(/^\[(\d+)\]$/);
      if (cite) {
        const n = Number(cite[1]);
        const source = sources.find((s) => s.n === n);
        if (!source) return void out.push(<Fragment key={i}>{part}</Fragment>);
        if (lastCite === n) return; // the same source twice in a row adds nothing
        lastCite = n;
        out.push(
          <button
            key={i}
            type="button"
            onClick={() => onCite(source)}
            title={`${source.title}`}
            className="mx-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-md bg-indigo-50 px-1 align-baseline text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            {order.get(n)}
          </button>,
        );
        return;
      }
      if (part.trim()) lastCite = null;
      const bold = part.match(/^\*\*([^*]+)\*\*$/);
      out.push(bold ? <strong key={i}>{bold[1]}</strong> : <Fragment key={i}>{part}</Fragment>);
    });
    return out;
  };

  // Group lines into blocks: a run of list lines is one list, other lines form paragraphs.
  const blocks: { kind: "p" | "ul" | "ol"; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const bullet = raw.match(/^\s*[*\-•]\s+(.*)$/);
    const number = raw.match(/^\s*\d+[.)]\s+(.*)$/);
    const kind = bullet ? "ul" : number ? "ol" : "p";
    const content = bullet ? bullet[1] : number ? number[1] : raw;
    if (kind === "p" && !content.trim()) {
      blocks.push({ kind: "p", lines: [] }); // blank line: paragraph break
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.kind === kind && (kind !== "p" || last.lines.length > 0)) last.lines.push(content);
    else blocks.push({ kind, lines: [content] });
  }

  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed text-stone-800">
      {blocks
        .filter((b) => b.lines.length > 0)
        .map((b, i) =>
          b.kind === "p" ? (
            <p key={i}>{b.lines.flatMap((l, j) => (j ? [<br key={`br${j}`} />, ...inline(l)] : inline(l)))}</p>
          ) : (
            (() => {
              const List = b.kind;
              return (
                <List key={i} className={`space-y-1 pl-5 ${b.kind === "ul" ? "list-disc" : "list-decimal"} marker:text-stone-400`}>
                  {b.lines.map((l, j) => (
                    <li key={j}>{inline(l)}</li>
                  ))}
                </List>
              );
            })()
          ),
        )}
    </div>
  );
}
