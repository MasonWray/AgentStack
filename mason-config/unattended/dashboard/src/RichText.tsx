import type { ReactNode } from "react";

// Shows the agents' Markdown a little nicer than raw. It only ever makes text inside
// plain elements, so nothing written in a log can become a link, an image or a script.

function inline(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map((part, i) => {
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let verbatim: string[] | null = null;
  const add = (node: (key: number) => ReactNode) => blocks.push(node(blocks.length));
  const endParagraph = () => {
    const lines = paragraph;
    paragraph = [];
    if (lines.length) add((key) => <p key={key}>{inline(lines.join("\n"))}</p>);
  };
  const endVerbatim = () => {
    const lines = verbatim;
    verbatim = null;
    if (lines) add((key) => <pre key={key}>{lines.join("\n")}</pre>);
  };

  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith("```")) {
      if (verbatim) endVerbatim();
      else {
        endParagraph();
        verbatim = [];
      }
      continue;
    }
    if (verbatim) {
      verbatim.push(line);
      continue;
    }
    const heading = /^#{1,6}\s+(.+)$/.exec(line)?.[1];
    const [, indent = "", marker, item] = /^(\s*)([-*]|\d+[.)])\s+(.+)$/.exec(line) ?? [];
    if (heading) {
      endParagraph();
      add((key) => <p key={key} className="heading">{inline(heading)}</p>);
    } else if (marker && item) {
      endParagraph();
      add((key) => (
        <p key={key} className="item" style={{ marginInlineStart: `${Math.min(indent.length, 8) / 2}em` }}>
          <span className="marker">{/\d/.test(marker) ? marker : "•"}</span>
          <span>{inline(item)}</span>
        </p>
      ));
    } else if (line.trim()) paragraph.push(line);
    else endParagraph();
  }
  endParagraph();
  endVerbatim();
  return <div className="rich">{blocks}</div>;
}
