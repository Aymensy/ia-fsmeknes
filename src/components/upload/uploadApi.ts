"use client";

import { sha256HexFromBytes } from "@/lib/file-hash";
import { getDeviceId } from "@/lib/fingerprint";
import { MAX_PDF_BYTES, preparePdfForUpload } from "@/lib/pdf-converter";
import type { PublicResource, ResourceCategory } from "@/lib/types";

interface SubmitUploadParams {
  moduleId: string;
  category: ResourceCategory;
  title: string;
  uploaderName: string;
  files: File[];
  formOpenedAt: number;
  honeypot: string;
  turnstileToken: string | null;
  onProgress: (stage: string, pct: number) => void;
}

interface UploadInitResponse {
  signedUrl?: string;
  token?: string;
  path?: string;
  upload_ticket?: string;
  silent?: boolean;
  error?: string;
}

interface UploadCompleteResponse {
  resource?: PublicResource;
  error?: string;
}

const GENERIC_NON_JSON_ERROR =
  "Le fichier est trop volumineux ou le serveur n'a pas pu traiter la requête.";

async function parseApiJsonResponse<T extends { error?: string }>(
  res: Response,
  fallbackError: string
): Promise<
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string }
> {
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();

  if (contentType.includes("application/json")) {
    try {
      const data = (await res.json()) as T;
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: data.error || fallbackError,
        };
      }
      return { ok: true, status: res.status, data };
    } catch {
      return {
        ok: false,
        status: res.status,
        error: res.ok
          ? "Réponse inattendue du serveur. Veuillez réessayer."
          : GENERIC_NON_JSON_ERROR,
      };
    }
  }

  const rawText = await res.text().catch(() => "");
  if (
    res.status === 413 ||
    /request entity too large|payload too large/i.test(rawText)
  ) {
    return {
      ok: false,
      status: res.status,
      error: GENERIC_NON_JSON_ERROR,
    };
  }

  return {
    ok: false,
    status: res.status,
    error: res.ok
      ? "Réponse inattendue du serveur. Veuillez réessayer."
      : GENERIC_NON_JSON_ERROR,
  };
}

function parseStorageErrorText(responseText: string, status: number): string {
  if (status === 413) {
    return "Le fichier dépasse la taille maximale autorisée (15 Mo).";
  }
  if (status === 415) {
    return "Format refusé par le stockage : PDF uniquement.";
  }

  if (responseText) {
    try {
      const parsed = JSON.parse(responseText) as {
        message?: string;
        error?: string;
      };
      if (parsed.message && /maximum allowed size/i.test(parsed.message)) {
        return "Le fichier dépasse la taille maximale autorisée (15 Mo).";
      }
      if (parsed.message && /mime type/i.test(parsed.message)) {
        return "Format refusé par le stockage : PDF uniquement.";
      }
    } catch {
      // Ignore non-JSON error body from Storage
    }
  }

  return "Échec lors du transfert direct vers le stockage. Veuillez réessayer.";
}

function uploadPdfDirectlyToSignedUrl(
  signedUrl: string,
  pdfArrayBuffer: ArrayBuffer,
  onProgress: (pct: number) => void
): Promise<{ ok: true } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl, true);
    xhr.timeout = 180_000;
    xhr.setRequestHeader("Content-Type", "application/pdf");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("cache-control", "max-age=3600");

    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (anonKey) {
      xhr.setRequestHeader("apikey", anonKey);
    }

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      const ratio = Math.min(1, Math.max(0, event.loaded / event.total));
      const pct = Math.min(89, Math.max(55, Math.round(55 + ratio * 34)));
      onProgress(pct);
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(90);
        resolve({ ok: true });
        return;
      }
      resolve({
        ok: false,
        error: parseStorageErrorText(xhr.responseText ?? "", xhr.status),
      });
    };

    xhr.onerror = () => {
      resolve({
        ok: false,
        error: "Erreur réseau lors de l'envoi direct vers le stockage.",
      });
    };

    xhr.ontimeout = () => {
      resolve({
        ok: false,
        error: "Délai dépassé lors de l'envoi du document PDF.",
      });
    };

    xhr.onabort = () => {
      resolve({
        ok: false,
        error: "Envoi du document annulé.",
      });
    };

    xhr.send(pdfArrayBuffer);
  });
}

function hasValidClientPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 64) return false;
  if (
    bytes[0] !== 0x25 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x44 ||
    bytes[3] !== 0x46 ||
    bytes[4] !== 0x2d
  ) {
    return false;
  }
  const tailStart = Math.max(0, bytes.byteLength - 2048);
  const tailText = new TextDecoder("latin1").decode(bytes.subarray(tailStart));
  return tailText.includes("%%EOF");
}

export async function prepareAndUploadResource(
  params: SubmitUploadParams
): Promise<{ resource?: PublicResource; error?: string }> {
  const [deviceId, readyPdf] = await Promise.all([
    getDeviceId(),
    preparePdfForUpload(params.files, (stage, pct) => {
      const scaled = Math.max(5, Math.min(40, Math.round(pct * 0.4)));
      params.onProgress(stage, scaled);
    }),
  ]);

  const pdfArrayBuffer = await readyPdf.arrayBuffer();
  const pdfBytes = new Uint8Array(pdfArrayBuffer);

  if (pdfBytes.byteLength < 64) {
    return { error: "Le fichier PDF sélectionné est vide ou corrompu." };
  }
  if (pdfBytes.byteLength > MAX_PDF_BYTES) {
    return { error: "La taille du PDF doit être comprise entre 1 octet et 15 Mo." };
  }
  if (!hasValidClientPdfBytes(pdfBytes)) {
    return { error: "Le fichier sélectionné n'est pas un PDF valide." };
  }

  if (typeof crypto === "undefined" || !crypto.subtle) {
    return {
      error:
        "Votre navigateur ne supporte pas le chiffrement WebCrypto requis pour l'envoi.",
    };
  }

  params.onProgress("Calcul de l'empreinte sécurisée (SHA-256)...", 46);
  const sha256 = await sha256HexFromBytes(pdfArrayBuffer);

  // Step 1: Authorize upload and obtain signed Supabase Storage URL + HMAC ticket
  params.onProgress("Autorisation du transfert sécurisé...", 52);
  const initRawRes = await fetch("/api/upload/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      module_id: params.moduleId,
      category: params.category,
      title: params.title,
      uploader_name: params.uploaderName,
      device_id: deviceId,
      file_size: pdfBytes.byteLength,
      file_name: readyPdf.name || "document.pdf",
      sha256,
      form_opened_at: params.formOpenedAt,
      website_url: params.honeypot,
      ...(params.turnstileToken
        ? { cf_turnstile_response: params.turnstileToken }
        : {}),
    }),
  });

  const initRes = await parseApiJsonResponse<UploadInitResponse>(
    initRawRes,
    "Impossible d'autoriser le transfert du document."
  );

  if (!initRes.ok) {
    return { error: initRes.error };
  }

  if (initRes.data.silent) {
    return {};
  }

  const { signedUrl, path, upload_ticket } = initRes.data;
  if (!signedUrl || !path || !upload_ticket) {
    return { error: "Réponse d'autorisation incomplète du serveur." };
  }

  // Step 2: Direct binary upload to Supabase Storage (bypasses Vercel 4.5 MB limit)
  params.onProgress("Envoi direct du PDF vers le stockage...", 55);
  const directUpload = await uploadPdfDirectlyToSignedUrl(
    signedUrl,
    pdfArrayBuffer,
    (pct) => {
      params.onProgress("Envoi direct du PDF vers le stockage...", pct);
    }
  );

  if (!directUpload.ok) {
    return { error: directUpload.error };
  }

  // Step 3: Finalize DB record & trigger ISR revalidation
  params.onProgress("Vérification finale et publication...", 94);
  const completeRawRes = await fetch("/api/upload/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      upload_ticket,
      path,
      sha256,
    }),
  });

  const completeRes = await parseApiJsonResponse<UploadCompleteResponse>(
    completeRawRes,
    "Échec lors de l'enregistrement final du document."
  );

  if (!completeRes.ok) {
    return { error: completeRes.error };
  }

  return { resource: completeRes.data.resource };
}
