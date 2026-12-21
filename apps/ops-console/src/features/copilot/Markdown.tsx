import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styles from './Markdown.module.css';

// Defined once, outside the component, so React doesn't see new components on every render.
const components: Components = {
  // Links open in a new tab, so the chat isn't lost. noopener: the new page can't reach this
  // one through window.opener; noreferrer: it isn't told which page linked to it.
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  // No images: the model could write any URL, and the browser would fetch it as soon as it
  // renders (a request to a third party with the user's IP). The alt text is shown instead.
  img: ({ alt }) => <span>{alt}</span>,
};

/**
 * A Copilot answer, rendered from Markdown (plus GitHub's tables, strikethrough, task lists and
 * bare links). Safe for model output: raw HTML in the text is dropped, not rendered (no
 * rehype-raw), and react-markdown's default urlTransform removes javascript: and similar URLs.
 */
export function Markdown({ text }: { text: string }) {
  return (
    <div className={styles.markdown}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
