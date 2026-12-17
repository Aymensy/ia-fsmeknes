"use client";

import imageCompression from "browser-image-compression";
import { PDFDocument } from "pdf-lib";

export const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_IMAGE_PAGES = 25;
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const PAGE_MARGIN = 20;

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"];

export function isPdfFile(file: File): boolean {
  return (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  );
}

export function isSupportedImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) {
    return true;
  }
  const lower = file.name.toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function isHeicFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type === "image/heic" ||
    file.type === "image/heif" ||
    lower.endsWith(".heic") ||
    lower.endsWith(".heif")
  );
}

async function normalizeToJpegBlob(file: File): Promise<File> {
  let workingFile: File = file;

  if (isHeicFile(file)) {
    const heic2anyModule = await import("heic2any");
    const convertHeic = heic2anyModule.default;
    const converted = await convertHeic({
      blob: file,
      toType: "image/jpeg",
      quality: 0.85,
    });
    const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
    workingFile = new File(
      [jpegBlob],
      file.name.replace(/\.(heic|heif)$/i, ".jpg"),
      { type: "image/jpeg" }
    );
  }

  // Compress while preserving text legibility (saves Supabase 1GB free storage)
  const compressed = await imageCompression(workingFile, {
    maxSizeMB: 0.65,
    maxWidthOrHeight: 1920,
    initialQuality: 0.82,
    useWebWorker: true,
    fileType: "image/jpeg",
  });

  return compressed instanceof File
    ? compressed
    : new File([compressed], "page.jpg", { type: "image/jpeg" });
}

async function checkClientPdfMagicBytes(file: File): Promise<boolean> {
  if (file.size < 64) {
    return false;
  }

  const [head, tail] = await Promise.all([
    file.slice(0, 5).arrayBuffer(),
    file.slice(Math.max(0, file.size - 2048)).arrayBuffer(),
  ]);

  const bytes = new Uint8Array(head);
  if (
    bytes.length !== 5 ||
    bytes[0] !== 0x25 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x44 ||
    bytes[3] !== 0x46 ||
    bytes[4] !== 0x2d
  ) {
    return false;
  }

  const tailText = new TextDecoder("latin1").decode(new Uint8Array(tail));
  return tailText.includes("%%EOF");
}

/**
 * Validates a direct PDF or compresses & merges 1..N images into a single standardized A4 PDF.
 */
export async function preparePdfForUpload(
  files: File[],
  onProgress?: (stage: string, percent: number) => void
): Promise<File> {
  if (files.length === 0) {
    throw new Error("Veuillez sélectionner un fichier PDF ou des images.");
  }

  // Direct PDF flow
  if (files.length === 1 && isPdfFile(files[0])) {
    const pdf = files[0];
    onProgress?.("Vérification du document PDF...", 45);

    if (pdf.size <= 0) {
      throw new Error("Le fichier PDF sélectionné est vide.");
    }
    if (pdf.size > MAX_PDF_BYTES) {
      throw new Error("Le fichier PDF dépasse la limite maximale de 15 Mo.");
    }

    const validHeader = await checkClientPdfMagicBytes(pdf);
    if (!validHeader) {
      throw new Error("Le fichier sélectionné n'est pas un PDF valide.");
    }

    onProgress?.("PDF prêt pour l'envoi", 100);
    return pdf;
  }

  // Reject mixed PDF + image selections
  if (files.some((f) => isPdfFile(f))) {
    throw new Error(
      "Veuillez envoyer soit un seul PDF, soit uniquement des images à convertir."
    );
  }

  if (files.length > MAX_IMAGE_PAGES) {
    throw new Error(
      `Maximum ${MAX_IMAGE_PAGES} images par conversion PDF.`
    );
  }

  for (const file of files) {
    if (!isSupportedImageFile(file)) {
      throw new Error(`Format non supporté : ${file.name}`);
    }
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator("IA FS Meknès • Espace d'entraide");
  pdfDoc.setProducer("pdf-lib");

  for (let index = 0; index < files.length; index++) {
    const imgFile = files[index];
    const progress = Math.round(((index + 0.5) / files.length) * 80);
    onProgress?.(
      `Compression & conversion en PDF... (${index + 1}/${files.length})`,
      progress
    );

    const compressedJpeg = await normalizeToJpegBlob(imgFile);
    const jpegBytes = await compressedJpeg.arrayBuffer();
    const embeddedImage = await pdfDoc.embedJpg(jpegBytes);

    const isLandscape = embeddedImage.width > embeddedImage.height * 1.15;
    const pageWidth = isLandscape ? A4_HEIGHT : A4_WIDTH;
    const pageHeight = isLandscape ? A4_WIDTH : A4_HEIGHT;
    const page = pdfDoc.addPage([pageWidth, pageHeight]);

    const maxW = pageWidth - PAGE_MARGIN * 2;
    const maxH = pageHeight - PAGE_MARGIN * 2;
    const scale = Math.min(
      maxW / embeddedImage.width,
      maxH / embeddedImage.height
    );

    const drawW = embeddedImage.width * scale;
    const drawH = embeddedImage.height * scale;
    const x = (pageWidth - drawW) / 2;
    const y = (pageHeight - drawH) / 2;

    page.drawImage(embeddedImage, {
      x,
      y,
      width: drawW,
      height: drawH,
    });
  }

  onProgress?.("Finalisation du PDF A4...", 92);
  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  const pdfBuffer = new Uint8Array(pdfBytes);

  if (pdfBuffer.byteLength > MAX_PDF_BYTES) {
    throw new Error(
      "Le PDF généré dépasse 15 Mo. Essayez avec moins d'images par envoi."
    );
  }

  onProgress?.("PDF prêt pour l'envoi", 100);
  return new File([pdfBuffer], "document.pdf", {
    type: "application/pdf",
  });
}
