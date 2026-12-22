import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0F172A]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono text-[12px] bg-[#EEF1F5] px-1 py-0.5 rounded text-[#0F172A]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownLite({ content, className = '' }: { content: string; className?: string }) {
  const blocks = content.split(/\n{2,}/);
  return (
    <div className={`space-y-2.5 leading-relaxed ${className}`}>
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').map((l) => l.trimEnd());
        const isBulletList = lines.every((l) => /^\s*[-*•]\s+/.test(l) || l.trim() === '');
        if (isBulletList && lines.some((l) => /^\s*[-*•]\s+/.test(l))) {
          return (
            <ul key={bIdx} className="space-y-1.5 pl-4 list-disc marker:text-[#6B7280]">
              {lines
                .filter((l) => l.trim().length > 0)
                .map((line, lIdx) => (
                  <li key={lIdx}>{renderInline(line.replace(/^\s*[-*•]\s+/, ''))}</li>
                ))}
            </ul>
          );
        }
        return (
          <p key={bIdx} className="whitespace-pre-wrap">
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInline(line)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
