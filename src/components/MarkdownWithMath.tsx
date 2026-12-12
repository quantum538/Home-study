import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

interface MarkdownWithMathProps {
  content: string;
  className?: string;
}

export function MarkdownWithMath({ content, className = '' }: MarkdownWithMathProps) {
  return (
    <div className={`prose-study ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
