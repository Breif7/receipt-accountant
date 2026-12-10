import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { extractReceipt } from "@/lib/claude";
import { confidentGuess, train } from "@/lib/merchant-classifier";
import { checkUpload, MAX_UPLOAD_BYTES } from "@/lib/validate";

// Accepts a multipart upload, stores the image in Supabase Storage, extracts it with Claude,
// and saves a pending receipt row the user confirms on the next screen.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Refuse oversized bodies before reading them into memory; the byte check below is the real limit.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "Receipt photos must be 4 MB or smaller" }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const check = checkUpload(buffer);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  // Our own name, never the client's file name: it could hold "../" or odd characters.
  const path = `${user.id}/${crypto.randomUUID()}.${check.ext}`;

  const { error: uploadError } = await supabase.storage
    .from("receipts")
    .upload(path, buffer, { contentType: check.type });
  if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 });

  // A failed read still saves the receipt: the review screen lets the user type the fields in.
  let extraction;
  try {
    extraction = await extractReceipt(buffer.toString("base64"), check.type);
  } catch (e) {
    console.error("Receipt extraction failed", e);
    extraction = null;
  }

  // Your own confirmed history beats Claude's generic guess when it is confident (see lib/merchant-classifier.ts).
  if (extraction?.merchant) {
    const { data: past } = await supabase
      .from("transactions")
      .select("merchant, categories(name)")
      .eq("user_id", user.id)
      .eq("type", "expense")
      .not("merchant", "is", null)
      .not("category_id", "is", null)
      .order("date", { ascending: false })
      .limit(2000);
    const examples = (past ?? [])
      .map((t: any) => ({ merchant: t.merchant as string, category: t.categories?.name as string }))
      .filter((e) => e.merchant && e.category);
    const guess = confidentGuess(train(examples), extraction.merchant);
    if (guess && guess.category !== extraction.category) {
      extraction = { ...extraction, claude_category: extraction.category, category: guess.category,
                     category_source: "history" };
    }
  }

  const { data: receipt, error: insertError } = await supabase
    .from("receipts")
    .insert({
      user_id: user.id,
      image_path: path,
      raw_extraction: extraction,
      status: "pending",
    })
    .select()
    .single();
  if (insertError) {
    await supabase.storage.from("receipts").remove([path]); // no orphaned image without a receipt row
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  return NextResponse.json({ receipt });
}
