import React from 'react';

interface RubyTextProps {
  text: string;
  className?: string;
}

/**
 * Safely renders "漢字{ふりがな}" notation as accessible <ruby> elements without raw HTML injection.
 */
export const RubyText: React.FC<RubyTextProps> = ({ text, className }) => {
  const parts: React.ReactNode[] = [];
  const regex = /([\p{Script=Han}々ヶヵ]+|[A-Za-z0-9]+)\{([^}]+)\}/gu;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<React.Fragment key={`t-${keyIdx++}`}>{text.slice(lastIndex, match.index)}</React.Fragment>);
    }
    parts.push(
      <ruby key={`r-${keyIdx++}`}>
        {match[1]}
        <rt>{match[2]}</rt>
      </ruby>
    );
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(<React.Fragment key={`t-${keyIdx++}`}>{text.slice(lastIndex)}</React.Fragment>);
  }

  return <span className={className}>{parts}</span>;
};
