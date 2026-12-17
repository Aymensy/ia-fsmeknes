"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  FileAudio,
  Loader2,
  Mic,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import { BlueprintAudioPlayer } from "@/components/announcements/BlueprintAudioPlayer";
import {
  chooseRecordingMimeType,
  encodeRecordedAudio,
  probeAudioFileDurationSeconds,
} from "@/lib/audio-encoder";

interface AudioRecorderInputProps {
  audioFile: File | null;
  disabled?: boolean;
  onChange: (file: File | null, durationSeconds: number | null) => void;
}

const MAX_RECORD_SECONDS = 300; // 5 minutes max

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function AudioRecorderInput({
  audioFile,
  disabled = false,
  onChange,
}: AudioRecorderInputProps) {
  const [mode, setMode] = useState<"record" | "upload">("record");
  const [isRecording, setIsRecording] = useState(false);
  const [isEncoding, setIsEncoding] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedDurationSec, setRecordedDurationSec] = useState<number | null>(
    null
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!audioFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(audioFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [audioFile]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  function stopTracks() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  async function startRecording() {
    setMicError(null);
    if (
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setMicError(
        "Enregistrement micro non supporté par ce navigateur. Utilisez l'import de fichier audio."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const chosenMime = chooseRecordingMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setRecordedDurationSec(null);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopTracks();
        setIsRecording(false);
        const measuredSec = Math.max(
          1,
          Math.round((Date.now() - startedAtRef.current) / 1000)
        );
        const actualMime = recorder.mimeType || chosenMime || "audio/webm";
        const rawBlob = new Blob(chunksRef.current, { type: actualMime });
        if (rawBlob.size <= 0) return;

        void (async () => {
          setIsEncoding(true);
          try {
            const encoded = await encodeRecordedAudio(rawBlob, measuredSec);
            const encodedFile = new File(
              [encoded.blob],
              `note-vocale-${Date.now()}.${encoded.extension}`,
              { type: encoded.mimeType }
            );
            setRecordedDurationSec(encoded.durationSeconds);
            onChange(encodedFile, encoded.durationSeconds);
          } catch {
            setMicError(
              "Échec de conversion de l'enregistrement audio. Réessayez ou importez un fichier MP3/M4A."
            );
          } finally {
            setIsEncoding(false);
          }
        })();
      };

      recorderRef.current = recorder;
      recorder.start(500);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSec(secs);
        if (secs >= MAX_RECORD_SECONDS && recorder.state !== "inactive") {
          recorder.stop();
        }
      }, 250);
    } catch {
      stopTracks();
      setIsRecording(false);
      setMicError("Accès microphone refusé ou indisponible.");
    }
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  function handleClearAudio() {
    setRecordedDurationSec(null);
    onChange(null, null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    setMicError(null);
    const f = e.target.files?.[0] ?? null;
    if (!f) {
      setRecordedDurationSec(null);
      onChange(null, null);
      return;
    }

    const dur = await probeAudioFileDurationSeconds(f);
    setRecordedDurationSec(dur);
    onChange(f, dur);
  }

  const busy = disabled || isEncoding;

  return (
    <div className="space-y-2 rounded-[3px] border border-grid-line bg-paper p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink">
          Audio / Note vocale (optionnel)
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            disabled={busy || isRecording}
            onClick={() => setMode("record")}
            className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 font-mono text-[10px] font-semibold ${
              mode === "record"
                ? "border-blueprint bg-blueprint text-white"
                : "border-grid-line bg-surface text-slate-body"
            }`}
          >
            <Mic className="h-3 w-3" />
            Micro
          </button>
          <button
            type="button"
            disabled={busy || isRecording}
            onClick={() => setMode("upload")}
            className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 font-mono text-[10px] font-semibold ${
              mode === "upload"
                ? "border-blueprint bg-blueprint text-white"
                : "border-grid-line bg-surface text-slate-body"
            }`}
          >
            <FileAudio className="h-3 w-3" />
            Fichier
          </button>
        </div>
      </div>

      {isEncoding && (
        <div className="flex items-center gap-2 rounded-[3px] border border-blueprint/30 bg-blueprint-tint px-3 py-2 font-mono text-[11px] text-blueprint">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Encodage audio compatible iPhone...</span>
        </div>
      )}

      {!audioFile && !isEncoding && mode === "record" && (
        <div className="flex items-center justify-between gap-2 rounded-[3px] border border-dashed border-grid-line bg-surface px-3 py-2">
          {isRecording ? (
            <>
              <div className="flex items-center gap-2 font-mono text-xs text-red-600">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
                <span>Enregistrement : {formatTimer(elapsedSec)}</span>
              </div>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-red-600 bg-red-600 px-3 py-1.5 font-mono text-[11px] font-semibold text-white"
              >
                <Square className="h-3 w-3 fill-current" />
                Arrêter
              </button>
            </>
          ) : (
            <>
              <span className="font-mono text-[11px] text-slate-meta">
                Enregistrer un message vocal (MP3/M4A universel, max 5 min)
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={startRecording}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint-tint px-3 py-1.5 font-mono text-[11px] font-semibold text-blueprint hover:bg-blueprint hover:text-white"
              >
                <Mic className="h-3.5 w-3.5" />
                Enregistrer
              </button>
            </>
          )}
        </div>
      )}

      {!audioFile && !isEncoding && mode === "upload" && (
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-[3px] border border-dashed border-grid-line bg-surface px-3 py-2 hover:border-blueprint">
          <span className="font-mono text-[11px] text-slate-body">
            Choisir un audio (.mp3, .m4a, .wav, .ogg, .webm)
          </span>
          <input
            ref={fileInputRef}
            type="file"
            disabled={busy}
            accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/wav,audio/webm,audio/ogg,.mp3,.m4a,.wav,.ogg,.webm"
            onChange={handleFilePicked}
            className="hidden"
          />
          <span className="rounded-[2px] border border-blueprint/40 bg-blueprint-tint px-2 py-1 font-mono text-[10px] font-semibold text-blueprint">
            Parcourir
          </span>
        </label>
      )}

      {audioFile && previewUrl && (
        <div className="space-y-2">
          <BlueprintAudioPlayer
            src={previewUrl}
            label={`Prêt (${Math.max(1, Math.round(audioFile.size / 1024))} Ko)`}
            initialDurationSeconds={recordedDurationSec}
          />
          <div className="flex items-center justify-end gap-2">
            {mode === "record" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  handleClearAudio();
                  void startRecording();
                }}
                className="inline-flex items-center gap-1 rounded-[2px] border border-grid-line bg-surface px-2.5 py-1 font-mono text-[10px] font-medium text-slate-body hover:border-blueprint hover:text-blueprint"
              >
                <RotateCcw className="h-3 w-3" />
                Réenregistrer
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleClearAudio}
              className="inline-flex items-center gap-1 rounded-[2px] border border-red-200 bg-surface px-2.5 py-1 font-mono text-[10px] font-medium text-red-600 hover:border-red-500 dark:border-red-800 dark:text-red-400"
            >
              <Trash2 className="h-3 w-3" />
              Retirer l&apos;audio
            </button>
          </div>
        </div>
      )}

      {micError && (
        <p className="font-mono text-[11px] text-red-600">{micError}</p>
      )}
    </div>
  );
}
