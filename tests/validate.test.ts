// Run with: npm test. Synthetic bytes and receipts only.
import assert from "node:assert/strict";
import { test } from "node:test";

import { checkUpload, currencyCode, isAmount, isIsoDate, MAX_UPLOAD_BYTES, parseExtraction } from "../lib/validate.ts";

const bytes = (...head: number[]) => new Uint8Array([...head, 0, 0, 0, 0, 0, 0, 0, 0]);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

test("upload: the file's own bytes decide its type, not its name or Content-Type", () => {
  assert.deepEqual(checkUpload(bytes(0xff, 0xd8, 0xff, 0xe0)), { ok: true, type: "image/jpeg", ext: "jpg" });
  assert.equal(checkUpload(bytes(0x89, ...ascii("PNG"))).ok, true);
  assert.equal(checkUpload(bytes(...ascii("GIF89a"))).ok, true);
  assert.equal(checkUpload(bytes(...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WEBP"))).ok, true);
  assert.equal(checkUpload(bytes(...ascii("%PDF-1.7"))).ok, false);
  assert.equal(checkUpload(bytes(...ascii("<svg onload=alert(1)>"))).ok, false);
  assert.equal(checkUpload(new Uint8Array()).ok, false);
  const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
  big.set([0xff, 0xd8, 0xff]);
  assert.equal(checkUpload(big).ok, false);
});

test("field checks", () => {
  assert.ok(isIsoDate("2026-02-28"));
  for (const d of ["2026-02-30", "2026-13-01", "28/02/2026", "", null]) assert.ok(!isIsoDate(d), String(d));
  assert.ok(isAmount(0) && isAmount(12.5));
  for (const n of [-1, NaN, Infinity, "12", 1e10]) assert.ok(!isAmount(n), String(n));
  assert.equal(currencyCode(" mxn "), "MXN");
  for (const c of ["$", "pesos", "", 5]) assert.equal(currencyCode(c), null);
});

test("Claude's reply: fenced JSON is read and fields are normalized", () => {
  const text = 'Here it is:\n```json\n{"merchant":" Corner Bakery ","date":"2026-03-04","total":"$1,234.50","currency":"eur",' +
    '"category":"Food","items":[{"name":"Bread","price":2.5},{"name":"","price":1},{"name":"Tip","price":"n/a"}]}\n```';
  assert.deepEqual(parseExtraction(text, ["Food", "Other"]), {
    merchant: "Corner Bakery", date: "2026-03-04", total: 1234.5, currency: "EUR", category: "Food",
    items: [{ name: "Bread", price: 2.5 }],
  });
});

test("Claude's reply: bad fields are blanked, not trusted", () => {
  const r = parseExtraction('{"merchant":42,"date":"yesterday","total":-3,"currency":"$","category":"Crypto","items":"none"}', ["Food", "Other"]);
  assert.deepEqual(r, { merchant: "", date: "", total: null, currency: "USD", category: "Other", items: [] });
  assert.throws(() => parseExtraction("Sorry, I can't read this receipt.", ["Other"]));
  assert.throws(() => parseExtraction("{not json}", ["Other"]));
});
