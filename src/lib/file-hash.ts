export async function sha256HexFromBytes(
  bytes: ArrayBuffer | Uint8Array
): Promise<string> {
  const buffer =
    bytes instanceof Uint8Array
      ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      : bytes;
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer as ArrayBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeSortedDigestHash(
  digests: string[]
): Promise<string> {
  const sorted = digests.map((d) => d.toLowerCase()).sort();
  const payload = new TextEncoder().encode(sorted.join("\n"));
  return sha256HexFromBytes(payload);
}

export async function computeInputFileHash(files: File[]): Promise<string> {
  if (files.length === 1) {
    return sha256HexFromBytes(await files[0].arrayBuffer());
  }
  const perFileDigests = await Promise.all(
    files.map(async (f) => sha256HexFromBytes(await f.arrayBuffer()))
  );
  return computeSortedDigestHash(perFileDigests);
}
