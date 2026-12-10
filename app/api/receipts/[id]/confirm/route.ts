import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currencyCode, isAmount, isIsoDate } from "@/lib/validate";

// Saves the (possibly edited) extraction as a real transaction and marks the receipt confirmed.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const { merchant, date, total, currency, category_id } = body ?? {};
  if (!isIsoDate(date) || !isAmount(total)) {
    return NextResponse.json({ error: "A valid date and a total of 0 or more are required" }, { status: 400 });
  }
  const code = currency ? currencyCode(currency) : "USD";
  if (!code) return NextResponse.json({ error: "Currency must be a 3-letter code like USD" }, { status: 400 });

  // Claim the receipt first (pending -> confirmed) so a double click or a replay can't save it twice.
  const { data: claimed, error: claimError } = await supabase
    .from("receipts")
    .update({ status: "confirmed" })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .select("id");
  if (claimError) return NextResponse.json({ error: claimError.message }, { status: 500 });
  if (!claimed?.length) {
    return NextResponse.json({ error: "Receipt not found or already confirmed" }, { status: 409 });
  }

  const { error: txError } = await supabase.from("transactions").insert({
    user_id: user.id,
    type: "expense",
    amount: total,
    currency: code,
    date,
    merchant: typeof merchant === "string" && merchant.trim() ? merchant.trim() : null,
    category_id: category_id ?? null,
    receipt_id: id,
  });
  if (txError) {
    await supabase.from("receipts").update({ status: "pending" }).eq("id", id).eq("user_id", user.id);
    return NextResponse.json({ error: txError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
