import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateReport } from "@/lib/reports";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { month } = (await req.json().catch(() => null)) ?? {}; // "YYYY-MM-01"
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month)) {
    return NextResponse.json({ error: "month must be the first day of a month, YYYY-MM-01" }, { status: 400 });
  }

  try {
    const report = await generateReport(supabase, user.id, month);
    return NextResponse.json({ report });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
