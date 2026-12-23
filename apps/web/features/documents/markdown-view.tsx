"use client";

import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders Markdown with GitHub-flavoured extensions (tables, task lists).
 * Raw HTML in the source is shown as text, never rendered, and links
 * keep react-markdown's safe-protocol filter (no javascript: URLs).
 */
export function MarkdownView({ source, className = "" }: { source: string; className?: string }) {
  return (
    <div
      className={`prose prose-sm max-w-none dark:prose-invert prose-headings:tracking-tight prose-h1:text-xl prose-h2:mt-6 prose-h2:border-b prose-h2:border-border prose-h2:pb-1 prose-h2:text-base prose-a:text-primary prose-code:before:content-none prose-code:after:content-none prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:font-normal prose-pre:bg-muted prose-pre:text-foreground prose-table:text-xs prose-blockquote:font-normal prose-blockquote:not-italic prose-blockquote:text-muted-foreground ${className}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        urlTransform={defaultUrlTransform}
        components={{
          a: ({ href, children }) => {
            const external = href ? /^https?:\/\//i.test(href) : false;
            return (
              <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                {children}
              </a>
            );
          },
          // Images could load from anywhere and track readers; show the alt text and link instead.
          img: ({ src, alt }) => (
            <a href={typeof src === "string" ? src : undefined} target="_blank" rel="noopener noreferrer" className="text-xs">
              [image: {alt || "untitled"}]
            </a>
          ),
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
