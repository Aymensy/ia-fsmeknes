export const ANNOUNCEMENT_MEDIA_BUCKET = "announcement-media";
export const MAX_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ALLOWED_AUDIO_MIME = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/webm",
  "audio/ogg",
]);

export interface ValidatedMediaFile {
  ok: true;
  buffer: Uint8Array;
  contentType: string;
  ext: string;
}

export interface RejectedMediaFile {
  ok: false;
  error: string;
}

export type MediaValidationResult = ValidatedMediaFile | RejectedMediaFile;

function normalizeMime(rawMime: string, treatVideoWebmAsAudio = false): string {
  const base = rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "image/jpg") return "image/jpeg";
  if (base === "audio/mp3") return "audio/mpeg";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  if (treatVideoWebmAsAudio && base === "video/webm") return "audio/webm";
  if (treatVideoWebmAsAudio && base === "video/mp4") return "audio/mp4";
  return base;
}

function matchesAscii(buf: Uint8Array, offset: number, ascii: string): boolean {
  if (buf.byteLength < offset + ascii.length) return false;
  for (let i = 0; i < ascii.length; i++) {
    if (buf[offset + i] !== ascii.charCodeAt(i)) return false;
  }
  return true;
}

export async function validateAnnouncementImage(
  file: File
): Promise<MediaValidationResult> {
  if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
    return {
      ok: false,
      error: "L'image doit être comprise entre 1 octet et 10 Mo.",
    };
  }

  const normalizedMime = normalizeMime(file.type);
  if (normalizedMime && !ALLOWED_IMAGE_MIME.has(normalizedMime)) {
    return {
      ok: false,
      error: "Format d'image refusé (JPG, PNG ou WEBP uniquement).",
    };
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (buffer.byteLength < 12) {
    return { ok: false, error: "Fichier image invalide ou trop court." };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ok: true, buffer, contentType: "image/jpeg", ext: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ok: true, buffer, contentType: "image/png", ext: "png" };
  }

  // WEBP: RIFF....WEBP
  if (matchesAscii(buffer, 0, "RIFF") && matchesAscii(buffer, 8, "WEBP")) {
    return { ok: true, buffer, contentType: "image/webp", ext: "webp" };
  }

  return {
    ok: false,
    error: "Signature binaire d'image invalide (JPG, PNG ou WEBP requis).",
  };
}

export async function validateAnnouncementAudio(
  file: File
): Promise<MediaValidationResult> {
  if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
    return {
      ok: false,
      error: "Le fichier audio doit être compris entre 1 octet et 10 Mo.",
    };
  }

  const normalizedMime = normalizeMime(file.type, true);
  if (normalizedMime && !ALLOWED_AUDIO_MIME.has(normalizedMime)) {
    return {
      ok: false,
      error: "Format audio refusé (MP3, M4A, WAV, WEBM ou OGG uniquement).",
    };
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (buffer.byteLength < 12) {
    return { ok: false, error: "Fichier audio invalide ou trop court." };
  }

  // WEBM (EBML): 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { ok: true, buffer, contentType: "audio/webm", ext: "webm" };
  }

  // OGG: OggS
  if (matchesAscii(buffer, 0, "OggS")) {
    return { ok: true, buffer, contentType: "audio/ogg", ext: "ogg" };
  }

  // WAV: RIFF....WAVE
  if (matchesAscii(buffer, 0, "RIFF") && matchesAscii(buffer, 8, "WAVE")) {
    return { ok: true, buffer, contentType: "audio/wav", ext: "wav" };
  }

  // MP4 / M4A: ....ftyp
  if (matchesAscii(buffer, 4, "ftyp")) {
    return { ok: true, buffer, contentType: "audio/mp4", ext: "m4a" };
  }

  // MP3: ID3 tag or MPEG frame sync 11111111 111xxxxx
  if (
    matchesAscii(buffer, 0, "ID3") ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return { ok: true, buffer, contentType: "audio/mpeg", ext: "mp3" };
  }

  return {
    ok: false,
    error:
      "Signature binaire audio invalide (MP3, M4A, WAV, WEBM ou OGG requis).",
  };
}
