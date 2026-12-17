"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";

interface BlueprintAudioPlayerProps {
  src: string;
  label?: string;
  initialDurationSeconds?: number | null;
  fallbackDurationSec?: number | null;
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const rounded = Math.floor(sec);
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function BlueprintAudioPlayer({
  src,
  label = "Note vocale",
  initialDurationSeconds = null,
  fallbackDurationSec = null,
}: BlueprintAudioPlayerProps) {
  const effectiveInitialDuration =
    initialDurationSeconds ?? fallbackDurationSec ?? null;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const probingRef = useRef(false);
  const loadedOnceRef = useRef(false);
  const totalDurationRef = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const totalDuration =
    Number.isFinite(audioDuration) && audioDuration > 0
      ? audioDuration
      : effectiveInitialDuration && effectiveInitialDuration > 0
      ? effectiveInitialDuration
      : 0;

  totalDurationRef.current = totalDuration;

  const cancelRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startRaf = useCallback(() => {
    cancelRaf();
    const tick = () => {
      const el = audioRef.current;
      if (!el || el.paused || el.ended) {
        rafRef.current = null;
        return;
      }
      const maxDur = totalDurationRef.current;
      const nextTime = maxDur > 0 ? Math.min(el.currentTime, maxDur) : el.currentTime;
      setCurrentTime(nextTime);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [cancelRaf]);

  useEffect(() => {
    cancelRaf();
    probingRef.current = false;
    loadedOnceRef.current = false;
    setPlaying(false);
    setCurrentTime(0);
    setAudioDuration(0);
    setPlaybackError(null);
    return () => {
      cancelRaf();
    };
  }, [src, cancelRaf]);

  function finishProbingIfResolved(el: HTMLAudioElement): boolean {
    if (Number.isFinite(el.duration) && el.duration > 0 && el.duration < 86400) {
      setAudioDuration(el.duration);
      if (probingRef.current) {
        probingRef.current = false;
        el.currentTime = 0;
        setCurrentTime(0);
      }
      return true;
    }
    return false;
  }

  function handleLoadedMetadata() {
    const el = audioRef.current;
    if (!el) return;
    if (finishProbingIfResolved(el)) return;

    if (
      (effectiveInitialDuration === null || effectiveInitialDuration <= 0) &&
      !Number.isFinite(el.duration) &&
      !probingRef.current
    ) {
      probingRef.current = true;
      try {
        el.currentTime = 1e101;
      } catch {
        probingRef.current = false;
      }
    }
  }

  function handleDurationChange() {
    const el = audioRef.current;
    if (!el) return;
    finishProbingIfResolved(el);
  }

  function handleTimeUpdate() {
    const el = audioRef.current;
    if (!el) return;
    if (probingRef.current) {
      if (finishProbingIfResolved(el)) return;
      if (Number.isFinite(el.duration) && el.duration > 0) {
        probingRef.current = false;
        el.currentTime = 0;
        setCurrentTime(0);
      }
      return;
    }
    const maxDur = totalDurationRef.current;
    const clamped =
      maxDur > 0 ? Math.min(el.currentTime, maxDur) : el.currentTime;
    setCurrentTime(clamped);
  }

  function handleEnded() {
    cancelRaf();
    setPlaying(false);
    setCurrentTime(0);
    const el = audioRef.current;
    if (el) {
      el.currentTime = 0;
    }
  }

  async function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    setPlaybackError(null);
    if (el.paused || el.ended) {
      try {
        if (!loadedOnceRef.current || el.readyState === 0) {
          el.load();
          loadedOnceRef.current = true;
        }
        await el.play();
      } catch {
        cancelRaf();
        setPlaying(false);
        setPlaybackError("Format audio non pris en charge sur cet appareil");
      }
    } else {
      el.pause();
    }
  }

  function handleSeek(e: React.ChangeEvent<HTMLInputElement>) {
    const el = audioRef.current;
    const nextTime = Number(e.target.value);
    if (!el || !Number.isFinite(nextTime) || totalDuration <= 0) return;
    const clamped = Math.min(Math.max(0, nextTime), totalDuration);
    el.currentTime = clamped;
    setCurrentTime(clamped);
  }

  function toggleMute() {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  }

  const displayedCurrentTime =
    totalDuration > 0 ? Math.min(currentTime, totalDuration) : currentTime;

  return (
    <div className="rounded-[3px] border border-grid-line bg-paper px-3 py-2">
      <audio
        ref={audioRef}
        src={src}
        playsInline
        preload="metadata"
        onPlay={() => {
          setPlaybackError(null);
          setPlaying(true);
          startRaf();
        }}
        onPause={() => {
          cancelRaf();
          setPlaying(false);
        }}
        onEnded={handleEnded}
        onError={() => {
          cancelRaf();
          probingRef.current = false;
          setPlaying(false);
          setPlaybackError("Format audio non pris en charge sur cet appareil");
        }}
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={handleDurationChange}
        onTimeUpdate={handleTimeUpdate}
      />

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Mettre en pause l'audio" : "Lire l'audio"}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] border border-blueprint bg-blueprint text-white transition-colors hover:bg-blueprint-hover"
        >
          {playing ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 translate-x-[1px]" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px]">
            <span className="truncate font-semibold uppercase tracking-wider text-blueprint">
              {label}
            </span>
            <span className="shrink-0 tabular-nums text-slate-meta">
              {formatSec(displayedCurrentTime)}
              {totalDuration > 0 ? ` / ${formatSec(totalDuration)}` : ""}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={totalDuration > 0 ? totalDuration : Math.max(displayedCurrentTime, 1)}
            step={0.1}
            value={displayedCurrentTime}
            disabled={totalDuration <= 0}
            onChange={handleSeek}
            aria-label="Position de lecture audio"
            className="h-1.5 w-full cursor-pointer accent-blueprint disabled:cursor-not-allowed"
          />
        </div>

        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? "Réactiver le son" : "Couper le son"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[3px] border border-grid-line bg-surface text-slate-body hover:border-blueprint hover:text-blueprint"
        >
          {muted ? (
            <VolumeX className="h-3.5 w-3.5" />
          ) : (
            <Volume2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {playbackError && (
        <p className="mt-1.5 font-mono text-[10px] text-amber-700">
          {playbackError}
        </p>
      )}
    </div>
  );
}
