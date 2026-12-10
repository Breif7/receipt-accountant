import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currencyCode, isAmount, isIsoDate } from "@/lib/validate";

// Manual income/expense entries (not from a receipt).
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const { type, amount, date, merchant, category_id, currency } = body ?? {};
  if (!["income", "expense"].includes(type) || !isAmount(amount) || !isIsoDate(date)) {
    return NextResponse.json({ error: "type, a valid date and an amount of 0 or more are required" }, { status: 400 });
  }
  const code = currency ? currencyCode(currency) : "USD";
  if (!code) return NextResponse.json({ error: "Currency must be a 3-letter code like USD" }, { status: 400 });

  const { error } = await supabase.from("transactions").insert({
    user_id: user.id,
    type,
    amount,
    date,
    merchant: typeof merchant === "string" && merchant.trim() ? merchant.trim() : null,
    category_id: category_id || null,
    currency: code,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
