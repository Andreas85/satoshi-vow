import { NextResponse } from "next/server";
import { verifyHabits } from "@habitproof/core";
import { demoHabits, demoTransactions, DEMO_URL } from "@/lib/demo";

export const runtime = "nodejs";

export async function GET() {
  const result = await verifyHabits({
    habitsJson: demoHabits,
    transactions: demoTransactions,
    url: DEMO_URL,
    network: "testnet4",
  });
  return NextResponse.json({
    demo: true,
    habitsJson: demoHabits,
    result,
  });
}
