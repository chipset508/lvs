// Gold prices from banggia.doji.vn, stored in the gold_prices table and shown as charts on the list page.

export const GOLD_PRODUCTS = [
  {
    key: "ring_9999",
    label: "Vàng nhẫn 9999",
    source: "NHẪN TRÒN 9999 HƯNG THỊNH VƯỢNG",
  },
  {
    key: "sjc_bar",
    label: "Vàng miếng SJC",
    source: "VÀNG MIẾNG SJC",
  },
] as const;

// Days of checks shown on the chart.
export const GOLD_CHART_DAYS = 7;

// Doji's table is in thousands of VND per chỉ (one tenth of a lượng). Stored values are VND per chỉ.
const SOURCE_UNIT = "Nghìn VND/chỉ";

export interface GoldQuote {
  product: string;
  buy: number;
  sell: number;
}

// The gold table as read from the page: text only, before parsing.
export interface RawGoldTable {
  unit: string;
  rows: { product: string; buy: string; sell: string }[];
}

// Turns the page's table into one quote per tracked product. Throws if the unit or a row is not as expected,
// so a site change never writes wrong numbers.
export function parseGoldTable(table: RawGoldTable | null): GoldQuote[] {
  if (!table) throw new Error("Gold table not found on the page");
  if (!clean(table.unit).includes(clean(SOURCE_UNIT))) {
    throw new Error(`Unexpected price unit: ${table.unit}`);
  }
  return GOLD_PRODUCTS.map((product) => {
    const row = table.rows.find(
      (candidate) => clean(candidate.product) === clean(product.source),
    );
    if (!row) throw new Error(`Product row not found: ${product.source}`);
    return {
      product: product.key,
      buy: toVndPerChi(row.buy),
      sell: toVndPerChi(row.sell),
    };
  });
}

function toVndPerChi(text: string): number {
  const thousands = Number(text.replace(/,/g, ""));
  if (!Number.isFinite(thousands) || thousands <= 0) {
    throw new Error(`Unreadable price: ${text}`);
  }
  return Math.round(thousands * 1000);
}

// Matches text from the page regardless of case, spacing or Unicode form.
function clean(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim().toUpperCase();
}

// 07:00 to 19:00 in Vietnam (UTC+7) is 00:00 to 12:00 UTC.
export function isGoldHour(utcHour: number): boolean {
  return utcHour >= 0 && utcHour <= 12;
}

export interface GoldRow {
  product: string;
  buy: number;
  sell: number;
  checked_at: string;
}

// One day of the Doji year history (the last check of that Vietnam day).
export interface GoldDay {
  day: string;
  buy: number;
  sell: number;
}

// Daily history, oldest first. Read from gold_daily, which is small (about 212 rows).
export async function loadGoldDaily(db: D1Database): Promise<GoldDay[]> {
  const { results } = await db
    .prepare("SELECT day, buy, sell FROM gold_daily ORDER BY day ASC")
    .all<GoldDay>();
  return results;
}

// Rows checked at or after `since` (an ISO timestamp), oldest first.
export async function loadGoldHistory(
  db: D1Database,
  since: string,
): Promise<GoldRow[]> {
  const { results } = await db
    .prepare(
      "SELECT product, buy, sell, checked_at FROM gold_prices WHERE checked_at >= ? ORDER BY checked_at ASC, id ASC",
    )
    .bind(since)
    .all<GoldRow>();
  return results;
}

// Writes one check's quotes together. D1 applies the batch as one transaction.
export async function saveGoldQuotes(
  db: D1Database,
  quotes: GoldQuote[],
  checkedAt: string,
): Promise<void> {
  await db.batch(
    quotes.map((quote) =>
      db
        .prepare(
          "INSERT INTO gold_prices (product, buy, sell, checked_at) VALUES (?, ?, ?, ?)",
        )
        .bind(quote.product, quote.buy, quote.sell, checkedAt),
    ),
  );
}
