import type { ReactNode } from "react";

/** 行内の **太字** を要素に変換（HTMLはエスケープ相当でテキスト扱い） */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    parts.push(
      <strong key={`${keyPrefix}-b-${index}`} className="font-semibold">
        {match[1]}
      </strong>,
    );
    lastIndex = match.index + match[0].length;
    index += 1;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [text];
}

function isBulletLine(line: string): boolean {
  return /^(\s*[-*・•]\s+|\s*\d+[.)]\s+)/.test(line);
}

function stripBulletPrefix(line: string): string {
  return line.replace(/^(\s*[-*・•]\s+|\s*\d+[.)]\s+)/, "");
}

/**
 * チャット用の軽い Markdown 表示。
 * 見出し記号や生の ** / - がそのまま見えないようにする。
 */
export function ChatMessageContent({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const nodes: ReactNode[] = [];
  let i = 0;
  let block = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";

    if (line.trim() === "") {
      nodes.push(<div key={`sp-${block}`} className="h-2" aria-hidden />);
      i += 1;
      block += 1;
      continue;
    }

    if (isBulletLine(line)) {
      const items: string[] = [];
      while (i < lines.length && isBulletLine(lines[i] ?? "")) {
        items.push(stripBulletPrefix(lines[i] ?? ""));
        i += 1;
      }
      nodes.push(
        <ul key={`ul-${block}`} className="my-1 list-disc space-y-1 pl-4">
          {items.map((item, itemIndex) => (
            <li key={`li-${block}-${itemIndex}`} className="break-words">
              {renderInline(item, `li-${block}-${itemIndex}`)}
            </li>
          ))}
        </ul>,
      );
      block += 1;
      continue;
    }

    // 見出し風の # は記号を外して太字行にする
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) {
      nodes.push(
        <p key={`h-${block}`} className="break-words font-semibold">
          {renderInline(heading[1] ?? "", `h-${block}`)}
        </p>,
      );
      i += 1;
      block += 1;
      continue;
    }

    nodes.push(
      <p key={`p-${block}`} className="break-words">
        {renderInline(line, `p-${block}`)}
      </p>,
    );
    i += 1;
    block += 1;
  }

  return (
    <div className="max-w-full space-y-0.5 break-words [overflow-wrap:anywhere]">
      {nodes}
    </div>
  );
}
