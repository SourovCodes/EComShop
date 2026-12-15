/**
 * A product description: HTML the API already cleaned (DESCRIPTION_TAGS),
 * so it is shown as stored. The app's CSS styles `.rich-text`.
 */
export function RichText({ html }: { html: string }) {
  if (!html) return null;
  return (
    <div
      className="rich-text"
      // The API keeps only the editor's tags, with safe links.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
