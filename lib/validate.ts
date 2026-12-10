// Checks for everything that crosses a trust boundary: uploaded files, request bodies and Claude's JSON reply.
// Pure functions with no imports, so the browser can reuse them and tests/ can run them with node --test.

// Claude accepts these image formats. Vercel caps a request body at 4.5 MB, so stay under it.
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const EXT: Record<ImageType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp" };

// The real format from the file's first bytes: the browser-sent Content-Type is the client's word, not proof.
export function sniffImageType(b: Uint8Array): ImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

export function checkUpload(bytes: Uint8Array): { ok: true; type: ImageType; ext: string } | { ok: false; error: string } {
  if (bytes.length === 0) return { ok: false, error: "The file is empty" };
  if (bytes.length > MAX_UPLOAD_BYTES) return { ok: false, error: "Receipt photos must be 4 MB or smaller" };
  const type = sniffImageType(bytes);
  if (!type) return { ok: false, error: "Upload a JPEG, PNG, WebP or GIF image" };
  return { ok: true, type, ext: EXT[type] };
}

// A real calendar date in YYYY-MM-DD ("2026-02-30" is rejected).
export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

// A money amount: a finite number from 0 up to what numeric(12,2) holds.
export function isAmount(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e10;
}

// An ISO 4217 code Intl knows, upper-cased; null for anything else ("$", "pesos").
export function currencyCode(c: unknown): string | null {
  if (typeof c !== "string" || !/^[A-Za-z]{3}$/.test(c.trim())) return null;
  const code = c.trim().toUpperCase();
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency: code });
    return code;
  } catch {
    return null;
  }
}

export type ExtractedReceipt = {
  merchant: string; // "" when unreadable
  date: string; // YYYY-MM-DD, "" when unreadable
  total: number | null;
  currency: string;
  category: string;
  items: { name: string; price: number }[];
};

// Turns Claude's reply into a well-formed receipt. Throws when there is no JSON object; a single field that is
// missing or malformed is blanked (the review screen asks the user to fill it in) instead of failing the upload.
export function parseExtraction(text: string, categories: string[]): ExtractedReceipt {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Claude did not return JSON for this receipt");
  const raw = JSON.parse(match[0]);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Claude did not return a JSON object");
  // "1,234.50" or "$12.00" -> number; anything else is left for isAmount to reject.
  const num = (v: unknown) => {
    if (typeof v !== "string") return v;
    const digits = v.replace(/[^\d.-]/g, "");
    return /\d/.test(digits) ? Number(digits) : NaN;
  };
  const total = num(raw.total);
  const items = Array.isArray(raw.items) ? raw.items : [];
  return {
    merchant: typeof raw.merchant === "string" ? raw.merchant.trim().slice(0, 200) : "",
    date: isIsoDate(raw.date) ? raw.date : "",
    total: isAmount(total) ? total : null,
    currency: currencyCode(raw.currency) ?? "USD",
    category: categories.includes(raw.category) ? raw.category : "Other",
    items: items
      .map((it: any) => ({ name: typeof it?.name === "string" ? it.name.trim().slice(0, 200) : "", price: num(it?.price) }))
      .filter((it: { name: string; price: unknown }): it is { name: string; price: number } => it.name !== "" && isAmount(it.price))
      .slice(0, 100),
  };
}
