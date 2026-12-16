// Import button: picks one or more files, converts them and hands them over as the parts of one model.
import { useLocalization } from '@fluent/react';
import { useRef, useState } from 'react';
import { Button } from '@/components/commons/Button';
import { Typography } from '@/components/commons/Typography';
import {
  ACCEPTED_EXTENSIONS,
  ImportError,
  ImportStep,
  importModelFile,
} from './import';
import { NewPart } from './store';

export function ImportButton({
  label,
  startIndex = 0,
  onImport,
}: {
  label: string;
  /** Parts the model already has, so new parts get the next colours. */
  startIndex?: number;
  /** Saves the parts that could be read, in file order (not called when none could). */
  onImport: (parts: NewPart[]) => Promise<unknown>;
}) {
  const { l10n } = useLocalization();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<ImportStep | null>(null);
  const [messages, setMessages] = useState<{ text: string; error: boolean }[]>(
    []
  );

  const importFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setMessages([]);
    const parts: NewPart[] = [];
    const results: { text: string; error: boolean }[] = [];
    for (const file of Array.from(files)) {
      try {
        const result = await importModelFile(
          file,
          setBusy,
          startIndex + parts.length
        );
        parts.push({
          name: result.name,
          glb: result.glb,
          triangles: result.triangles,
          color: result.color,
        });
        results.push({
          text:
            // Only say "simplified" when it really was (welding drops a few broken triangles too).
            result.triangles < result.originalTriangles * 0.98
              ? l10n.getString('slimequest-models-imported-reduced', {
                  name: result.name,
                  from: result.originalTriangles,
                  to: result.triangles,
                })
              : l10n.getString('slimequest-models-imported', {
                  name: result.name,
                }),
          error: false,
        });
      } catch (e) {
        const reason = e instanceof ImportError ? e.reason : 'failed';
        results.push({
          text: l10n.getString(`slimequest-models-error-${reason}`, {
            name: file.name,
          }),
          error: true,
        });
      }
    }
    if (parts.length > 0) {
      setBusy('saving');
      try {
        await onImport(parts);
      } catch {
        results.splice(0, results.length, {
          text: l10n.getString('slimequest-models-error-failed', {
            name: parts.map((p) => p.name).join(', '),
          }),
          error: true,
        });
      }
    }
    setMessages(results);
    setBusy(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS.join(',')}
        className="hidden"
        onChange={(e) => importFiles(e.target.files)}
      />
      <Button
        variant="tertiary"
        disabled={!!busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? l10n.getString(`slimequest-models-import-${busy}`) : label}
      </Button>
      {messages.map((m, i) => (
        <Typography
          key={i}
          color={m.error ? 'text-status-critical' : 'secondary'}
        >
          {m.text}
        </Typography>
      ))}
    </div>
  );
}
