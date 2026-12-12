// Reads the Doji gold table in a headless browser (Cloudflare Browser Run).
// The page fetches and decrypts its own data, so the table is read only after it has rendered.
import puppeteer from "@cloudflare/puppeteer";
import { parseGoldTable, type GoldQuote, type RawGoldTable } from "./gold";

const GOLD_PAGE_URL = "https://banggia.doji.vn/gold-price";
// The table rendered about 35 seconds after the page loaded in testing. Stay under the 60-second browser timeout.
const RENDER_TIMEOUT_MS = 45_000;

// These run inside the page, so they are kept as strings. The page's own text is never executed.
const READ_TABLE = `(() => {
  const block = [...document.querySelectorAll('.price-block')]
    .find((b) => /BẢNG GIÁ VÀNG DOJI/i.test(b.querySelector('.block-heading')?.textContent || ''));
  if (!block) return null;
  return {
    unit: block.querySelector('.block-unit')?.textContent?.trim() ?? '',
    rows: [...block.querySelectorAll('tbody tr')].map((tr) => ({
      product: tr.querySelector('.td-product')?.textContent?.trim() ?? '',
      buy: tr.querySelector('.td-buy')?.textContent?.trim() ?? '',
      sell: tr.querySelector('.td-sell')?.textContent?.trim() ?? '',
    })),
  };
})()`;

const TABLE_RENDERED = `(() => {
  const table = ${READ_TABLE};
  return table !== null && table.rows.some((row) => /\\d/.test(row.buy));
})()`;

export async function fetchGoldQuotes(
  browserBinding: Fetcher,
): Promise<GoldQuote[]> {
  const browser = await puppeteer.launch(browserBinding);
  try {
    const page = await browser.newPage();
    await page.goto(GOLD_PAGE_URL, {
      waitUntil: "domcontentloaded",
      timeout: RENDER_TIMEOUT_MS,
    });
    await page.waitForFunction(TABLE_RENDERED, {
      timeout: RENDER_TIMEOUT_MS,
      polling: 500,
    });
    const table = (await page.evaluate(READ_TABLE)) as RawGoldTable | null;
    return parseGoldTable(table);
  } finally {
    await browser.close();
  }
}
