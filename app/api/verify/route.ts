import { NextResponse } from "next/server";
import { verifyHabits } from "@habitproof/core";
import {
  allowRequest,
  assertOptionalPublicUrl,
  clientKey,
  readNetwork,
  readOptionalString,
} from "@/lib/request-guard";
import { demoHabits, demoTransactions } from "@/lib/demo";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!allowRequest(clientKey(request))) {
    return NextResponse.json({ error: "Too many verification requests. Try again in a minute." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Request body must be a JSON object." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;

  try {
    if (input.demo === true) {
      const result = await verifyHabits({
        habitsJson: demoHabits,
        transactions: demoTransactions,
        url: "https://example.com/habitproof/lina/habits.json",
        network: "testnet4",
      });
      return NextResponse.json({ demo: true, result });
    }

    const url = readOptionalString(input.url, 500);
    const address = readOptionalString(input.address, 120);
    const customEsploraUrl = readOptionalString(input.customEsploraUrl, 300);
    const network = readNetwork(input.network);

    if (!url && !address) {
      return NextResponse.json({ error: "Provide a habits.json URL or a Bitcoin address." }, { status: 400 });
    }

    await assertOptionalPublicUrl(url, "habits.json URL");
    await assertOptionalPublicUrl(customEsploraUrl, "Esplora URL");

    const result = await verifyHabits({
      url,
      address,
      network,
      customEsploraUrl,
    });

    return NextResponse.json({ demo: false, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Verification failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
