/**
 * Decodes an uploaded Lem-in file buffer, detecting UTF-16LE/BE BOMs
 * (common on Windows PowerShell `>` redirection) as well as UTF-8 BOMs.
 */
export function decodeBufferToText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2) {
    // UTF-16 LE BOM: FF FE
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    }
    // UTF-16 BE BOM: FE FF
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    }
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }

  // Fallback heuristic if UTF-16LE without BOM (null bytes in odd positions)
  let oddZeros = 0;
  const sampleLen = Math.min(bytes.length, 64);
  for (let i = 1; i < sampleLen; i += 2) {
    if (bytes[i] === 0) oddZeros++;
  }
  if (sampleLen >= 8 && oddZeros >= sampleLen / 4) {
    return new TextDecoder('utf-16le').decode(bytes);
  }

  return new TextDecoder('utf-8').decode(bytes);
}

export async function readLeminFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  return decodeBufferToText(buffer);
}
