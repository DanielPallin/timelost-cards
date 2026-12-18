// Pure helpers for product pictures (no network, no React), shared by the form and the server actions.

/** Vercel rejects request bodies above about 4.5 MB, so uploads stay below that. */
export const MAX_UPLOAD_BYTES = 4_000_000;
export const MAX_ALT_LENGTH = 512; // Shopify's limit for alt text
const MAX_URL_LENGTH = 2000;
const MAX_FILE_NAME_LENGTH = 100;

export type ImageMimeType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

const EXTENSIONS: Record<ImageMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** The address Shopify will download the picture from. Only secure web addresses are accepted. */
export function checkImageUrl(raw: string): Checked<string> {
  const text = raw.trim();
  if (text === "") return { ok: false, error: "Enter the web address of the picture." };
  if (text.length > MAX_URL_LENGTH) return { ok: false, error: `The web address can be at most ${MAX_URL_LENGTH} characters.` };

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: "That is not a valid web address. It should look like https://example.com/picture.jpg" };
  }
  if (url.protocol !== "https:") return { ok: false, error: "The web address must start with https://" };
  if (url.username !== "" || url.password !== "") return { ok: false, error: "The web address can't contain a username or password." };
  if (!url.hostname.includes(".")) return { ok: false, error: "The web address needs a real domain name, like example.com." };
  return { ok: true, value: url.toString() };
}

export function checkAltText(raw: string): Checked<string> {
  const text = raw.trim().replace(/\s+/g, " ");
  if (text.length > MAX_ALT_LENGTH) return { ok: false, error: `The description can be at most ${MAX_ALT_LENGTH} characters.` };
  return { ok: true, value: text };
}

/** Looks at the first bytes of a file, because the file name and the type the browser reports can be anything. */
export function sniffImageType(bytes: Uint8Array): ImageMimeType | null {
  const startsWith = (signature: number[], offset = 0) =>
    bytes.length >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWith([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) return "image/gif";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/** Keeps only safe characters and makes sure the extension matches what the file really is. */
export function safeFileName(original: string, type: ImageMimeType): string {
  const base = original
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_FILE_NAME_LENGTH);
  return `${base === "" ? "picture" : base}.${EXTENSIONS[type]}`;
}

/** "3.4 MB", "820 KB" */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}
