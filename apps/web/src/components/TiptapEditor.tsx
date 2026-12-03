"use client";

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { useEffect } from 'react';
import { Bold, Italic, Code, List, Heading2 } from 'lucide-react';

interface TiptapEditorProps {
  value: any;
  onChange: (value: any) => void;
  editable?: boolean;
}

export default function TiptapEditor({ value, onChange, editable = true }: TiptapEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Placeholder.configure({
        placeholder: 'Add details, context, or reproduction steps...',
      }),
    ],
    content: value,
    editable,
    onUpdate: ({ editor }) => {
      onChange(editor.getJSON());
    },
    editorProps: {
      attributes: {
        class: 'prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[120px] p-3 text-xs leading-relaxed text-foreground',
      },
    },
  });

  useEffect(() => {
    if (editor && value && !editor.isFocused) {
      const currentJson = editor.getJSON();
      if (JSON.stringify(currentJson) !== JSON.stringify(value)) {
        editor.commands.setContent(value);
      }
    }
  }, [value, editor]);

  if (!editor) {
    return null;
  }

  return (
    <div className={`rounded-xl border border-border overflow-hidden bg-card ${!editable ? 'opacity-90' : ''}`}>
      {editable && (
        <div className="flex items-center gap-1 p-1.5 border-b border-border bg-muted/30">
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={`p-1.5 rounded-md text-xs transition-colors cursor-pointer ${
              editor.isActive('bold') 
                ? 'bg-primary/15 text-primary' 
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
            }`}
            title="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`p-1.5 rounded-md text-xs transition-colors cursor-pointer ${
              editor.isActive('italic') 
                ? 'bg-primary/15 text-primary' 
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
            }`}
            title="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={`p-1.5 rounded-md text-xs transition-colors cursor-pointer ${
              editor.isActive('code') 
                ? 'bg-primary/15 text-primary' 
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
            }`}
            title="Code"
          >
            <Code className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={`p-1.5 rounded-md text-xs transition-colors cursor-pointer ${
              editor.isActive('bulletList') 
                ? 'bg-primary/15 text-primary' 
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
            }`}
            title="Bullet List"
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
