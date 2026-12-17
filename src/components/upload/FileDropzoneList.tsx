"use client";

import React, { useRef } from "react";
import {
  ArrowDown,
  ArrowUp,
  FileText,
  Image as ImageIcon,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { isPdfFile } from "@/lib/pdf-converter";

interface FileDropzoneListProps {
  files: File[];
  onSelectFiles: (fileList: FileList | null) => void;
  onMoveFile: (index: number, delta: -1 | 1) => void;
  onRemoveFile: (index: number) => void;
  onClearFiles: () => void;
}

export function FileDropzoneList({
  files,
  onSelectFiles,
  onMoveFile,
  onRemoveFile,
  onClearFiles,
}: FileDropzoneListProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div>
      <span className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
        Fichier PDF ou Photos (converties automatiquement en PDF A4)
      </span>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onSelectFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className="blueprint-dots flex cursor-pointer flex-col items-center justify-center rounded-[3px] border border-dashed border-blueprint/50 bg-blueprint-tint/35 px-4 py-6 text-center transition-colors hover:border-blueprint hover:bg-blueprint-tint/60"
      >
        <UploadCloud className="mb-2 h-7 w-7 text-blueprint" />
        <p className="font-mono text-xs font-semibold text-ink">
          Cliquez ou déposez un <span className="text-blueprint">.pdf</span> (max 15 Mo) ou vos photos
        </p>
        <p className="mt-1 font-mono text-[10px] text-slate-meta">
          Formats acceptés : PDF, JPG, PNG, WEBP, HEIC (jusqu&apos;à 25 pages)
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          multiple
          onChange={(e) => {
            onSelectFiles(e.target.files);
            e.target.value = "";
          }}
          className="hidden"
        />
      </div>

      {files.length > 0 && (
        <div className="mt-3 space-y-1.5 rounded-[3px] border border-grid-line bg-surface p-2.5">
          <div className="flex items-center justify-between border-b border-grid-line pb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-meta">
            <span>
              {files.length === 1 && isPdfFile(files[0])
                ? "PDF prêt"
                : `${files.length} image(s) → fusion automatique en PDF A4`}
            </span>
            <button
              type="button"
              onClick={onClearFiles}
              className="text-red-600 hover:underline"
            >
              Tout vider
            </button>
          </div>
          <ul className="max-h-36 space-y-1 overflow-y-auto">
            {files.map((file, idx) => (
              <li
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-[2px] bg-paper px-2 py-1 font-mono text-[11px]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {isPdfFile(file) ? (
                    <FileText className="h-3.5 w-3.5 shrink-0 text-blueprint" />
                  ) : (
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-blueprint" />
                  )}
                  <span className="truncate text-ink">
                    {files.length > 1 ? `${idx + 1}. ` : ""}
                    {file.name}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {files.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => onMoveFile(idx, -1)}
                        disabled={idx === 0}
                        className="p-0.5 text-slate-meta hover:text-blueprint disabled:opacity-30"
                        title="Monter"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveFile(idx, 1)}
                        disabled={idx === files.length - 1}
                        className="p-0.5 text-slate-meta hover:text-blueprint disabled:opacity-30"
                        title="Descendre"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveFile(idx)}
                    className="p-0.5 text-slate-meta hover:text-red-600"
                    title="Retirer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
