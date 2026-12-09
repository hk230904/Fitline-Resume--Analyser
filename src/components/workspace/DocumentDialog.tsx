import { useEffect, useRef, useState, type ReactNode } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { extractTextFromFile } from "@/lib/extract-text";

export interface DocumentDraft {
  text: string;
  file: File | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  textLabel: string;
  initialText: string;
  maxChars: number;
  saveLabel: string;
  /** Extra fields shown above the text, such as a job title. */
  children?: ReactNode;
  onSave: (draft: DocumentDraft) => Promise<void>;
}

/** Upload a file or paste text, check what was read, then save. */
export function DocumentDialog(props: Props) {
  const { open, initialText } = props;
  const [text, setText] = useState(initialText);
  const [file, setFile] = useState<File | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setText(initialText);
      setFile(null);
      setError(null);
    }
  }, [open, initialText]);

  async function handleFile(picked: File | undefined) {
    if (!picked) return;
    setReading(true);
    setError(null);
    try {
      const extracted = await extractTextFromFile(picked);
      if (!extracted) {
        setError(
          "No text could be read from this file (it may be a scan). Paste the text instead.",
        );
      } else {
        setText(extracted);
        setFile(picked);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "This file could not be read.");
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleSave() {
    if (!text.trim()) {
      setError("Add some text first.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await props.onSave({ text: text.trim(), file });
      props.onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "This could not be saved. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{props.title}</DialogTitle>
          <DialogDescription>{props.description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {props.children}
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,application/pdf,text/plain"
              className="sr-only"
              aria-label="Choose a file"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <Button
              type="button"
              variant="outline"
              disabled={reading}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="size-4" aria-hidden />
              {reading ? "Reading file…" : "Upload PDF, Word or text file"}
            </Button>
            {file && (
              <span className="min-w-0 truncate text-sm text-muted-foreground">{file.name}</span>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="document-text">{props.textLabel}</Label>
            <Textarea
              id="document-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste the text here, or upload a file above."
              className="h-64 resize-y font-mono text-xs leading-relaxed"
            />
            <p className="text-xs text-muted-foreground">
              {text.length.toLocaleString()} characters.
              {text.length > props.maxChars &&
                ` Only the first ${props.maxChars.toLocaleString()} are used in answers.`}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => props.onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void handleSave()} disabled={saving || reading}>
            {saving ? "Saving…" : props.saveLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
