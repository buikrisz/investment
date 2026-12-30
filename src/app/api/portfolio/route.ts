import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";

type PortfolioPayload = { profiles: string[]; holdings: unknown[] };

async function portfolioCollection() {
  const client = await clientPromise;
  const database = client.db("investment");
  return database.collection<PortfolioPayload>("portfolios");
}

export async function GET() {
  try {
    const collection = await portfolioCollection();
    const document = await collection.findOne({ _id: "default" } as never);
    return NextResponse.json({ portfolio: document ? { profiles: document.profiles, holdings: document.holdings } : null });
  } catch (error) {
    console.error("Portfolio load failed:", error);
    return NextResponse.json({ error: "Nem sikerült betölteni a portfóliót." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json() as Partial<PortfolioPayload>;
    if (!Array.isArray(body.profiles) || !body.profiles.every((profile) => typeof profile === "string") || !Array.isArray(body.holdings)) {
      return NextResponse.json({ error: "Érvénytelen portfólióadat." }, { status: 400 });
    }
    const collection = await portfolioCollection();
    await collection.updateOne(
      { _id: "default" } as never,
      { $set: { profiles: body.profiles, holdings: body.holdings, updatedAt: new Date() } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Portfolio save failed:", error);
    return NextResponse.json({ error: "Nem sikerült elmenteni a portfóliót." }, { status: 503 });
  }
}
