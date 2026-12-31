import type { ReactNode } from 'react';
import { extractYouTubeId } from '../utils/cpfAndSlug';

interface RichArticleContentProps {
  content: string;
  articleTitle: string;
}

const INLINE_TOKEN_REGEX =
  /<(strong|b)>([\s\S]*?)<\/\1>|<(em|i)>([\s\S]*?)<\/\3>|<link>([\s\S]*?)<\/link>|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|(https?:\/\/[^\s<]+)/i;

function sanitizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export function stripArticleLinkTags(text: string): string {
  return text
    .replace(/<\/?(?:link|strong|b|em|i|h2|h3|blockquote|p)>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderInlineNodes(
  text: string,
  youtubeIds: string[],
  keyPrefix: string
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let remaining = text;
  let idx = 0;

  while (remaining.length > 0) {
    const match = INLINE_TOKEN_REGEX.exec(remaining);
    if (!match) {
      nodes.push(remaining);
      break;
    }

    if (match.index > 0) {
      nodes.push(remaining.slice(0, match.index));
    }

    const strongInner = match[2] ?? match[6];
    const emInner = match[4] ?? match[7];
    const linkInner = match[5];
    const bareUrl = match[8];
    const key = `${keyPrefix}-${idx++}`;

    if (strongInner !== undefined) {
      nodes.push(
        <strong key={key} className="font-bold text-[#0f2342]">
          {renderInlineNodes(strongInner, youtubeIds, `${key}-s`)}
        </strong>
      );
    } else if (emInner !== undefined) {
      nodes.push(
        <em key={key} className="italic">
          {renderInlineNodes(emInner, youtubeIds, `${key}-e`)}
        </em>
      );
    } else if (linkInner !== undefined) {
      const [rawUrl, customLabel] = linkInner.split('|');
      const safeUrl = sanitizeHttpUrl(rawUrl || '');
      if (safeUrl) {
        const ytId = extractYouTubeId(safeUrl);
        if (ytId && !youtubeIds.includes(ytId)) {
          youtubeIds.push(ytId);
        }
        nodes.push(
          <a
            key={key}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-semibold text-amber-800 underline decoration-amber-700/60 underline-offset-2 hover:text-amber-900"
          >
            {(customLabel || safeUrl).trim()}
          </a>
        );
      } else {
        nodes.push(linkInner);
      }
    } else if (bareUrl !== undefined) {
      const trailingMatch = bareUrl.match(/[.,;:!?)]+$/);
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const cleanUrl = trailing ? bareUrl.slice(0, -trailing.length) : bareUrl;
      const safeUrl = sanitizeHttpUrl(cleanUrl);

      if (safeUrl) {
        const ytId = extractYouTubeId(safeUrl);
        if (ytId && !youtubeIds.includes(ytId)) {
          youtubeIds.push(ytId);
        }
        nodes.push(
          <a
            key={key}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-semibold text-amber-800 underline decoration-amber-700/60 underline-offset-2 hover:text-amber-900"
          >
            {cleanUrl}
          </a>
        );
        if (trailing) nodes.push(trailing);
      } else {
        nodes.push(bareUrl);
      }
    }

    remaining = remaining.slice(match.index + match[0].length);
  }

  return nodes;
}

export function RichArticleContent({
  content,
  articleTitle,
}: RichArticleContentProps) {
  const lines = content
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  // Agrupa itens consecutivos de lista em um único bloco <ul>
  type Block =
    | { type: 'list'; items: string[] }
    | { type: 'line'; text: string };

  const blocks: Block[] = [];
  for (const line of lines) {
    const listMatch = line.match(/^(?:[-*•]\s+|<li>([\s\S]*?)<\/li>)$/i);
    if (listMatch) {
      const itemText = (listMatch[1] ?? line.replace(/^[-*•]\s+/, '')).trim();
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'list') {
        last.items.push(itemText);
      } else {
        blocks.push({ type: 'list', items: [itemText] });
      }
    } else {
      blocks.push({ type: 'line', text: line });
    }
  }

  let firstParagraphRendered = false;

  return (
    <div className="font-newspaper-body mt-5 space-y-4 text-[16px] leading-[1.75] text-[#1e3a5f]">
      {blocks.map((block, idx) => {
        if (block.type === 'list') {
          const youtubeIds: string[] = [];
          return (
            <ul
              key={idx}
              className="my-2 space-y-2 border-l-2 border-amber-700/40 bg-amber-50/40 py-2.5 pr-3 pl-5"
            >
              {block.items.map((item, itemIdx) => (
                <li
                  key={itemIdx}
                  className="relative pl-2 before:absolute before:-left-3 before:font-bold before:text-amber-800 before:content-['•']"
                >
                  {renderInlineNodes(item, youtubeIds, `li-${idx}-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        const trimmed = block.text;
        const headingMatch =
          trimmed.match(/^<(h2|h3)>([\s\S]*?)<\/\1>$/i) ||
          trimmed.match(/^(#{2,3})\s+(.+)$/);
        const quoteMatch =
          trimmed.match(/^<blockquote>([\s\S]*?)<\/blockquote>$/i) ||
          trimmed.match(/^>\s+(.+)$/);

        const youtubeIds: string[] = [];

        if (headingMatch) {
          const headingText = (headingMatch[2] || '').trim();
          const innerNodes = renderInlineNodes(
            headingText,
            youtubeIds,
            `h-${idx}`
          );
          return (
            <h3
              key={idx}
              className="font-newspaper-title border-b border-[#0f2342]/15 pt-3 pb-1 text-lg font-bold leading-snug text-[#0f2342] sm:text-xl"
            >
              {innerNodes}
            </h3>
          );
        }

        if (quoteMatch) {
          const quoteText = (quoteMatch[1] || '').trim();
          const innerNodes = renderInlineNodes(
            quoteText,
            youtubeIds,
            `q-${idx}`
          );
          return (
            <blockquote
              key={idx}
              className="my-3 border-l-4 border-amber-700 bg-amber-50/70 py-2.5 pr-4 pl-4 text-[15px] italic leading-relaxed text-[#0f2342]"
            >
              {innerNodes}
            </blockquote>
          );
        }

        const nodes = renderInlineNodes(trimmed, youtubeIds, `p-${idx}`);
        const strippedOnly = trimmed
          .replace(/<link>[\s\S]*?<\/link>/gi, '')
          .replace(/https?:\/\/[^\s<]+/gi, '')
          .trim();
        const onlyYouTubeLink =
          youtubeIds.length === 1 && strippedOnly.length === 0;

        const isLeadParagraph = !onlyYouTubeLink && !firstParagraphRendered;
        if (isLeadParagraph) {
          firstParagraphRendered = true;
        }

        return (
          <div key={idx} className="space-y-3">
            {!onlyYouTubeLink && (
              <p
                className={
                  isLeadParagraph
                    ? 'first-letter:font-newspaper-title first-letter:float-left first-letter:mr-2 first-letter:text-4xl first-letter:font-bold first-letter:leading-[0.85] first-letter:text-[#0f2342]'
                    : undefined
                }
              >
                {nodes}
              </p>
            )}
            {youtubeIds.map((ytId) => (
              <div
                key={ytId}
                className="overflow-hidden border border-[#0f2342]/20 bg-black"
              >
                <div className="aspect-video w-full">
                  <iframe
                    src={`https://www.youtube.com/embed/${ytId}`}
                    title={`Vídeo: ${articleTitle}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full"
                  />
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
