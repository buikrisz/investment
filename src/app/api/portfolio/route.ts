import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";

type PortfolioPayload = { profiles: string[]; holdings: unknown[] };
type RecurringHolding = {
  id: string;
  profile: string;
  name: string;
  ticker: string;
  kind: string;
  boughtAt: string;
  quantity: number;
  buyPrice: number;
  currentPrice: number;
  status: "active" | "closed";
  maturity?: string;
  recurringAmount?: number;
  recurringStartDate?: string;
  recurringEndDate?: string;
  [key: string]: unknown;
};

function dateForMonth(startDate: string, offset: number) {
  const [startYear, startMonth, startDay] = startDate.split("-").map(Number);
  const absoluteMonth = startYear * 12 + startMonth - 1 + offset;
  const year = Math.floor(absoluteMonth / 12);
  const month = absoluteMonth % 12;
  const day = Math.min(startDay, new Date(year, month + 1, 0).getDate());
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function dueContributions(holdings: RecurringHolding[]) {
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const existingIds = new Set(holdings.map((holding) => holding.id));
  const additions: RecurringHolding[] = [];
  for (const holding of holdings) {
    if (holding.status !== "active" || (holding.kind !== "Egyéb" && holding.kind !== "Állampapír") || !holding.recurringStartDate || !Number.isFinite(holding.recurringAmount) || (holding.recurringAmount ?? 0) <= 0 || (holding.kind === "Állampapír" && holding.buyPrice <= 0)) continue;
    const first = new Date(`${holding.recurringStartDate}T12:00:00`);
    if (Number.isNaN(first.getTime())) continue;
    for (let offset = 0; offset < 600; offset += 1) {
      const dueDate = dateForMonth(holding.recurringStartDate, offset);
      if (dueDate > todayKey || (holding.recurringEndDate && dueDate > holding.recurringEndDate) || (holding.maturity && dueDate >= holding.maturity)) break;
      if (dueDate < holding.boughtAt) continue;
      const id = `recurring:${holding.id}:${dueDate}`;
      if (existingIds.has(id)) continue;
      const amount = holding.recurringAmount!;
      const { recurringAmount: _amount, recurringStartDate: _start, recurringEndDate: _end, ...base } = holding;
      additions.push({
        ...base,
        id,
        boughtAt: dueDate,
        quantity: holding.kind === "Állampapír" ? amount / holding.buyPrice : amount,
        buyPrice: holding.kind === "Állampapír" ? holding.buyPrice : 1,
        currentPrice: holding.kind === "Állampapír" ? holding.currentPrice : 1,
        status: "active",
      });
    }
  }
  return additions;
}

async function portfolioCollection() {
  const client = await clientPromise;
  const database = client.db("investment");
  return database.collection<PortfolioPayload>("portfolios");
}

export async function GET() {
  try {
    const collection = await portfolioCollection();
    let document = await collection.findOne({ _id: "default" } as never);
    if (document) {
      const additions = dueContributions(document.holdings as RecurringHolding[]);
      if (additions.length > 0) {
        await collection.updateOne({ _id: "default" } as never, { $addToSet: { holdings: { $each: additions } }, $set: { updatedAt: new Date() } });
        document = await collection.findOne({ _id: "default" } as never);
      }
    }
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
