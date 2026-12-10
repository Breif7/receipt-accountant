import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAmount } from "@/lib/validate";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { monthly_budget } = (await req.json().catch(() => null)) ?? {};
  if (monthly_budget !== null && !isAmount(monthly_budget)) {
    return NextResponse.json({ error: "monthly_budget must be a number of 0 or more, or null" }, { status: 400 });
  }
  const { error } = await supabase
    .from("categories")
    .update({ monthly_budget })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
