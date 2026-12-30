'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  parseInlineMarkdownTokens,
  parseMarkdownBlocks,
} from '@/components/assistant/assistantChatUtils';

export function ChatLogoIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 3.5C6.753 3.5 2.5 7.212 2.5 11.79c0 2.025.833 3.88 2.216 5.318-.195 1.195-.672 2.306-1.404 3.243a.45.45 0 0 0 .383.724c1.694-.094 3.31-.54 4.716-1.304A10.7 10.7 0 0 0 12 20.08c5.247 0 9.5-3.712 9.5-8.29S17.247 3.5 12 3.5Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="8.75" cy="11.8" r="1.15" fill="currentColor" />
      <circle cx="12" cy="11.8" r="1.15" fill="currentColor" />
      <circle cx="15.25" cy="11.8" r="1.15" fill="currentColor" />
    </svg>
  );
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  return parseInlineMarkdownTokens(text).map((token, idx) => {
    if (token.type === 'bold') {
      return (
        <strong key={`b_${idx}`} className="font-semibold">
          {token.value}
        </strong>
      );
    }
    if (token.type === 'code') {
      return (
        <code
          key={`c_${idx}`}
          className="font-mono text-[0.9em] px-1 py-0.5 rounded bg-black/10 dark:bg-white/10"
        >
          {token.value}
        </code>
      );
    }
    return <React.Fragment key={`t_${idx}`}>{token.value}</React.Fragment>;
  });
}

export const FormattedMessageText: React.FC<{ text: string }> = ({ text }) => {
  const blocks = parseMarkdownBlocks(text);

  return (
    <div className="space-y-1.5 text-xs sm:text-[13px]">
      {blocks.map((block, idx) => {
        if (block.type === 'ul') {
          return (
            <ul key={`ul_${idx}`} className="list-disc pl-4 space-y-1 my-1">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineMarkdown(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={`ol_${idx}`} className="list-decimal pl-4 space-y-1 my-1">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineMarkdown(item)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={`p_${idx}`} className="leading-relaxed">
            {renderInlineMarkdown(block.text)}
          </p>
        );
      })}
    </div>
  );
};
