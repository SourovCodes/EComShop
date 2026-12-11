import { useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import type { Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Table,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

// Only the formatting the API keeps (DESCRIPTION_TAGS in shared):
// paragraphs, bold, italic, lists, two heading levels, links and tables.
const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    underline: false,
    link: {
      openOnClick: false,
      defaultProtocol: 'https',
      HTMLAttributes: { rel: 'noopener nofollow', target: null },
    },
  }),
  TableKit.configure({ table: { resizable: false } }),
];

/**
 * A rich text field. `value` and `onChange` are HTML; an empty editor is ''.
 * The API cleans the HTML again on save, so this is not the safety check.
 */
export function RichTextEditor({
  id,
  value,
  onChange,
  onBlur,
  invalid,
  labelId,
  size = 'large',
  readOnly = false,
}: {
  id: string;
  value: string;
  onChange: (html: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  /** The id of the visible label, for screen readers. */
  labelId: string;
  /** The editing area's starting height. */
  size?: 'small' | 'large';
  /** Shown, not edited (no toolbar). */
  readOnly?: boolean;
}) {
  const editor = useEditor({
    extensions,
    editable: !readOnly,
    // A single-page app: render the editor straight away (no server render).
    immediatelyRender: true,
    content: value,
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getHTML()),
    onBlur: () => onBlur?.(),
    editorProps: {
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-readonly': String(readOnly),
        'aria-labelledby': labelId,
        class: cn(
          'rich-text px-3 py-2 outline-none',
          size === 'small' ? 'min-h-20' : 'min-h-40',
        ),
      },
    },
  });

  return (
    <div
      aria-invalid={invalid}
      className={cn(
        'rounded-lg border border-input bg-transparent transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30',
        'aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20',
      )}
    >
      {!readOnly && <Toolbar editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      h2: editor.isActive('heading', { level: 2 }),
      h3: editor.isActive('heading', { level: 3 }),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      link: editor.isActive('link'),
      table: editor.isActive('table'),
    }),
  });
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const chain = () => editor.chain().focus();

  function applyLink() {
    const url = linkUrl?.trim();
    if (url)
      chain()
        .extendMarkRange('link')
        .setLink({ href: withScheme(url) })
        .run();
    else chain().extendMarkRange('link').unsetLink().run();
    setLinkUrl(null);
  }

  return (
    <div className="border-b">
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex flex-wrap items-center gap-0.5 p-1"
      >
        <ToolButton
          label="Bold"
          active={state.bold}
          onClick={() => chain().toggleBold().run()}
        >
          <Bold />
        </ToolButton>
        <ToolButton
          label="Italic"
          active={state.italic}
          onClick={() => chain().toggleItalic().run()}
        >
          <Italic />
        </ToolButton>
        <ToolButton
          label="Heading"
          active={state.h2}
          onClick={() => chain().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 />
        </ToolButton>
        <ToolButton
          label="Subheading"
          active={state.h3}
          onClick={() => chain().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 />
        </ToolButton>
        <ToolButton
          label="Bulleted list"
          active={state.bulletList}
          onClick={() => chain().toggleBulletList().run()}
        >
          <List />
        </ToolButton>
        <ToolButton
          label="Numbered list"
          active={state.orderedList}
          onClick={() => chain().toggleOrderedList().run()}
        >
          <ListOrdered />
        </ToolButton>
        <ToolButton
          label={state.link ? 'Edit link' : 'Add link'}
          active={state.link}
          onClick={() =>
            setLinkUrl(
              (editor.getAttributes('link').href as string | undefined) ?? '',
            )
          }
        >
          <Link2 />
        </ToolButton>
        {state.link && (
          <ToolButton
            label="Remove link"
            onClick={() => chain().extendMarkRange('link').unsetLink().run()}
          >
            <Link2Off />
          </ToolButton>
        )}
        <ToolButton
          label="Insert table"
          active={state.table}
          disabled={state.table}
          onClick={() =>
            chain().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()
          }
        >
          <Table />
        </ToolButton>
        {state.table && (
          <>
            <TextButton onClick={() => chain().addRowAfter().run()}>
              Add row
            </TextButton>
            <TextButton onClick={() => chain().addColumnAfter().run()}>
              Add column
            </TextButton>
            <TextButton onClick={() => chain().deleteRow().run()}>
              Delete row
            </TextButton>
            <TextButton onClick={() => chain().deleteColumn().run()}>
              Delete column
            </TextButton>
            <TextButton onClick={() => chain().deleteTable().run()}>
              Delete table
            </TextButton>
          </>
        )}
      </div>
      {linkUrl !== null && (
        <div className="flex gap-2 border-t p-1">
          <Input
            // Focus the address as soon as the row opens.
            ref={(input) => input?.focus()}
            type="url"
            aria-label="Link address"
            placeholder="https://example.ch"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            onKeyDown={(event) => {
              // Enter would submit the whole product form.
              if (event.key === 'Enter') {
                event.preventDefault();
                applyLink();
              }
              if (event.key === 'Escape') setLinkUrl(null);
            }}
            className="h-7"
          />
          <Button type="button" size="sm" onClick={applyLink}>
            Apply
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setLinkUrl(null)}
          >
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * "zurich.ch" means https://zurich.ch, not a page called zurich.ch on the
 * shop's own site. Addresses with a scheme (https:, mailto:) and paths on
 * the shop (/, #) stay as typed.
 */
function withScheme(url: string): string {
  return /^[a-z][a-z\d+.-]*:/i.test(url) || /^[/#?]/.test(url)
    ? url
    : `https://${url}`;
}

function ToolButton({
  label,
  active = false,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon-sm"
      variant={active ? 'secondary' : 'ghost'}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function TextButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button type="button" size="xs" variant="ghost" onClick={onClick}>
      {children}
    </Button>
  );
}
