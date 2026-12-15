import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, ChevronDown, ChevronRight } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  thinking?: string;
  isStreaming?: boolean;
}

function splitInlineThinking(raw: string): { inlineThinking: string; visibleText: string } {
  const openIdx = raw.indexOf('<think>');
  if (openIdx === -1) {
    return { inlineThinking: '', visibleText: raw };
  }
  const closeIdx = raw.indexOf('</think>', openIdx + 7);
  if (closeIdx === -1) {
    // Still streaming inside <think>
    return {
      inlineThinking: raw.slice(openIdx + 7).trim(),
      visibleText: raw.slice(0, openIdx).trim(),
    };
  }
  const thinkPart = raw.slice(openIdx + 7, closeIdx).trim();
  const rest = (raw.slice(0, openIdx) + raw.slice(closeIdx + 8)).trim();
  return {
    inlineThinking: thinkPart,
    visibleText: rest,
  };
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || '');
  const language = match ? match[1] : '';
  const codeString = String(children ?? '').replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeString);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-950 text-zinc-100">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-900/70 text-xs text-zinc-400">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] leading-relaxed font-mono">
        <code className={className}>{codeString}</code>
      </pre>
    </div>
  );
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  thinking,
  isStreaming,
}) => {
  const [showThinking, setShowThinking] = useState(false);
  const { inlineThinking, visibleText } = splitInlineThinking(content);
  const combinedThinking = [thinking, inlineThinking].filter(Boolean).join('\n\n').trim();

  return (
    <div className="space-y-3">
      {combinedThinking && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800/90 bg-zinc-100/70 dark:bg-zinc-900/50">
          <button
            type="button"
            onClick={() => setShowThinking((prev) => !prev)}
            className="w-full flex items-center justify-between px-3.5 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              {showThinking ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              <span>Reasoning trace</span>
            </span>
            <span className="font-mono tabular-nums text-zinc-500">
              {combinedThinking.length.toLocaleString()} chars
            </span>
          </button>
          {showThinking && (
            <div className="px-3.5 pb-3 pt-1 border-t border-zinc-200/80 dark:border-zinc-800/80 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap font-mono">
              {combinedThinking}
            </div>
          )}
        </div>
      )}

      {visibleText ? (
        <div className="prose-content text-[15px] leading-[1.7] text-zinc-800 dark:text-zinc-200 break-words">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              h1: ({ children }) => (
                <h1 className="font-display text-xl font-semibold text-zinc-900 dark:text-zinc-50 mt-5 mb-2.5 first:mt-0">
                  {children}
                </h1>
              ),
              h2: ({ children }) => (
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-50 mt-5 mb-2 first:mt-0">
                  {children}
                </h2>
              ),
              h3: ({ children }) => (
                <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 mt-4 mb-1.5 first:mt-0">
                  {children}
                </h3>
              ),
              p: ({ children }) => <p className="mb-3.5 last:mb-0">{children}</p>,
              ul: ({ children }) => (
                <ul className="list-disc pl-5 mb-3.5 space-y-1.5 last:mb-0">{children}</ul>
              ),
              ol: ({ children }) => (
                <ol className="list-decimal pl-5 mb-3.5 space-y-1.5 last:mb-0">{children}</ol>
              ),
              li: ({ children }) => <li className="leading-[1.65]">{children}</li>,
              blockquote: ({ children }) => (
                <blockquote className="my-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-4 py-2.5 text-zinc-700 dark:text-zinc-300">
                  {children}
                </blockquote>
              ),
              a: ({ href, children }) => (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-orange-600 dark:text-orange-400 underline underline-offset-2 hover:text-orange-500"
                >
                  {children}
                </a>
              ),
              hr: () => <hr className="my-5 border-zinc-200 dark:border-zinc-800" />,
              table: ({ children }) => (
                <div className="my-4 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                  <table className="w-full text-left text-sm border-collapse">{children}</table>
                </div>
              ),
              thead: ({ children }) => (
                <thead className="bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-medium">
                  {children}
                </thead>
              ),
              th: ({ children }) => (
                <th className="px-3.5 py-2 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold">
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td className="px-3.5 py-2 border-b border-zinc-200/70 dark:border-zinc-800/70 tabular-nums">
                  {children}
                </td>
              ),
              code: ({ className, children, ...props }) => {
                const isInline = !className && !String(children).includes('\n');
                if (isInline) {
                  return (
                    <code
                      className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800/90 text-zinc-900 dark:text-zinc-100 font-mono text-[13px]"
                      {...props}
                    >
                      {children}
                    </code>
                  );
                }
                return <CodeBlock className={className}>{children}</CodeBlock>;
              },
            }}
          >
            {visibleText}
          </ReactMarkdown>
        </div>
      ) : isStreaming ? (
        <span className="inline-block text-sm text-zinc-500 dark:text-zinc-400">
          {combinedThinking ? 'Thinking...' : 'Generating response...'}
        </span>
      ) : null}
    </div>
  );
};
