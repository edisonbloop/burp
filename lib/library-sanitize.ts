import sanitizeHtml from "sanitize-html";
import { isLibraryImage, isRichHtml } from "./library-format";

/**
 * Library pieces come from the public and are rendered as HTML, so only the
 * tags our editor produces get through, and images only from our own storage.
 */
export function sanitizeLibraryHtml(html: string) {
  return sanitizeHtml(html, {
    allowedTags: [
      "p", "br", "h1", "h2", "h3", "strong", "b", "em", "i", "u", "a",
      "blockquote", "ul", "ol", "li", "hr", "img",
    ],
    allowedAttributes: {
      a: ["href", "target", "rel"],
      img: ["src", "alt", "loading"],
      ol: ["start"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }),
      img: sanitizeHtml.simpleTransform("img", { loading: "lazy" }),
    },
    exclusiveFilter: (frame) => frame.tag === "img" && !isLibraryImage(frame.attribs.src ?? ""),
  });
}

export function sanitizeContent(content: string) {
  return isRichHtml(content) ? sanitizeLibraryHtml(content) : content;
}
