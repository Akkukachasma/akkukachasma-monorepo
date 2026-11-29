"use client";
import React, { FC, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import "react-quill-new/dist/quill.snow.css";
import "react-quill-new/dist/quill.bubble.css";
import { cn } from "@/lib/utils";
import {
  compressionLabel,
  uploadCompressedImage,
} from "@/lib/images/compress-image";
import { toast } from "@/lib/hooks/use-toast";

type QuillEditor = {
  getSelection: (focus?: boolean) => { index: number } | null;
  getLength: () => number;
  getBounds: (
    index: number,
    length?: number,
  ) => { top: number; bottom: number; height: number } | null;
  setSelection: (index: number, length?: number, source?: string) => void;
  focus: () => void;
  root: ParentNode;
  insertEmbed: (
    index: number,
    type: string,
    value: string,
    source?: string,
  ) => void;
};
const ReactQuill = dynamic(
  async () => {
    const { default: RQ } = await import("react-quill-new");
    if (typeof window !== "undefined") {
      const { default: ImageResize } = await import(
        // @ts-ignore
        "quill-image-resize-module-react"
      );
      RQ.Quill.register("modules/imageResize", ImageResize);
      const BlockEmbed = RQ.Quill.import("blots/block/embed") as {
        new (): { domNode: HTMLElement };
        create(value?: unknown): HTMLElement;
      };
      class CompressNoteBlot extends BlockEmbed {
        static blotName = "compressNote";
        static tagName = "P";
        static className = "compress-note";

        static create(value: string) {
          const node = super.create(value);
          node.setAttribute("contenteditable", "false");
          node.textContent = value;
          return node;
        }

        static value(node: HTMLElement) {
          return node.textContent ?? "";
        }
      }
      RQ.Quill.register("formats/compressNote", CompressNoteBlot, true);
    }
    return RQ;
  },
  { ssr: false },
);

interface TextEditorProps {
  value: string | undefined;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  id?: string;
}

const TextEditor: FC<TextEditorProps> = ({
  value,
  onChange,
  error = "",
  id = "custom-quill-editor",
  placeholder = "Write here...",
}) => {
  const quillRef = useRef<{ getEditor: () => QuillEditor } | null>(null);

  const modules = useMemo(
    () => ({
    keyboard: { bindings: { tab: false } },
    toolbar: {
      container: [
        [{ size: ["small", false, "large", "huge"] }],
        [
          {
            color: [
              "#000000",
              "#e60000",
              "#ff9900",
              "#ffff00",
              "#008a00",
              "#0066cc",
              "#9933ff",
              "#ffffff",
              "#facccc",
              "#ffebcc",
              "#ffffcc",
              "#cce8cc",
              "#cce0f5",
              "#ebd6ff",
              "#bbbbbb",
              "#f06666",
              "#ffc266",
              "#ffff66",
              "#66b966",
              "#66a3e0",
              "#c285ff",
              "#888888",
              "#a10000",
              "#b26b00",
              "#b2b200",
              "#006100",
              "#0047b2",
              "#6b24b2",
              "#444444",
              "#5c0000",
              "#663d00",
              "#666600",
              "#003700",
              "#002966",
              "#3d1466",
            ],
          },
        ],
        [{ align: "" }, { align: "center" }, { align: "right" }],
        ["bold", "italic", "underline"],
        ["link", "image"],
      ],
      handlers: {
        image: () => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = "image/*";
          input.click();
          input.onchange = () => {
            const file = input.files?.[0];
            if (!file) return;
            void insertUploadedImage(quillRef.current?.getEditor(), file);
          };
        },
      },
    },
    imageResize: {
      parchment: null,
      modules: ["Resize", "DisplaySize"],
      displaySize: true,
      handleStyles: {
        backgroundColor: "black",
        border: "none",
        color: "white",
      },
      toolbarStyles: {
        backgroundColor: "black",
        border: "none",
        color: "white",
      },
    },
  }),
    [],
  );

  return (
    <div className="w-full h-fit">
      <ReactQuill
        // @ts-expect-error react-quill-new forwards the editor ref
        ref={quillRef}
        modules={modules}
        formats={formats}
        theme="snow"
        className={cn(`custom-text-editor`, error && "editor-error")}
        placeholder={placeholder}
        style={{
          boxSizing: "border-box",
          padding: 0,
        }}
        value={value}
        onChange={onChange}
        id="custom-quill-editor"
      />
      {error && <small className="text-destructive">{error}</small>}
    </div>
  );
};

function scrollParent(node: Node): HTMLElement {
  let current = node instanceof Element ? node.parentElement : null;
  while (current && current !== document.body) {
    const style = window.getComputedStyle(current);
    const canScroll = /(auto|scroll)/.test(style.overflowY);
    if (canScroll && current.scrollHeight > current.clientHeight + 8) {
      return current;
    }
    current = current.parentElement;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

async function insertUploadedImage(
  editor: QuillEditor | undefined,
  file: File,
) {
  if (!editor) return;
  try {
    const uploaded = await uploadCompressedImage(file);
    const range = editor.getSelection(true);
    const index = range?.index ?? Math.max(editor.getLength() - 1, 0);
    // The upload URL lets the editor show the picture. Saving the article
    // stores only the S3 key; reading the article builds the URL again.
    editor.insertEmbed(index, "image", uploaded.url, "user");
    editor.insertEmbed(
      index + 1,
      "compressNote",
      compressionLabel(uploaded.compression),
      "user",
    );
    const belowImage = Math.min(index + 2, Math.max(editor.getLength() - 1, 0));
    const image = Array.from(editor.root.querySelectorAll("img")).find(
      (img) => img.getAttribute("src") === uploaded.url,
    );
    const scrollToWritingLine = () => {
      editor.setSelection(belowImage, 0, "user");
      editor.focus();
      const bounds = editor.getBounds(belowImage);
      const imageRect = image?.getBoundingClientRect();
      const caretTop =
        bounds && bounds.height > 0 && bounds.height < 120
          ? bounds.top
          : (imageRect?.bottom ?? bounds?.bottom);
      if (caretTop == null) return;
      const scroller = scrollParent(editor.root);
      const visibleTop =
        scroller === document.scrollingElement || scroller === document.body
          ? 0
          : scroller.getBoundingClientRect().top;
      const visibleHeight =
        scroller === document.scrollingElement || scroller === document.body
          ? window.innerHeight
          : scroller.clientHeight;
      const delta = caretTop - (visibleTop + visibleHeight * 0.38);
      scroller.scrollBy({ top: delta, behavior: "smooth" });
    };
    requestAnimationFrame(scrollToWritingLine);
    if (image && !image.complete) {
      image.addEventListener(
        "load",
        () => requestAnimationFrame(scrollToWritingLine),
        { once: true },
      );
    }
  } catch (error) {
    toast({
      title: "Image upload failed",
      description: error instanceof Error ? error.message : "Please try again.",
      variant: "destructive",
    });
  }
}

const formats = [
  "size",
  "color",
  "align",
  "bold",
  "italic",
  "underline",
  "link",
  "image",
  "compressNote",
];

export default TextEditor;
