"use client";

export interface EncodedAudioResult {
  blob: Blob;
  mimeType: string;
  extension: "m4a" | "mp3" | "wav";
  durationSeconds: number;
}

type WindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext;
};

function createAudioContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as WindowWithWebkitAudio).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error("AudioContext indisponible dans ce navigateur.");
  }
  return new AudioCtx();
}

export function chooseRecordingMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const ordered = [
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm",
  ];
  for (const mime of ordered) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

function normalizeBaseMime(raw: string): string {
  return raw.split(";")[0]?.trim().toLowerCase() ?? "";
}

function downmixToMono(audioBuffer: AudioBuffer): Float32Array {
  const { length, numberOfChannels } = audioBuffer;
  if (numberOfChannels === 1) {
    return new Float32Array(audioBuffer.getChannelData(0));
  }
  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const channelData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += channelData[i] / numberOfChannels;
    }
  }
  return mono;
}

function floatToInt16(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return pcm;
}

function resampleMonoLinear(
  samples: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate || samples.length === 0) {
    return samples;
  }
  const ratio = fromRate / toRate;
  const targetLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(targetLength);
  for (let i = 0; i < targetLength; i++) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(samples.length - 1, low + 1);
    const frac = srcIdx - low;
    out[i] = samples[low] * (1 - frac) + samples[high] * frac;
  }
  return out;
}

function encodeWav16kMono(mono: Float32Array, sourceSampleRate: number): Blob {
  const targetRate = 16000;
  const resampled = resampleMonoLinear(mono, sourceSampleRate, targetRate);
  const pcm = floatToInt16(resampled);
  const dataBytes = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
  view.setUint16(22, 1, true); // NumChannels (mono)
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // ByteRate = SampleRate * 1 * 2
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let byteOffset = 44;
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(byteOffset, pcm[i], true);
    byteOffset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

async function decodeWithAudioContext(blob: Blob): Promise<AudioBuffer> {
  const ctx = createAudioContext();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function encodeRecordedAudio(
  rawBlob: Blob,
  measuredDurationSeconds: number
): Promise<EncodedAudioResult> {
  const fallbackDuration = Math.max(1, Math.round(measuredDurationSeconds));
  const baseMime = normalizeBaseMime(rawBlob.type);

  if (baseMime === "audio/mp4" || baseMime === "video/mp4") {
    let durationSeconds = fallbackDuration;
    try {
      const decoded = await decodeWithAudioContext(rawBlob);
      if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
        durationSeconds = Math.max(1, Math.round(decoded.duration));
      }
    } catch {
      // Fall back to measured timer duration when Safari AAC decoding isn't immediate
    }

    return {
      blob: rawBlob.type === "audio/mp4"
        ? rawBlob
        : new Blob([rawBlob], { type: "audio/mp4" }),
      mimeType: "audio/mp4",
      extension: "m4a",
      durationSeconds,
    };
  }

  const audioBuffer = await decodeWithAudioContext(rawBlob);
  const durationSeconds =
    Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0
      ? Math.max(1, Math.round(audioBuffer.duration))
      : fallbackDuration;

  const mono = downmixToMono(audioBuffer);

  try {
    const { Mp3Encoder } = await import("@breezystack/lamejs");
    const encoder = new Mp3Encoder(1, audioBuffer.sampleRate, 64);
    const pcm = floatToInt16(mono);
    const frameSize = 1152;
    const mp3Parts: Uint8Array<ArrayBuffer>[] = [];

    for (let i = 0; i < pcm.length; i += frameSize) {
      const slice = pcm.subarray(i, i + frameSize);
      const chunk = encoder.encodeBuffer(slice);
      if (chunk.length > 0) {
        mp3Parts.push(new Uint8Array(chunk));
      }
    }

    const tail = encoder.flush();
    if (tail.length > 0) {
      mp3Parts.push(new Uint8Array(tail));
    }

    const mp3Blob = new Blob(mp3Parts, { type: "audio/mpeg" });
    if (mp3Blob.size > 0) {
      return {
        blob: mp3Blob,
        mimeType: "audio/mpeg",
        extension: "mp3",
        durationSeconds,
      };
    }
  } catch {
    // Fall back to 16kHz mono PCM WAV if MP3 encoding fails
  }

  const wavBlob = encodeWav16kMono(mono, audioBuffer.sampleRate);
  return {
    blob: wavBlob,
    mimeType: "audio/wav",
    extension: "wav",
    durationSeconds,
  };
}

export async function probeAudioFileDurationSeconds(
  file: File
): Promise<number | null> {
  try {
    const decoded = await decodeWithAudioContext(file);
    if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
      return Math.max(1, Math.round(decoded.duration));
    }
  } catch {
    // Fallback to HTMLAudioElement metadata probing below
  }

  return await new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const probe = document.createElement("audio");
    probe.preload = "metadata";

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      probe.removeAttribute("src");
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 4000);

    probe.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = probe.duration;
      cleanup();
      if (Number.isFinite(dur) && dur > 0 && dur < 86400) {
        resolve(Math.max(1, Math.round(dur)));
      } else {
        resolve(null);
      }
    };

    probe.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };

    probe.src = objectUrl;
  });
}
