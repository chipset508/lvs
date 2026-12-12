// HTML for the tracker pages. Everything from the database goes through escapeHtml.
import {
  GOLD_CHART_DAYS,
  GOLD_PRODUCTS,
  type GoldRow,
} from "./gold";
import { CHART_SCRIPT } from "./chart-client";

// Times are shown in this timezone; the tracker is for personal use in Vietnam.
const DISPLAY_TIME_ZONE = "Asia/Ho_Chi_Minh";

// Per-product alert addresses are hidden until a domain is verified in Resend. Until then Resend
// only delivers to the account's own address, so every alert goes to the default address.
export const PER_PRODUCT_ALERT_EMAIL = false;

export interface ProductView {
  id: number;
  url: string;
  name: string | null;
  currency: string | null;
  last_price: number | null;
  last_checked_at: string | null;
  last_error: string | null;
  target_price: number | null;
  alerted_at: string | null;
  notify_email: string | null;
  image_url: string | null;
}

export interface HistoryView {
  price: number;
  currency: string;
  checked_at: string;
}

export function renderList(
  notice: string | null,
  products: ProductView[],
  gold: GoldRow[],
): string {
  const cards =
    products.length === 0
      ? '<p class="muted">Nothing tracked yet.</p>'
      : products.map(renderCard).join("");

  return layout(
    notice,
    `${renderGoldSection(gold)}
<form class="add" method="post" action="/products">
  <input type="url" name="url" placeholder="Paste a product link" required>
  ${PER_PRODUCT_ALERT_EMAIL ? '<input type="email" name="email" placeholder="Alert email (optional)">' : ""}
  <button type="submit">Track</button>
</form>
${cards}${CHART_SCRIPT}`,
  );
}

// One card per gold product. Each card has a buy and a sell line on one shared price axis.
function renderGoldSection(rows: GoldRow[]): string {
  const cards = GOLD_PRODUCTS.map((product) =>
    renderGoldCard(
      product.label,
      rows.filter((row) => row.product === product.key),
    ),
  ).join("");

  return `<section class="gold">
  <h2>Gold prices</h2>
  <p class="muted">From banggia.doji.vn. Prices are VND per chỉ (one tenth of a lượng). Checked every hour from 07:00 to 19:00, Vietnam time. Showing the last ${GOLD_CHART_DAYS} days.</p>
  ${cards}
</section>`;
}

function renderGoldCard(label: string, rows: GoldRow[]): string {
  const title = `<h3>${escapeHtml(label)}</h3>`;
  if (rows.length === 0) {
    return `<article class="card gold-card">${title}<p class="muted">No prices recorded yet.</p></article>`;
  }

  const latest = rows[rows.length - 1];
  const buy = rows.map((row) => toPoint(row.checked_at, row.buy));
  const sell = rows.map((row) => toPoint(row.checked_at, row.sell));
  // Newest first in the table, so the latest check is at the top.
  const tableRows = rows
    .slice()
    .reverse()
    .map(
      (row) =>
        `<tr><td>${formatDate(row.checked_at)}</td><td>${formatPrice(row.buy, "VND")}</td><td>${formatPrice(row.sell, "VND")}</td></tr>`,
    )
    .join("");

  return `<article class="card gold-card">
  ${title}
  <div class="latest">
    <span>Giá mua <strong>${formatPrice(latest.buy, "VND")}</strong></span>
    <span>Giá bán <strong>${formatPrice(latest.sell, "VND")}</strong></span>
    <span class="muted">${formatDate(latest.checked_at)}</span>
  </div>
  <div class="legend"><span><i class="key buy"></i>Giá mua</span><span><i class="key sell"></i>Giá bán</span></div>
  ${renderChart(buy, sell, HOURLY_CHART, label)}
  <details>
    <summary>Table</summary>
    <table class="gold-table">
      <thead><tr><th>Checked</th><th>Giá mua</th><th>Giá bán</th></tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
  </details>
</article>`;
}

interface ChartPoint {
  t: number;
  v: number;
  at: string;
}

function toPoint(at: string, value: number): ChartPoint {
  return { t: Date.parse(at), v: value, at };
}

// How a chart is drawn. Hourly checks join points up to 90 minutes apart; Doji's daily history up to 36 hours.
interface ChartMode {
  // Points further apart than this are not joined, so a missing point shows as a gap.
  maxGapMs: number;
  // Daily history: tooltips and axis labels use dates and months, not times.
  daily: boolean;
}

const HOURLY_CHART: ChartMode = { maxGapMs: 90 * 60 * 1000, daily: false };

const DATE_ONLY = new Intl.DateTimeFormat("en-GB", {
  timeZone: DISPLAY_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

// Interactive chart: hover, zoom and pan (see chart-client.ts). The series go to the script as JSON.
function renderChart(
  buy: ChartPoint[],
  sell: ChartPoint[],
  mode: ChartMode,
  label: string,
): string {
  const payload = {
    daily: mode.daily,
    maxGapMs: mode.maxGapMs,
    buy: buy.map((p) => [p.t, p.v]),
    sell: sell.map((p) => [p.t, p.v]),
  };
  return `<div class="chart">
  <div class="chart-tools">
    <span class="muted">Hover for prices. Scroll or use + and − to zoom, drag to pan.</span>
    <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
    <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
    <button type="button" data-zoom="reset">Reset</button>
  </div>
  <div class="chart-box">
    <canvas role="img" aria-label="${escapeHtml(`${label}, buy and sell prices`)}" data-series="${escapeHtml(JSON.stringify(payload))}"></canvas>
  </div>
</div>`;
}

export function renderDetail(
  notice: string | null,
  product: ProductView,
  history: HistoryView[],
): string {
  // History is stored oldest-first. Each event is compared with the one before it,
  // then the list is reversed so the newest event is on top.
  const timeline =
    history.length === 0
      ? '<p class="muted">No price recorded yet.</p>'
      : `<ol class="timeline">${history
          .map((row, index) => renderEvent(row, history[index - 1]))
          .reverse()
          .join("")}</ol>`;

  return layout(
    notice,
    `<p class="back"><a href="/">← All products</a></p>
<h1>${escapeHtml(productTitle(product))}</h1>
<section class="card">
  ${productImage(product, "hero")}
  <div class="price">${priceText(product)}</div>
  <div class="muted">${checkedText(product)}${errorText(product)}</div>
  <p><a href="${escapeHtml(product.url)}" target="_blank" rel="noopener">Open product page ↗</a></p>
</section>
<section class="card">
  <h2>Alerts</h2>
  <p>${targetStatusText(product)}</p>
  <form class="alerts" method="post" action="/products/${product.id}/alerts">
    <label>
      <span>Target price${product.currency ? ` (${escapeHtml(product.currency)})` : ""}</span>
      <input type="number" name="target" min="0" step="any" inputmode="decimal" placeholder="e.g. 300000" value="${product.target_price ?? ""}">
    </label>
    ${
      PER_PRODUCT_ALERT_EMAIL
        ? `<label>
      <span>Send alerts to</span>
      <input type="email" name="email" placeholder="Default address" value="${escapeHtml(product.notify_email ?? "")}">
    </label>`
        : ""
    }
    <button type="submit">Save</button>
  </form>
  <p class="muted">Empty the target to clear it. You get one email each time the price drops below the target. Changing the target starts a new cycle and checks the price now.</p>
</section>
<section class="card">
  <h2>Price timeline</h2>
  ${timeline}
</section>
<form method="post" action="/products/${product.id}/delete" onsubmit="return confirm('Stop tracking this product?')">
  <button class="danger" type="submit">Remove product</button>
</form>`,
  );
}

function layout(notice: string | null, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Price Tracker</title>
<style>
  :root { color-scheme: light dark; --muted: #6b7280; --border: #d1d5db; --down: #15803d; --up: #b91c1c; }
  body { margin: 0; font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 16px; }
  .site { font-weight: 700; margin: 8px 0 16px; }
  .site a, .back a { color: inherit; }
  h1 { font-size: 1.4rem; margin: 8px 0 12px; overflow-wrap: anywhere; }
  h2 { font-size: 1.05rem; margin: 0 0 8px; }
  .muted { color: var(--muted); font-size: 0.9rem; }
  .notice { padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; }
  .add { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 12px 0; }
  .add input { flex: 1 1 200px; min-width: 0; padding: 8px; font: inherit; }
  .add input[type="url"] { flex-basis: 100%; }
  .alerts { display: grid; gap: 12px; margin: 12px 0; }
  .alerts label { display: grid; gap: 4px; }
  .alerts label span { font-size: 0.9rem; color: var(--muted); }
  .alerts input { padding: 8px; font: inherit; }
  .alerts button { justify-self: start; }
  button { font: inherit; padding: 8px 14px; cursor: pointer; }
  .product, .card { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; }
  .product header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
  .product header > div { flex: 1; min-width: 0; }
  .thumb { flex: none; width: 72px; height: 72px; object-fit: contain; border: 1px solid var(--border); border-radius: 8px; }
  .hero { display: block; width: 100%; max-width: 240px; height: auto; margin-bottom: 8px; border: 1px solid var(--border); border-radius: 8px; }
  .product a { font-weight: 600; color: inherit; overflow-wrap: anywhere; }
  .price { font-size: 1.3rem; font-weight: 700; margin: 2px 0; }
  .error, .up { color: var(--up); }
  .down { color: var(--down); }
  .danger { color: var(--up); background: none; border: 1px solid currentColor; border-radius: 6px; }
  .timeline { list-style: none; margin: 0; padding: 0 0 0 18px; border-left: 2px solid var(--border); }
  .timeline li { position: relative; padding: 4px 0 14px; }
  .timeline li::before { content: ""; position: absolute; left: -24px; top: 8px; width: 10px; height: 10px; border-radius: 50%; background: var(--muted); }
  .timeline .price { font-size: 1.05rem; }
  :root { --chart-surface: #ffffff; --chart-muted: #666666; --chart-grid: #e7e7e7; --chart-axis: #c2c2c2; --series-buy: #257de0; --series-sell: #f47230; }
  @media (prefers-color-scheme: dark) { :root { --chart-surface: #191919; --chart-muted: #9c9c9c; --chart-grid: #303030; --chart-axis: #474747; --series-buy: #338ced; --series-sell: #e76624; } }
  .gold { margin-top: 24px; }
  .gold h2 { margin: 0 0 4px; }
  .gold-card { background: var(--chart-surface); }
  .gold-card h3 { font-size: 1rem; margin: 0 0 6px; }
  .latest { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 4px 0 8px; }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 0.9rem; color: var(--muted); }
  .key { display: inline-block; width: 16px; height: 2px; margin-right: 6px; vertical-align: middle; }
  .key.buy { background: var(--series-buy); }
  .key.sell { background: var(--series-sell); }
  .chart { margin-top: 4px; }
  .chart-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 0.85rem; }
  .chart-tools button { padding: 2px 10px; }
  .chart-box { position: relative; height: 260px; margin-top: 4px; }
  .gold details { margin-top: 8px; }
  .gold summary { cursor: pointer; color: var(--muted); font-size: 0.9rem; }
  .gold-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; font-variant-numeric: tabular-nums; margin-top: 6px; }
  .gold-table th, .gold-table td { text-align: right; padding: 4px 6px; border-bottom: 1px solid var(--border); }
  .gold-table th:first-child, .gold-table td:first-child { text-align: left; }
</style>
</head>
<body>
<main>
<p class="site"><a href="/">Price Tracker</a></p>
${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ""}
${body}
</main>
</body>
</html>`;
}

function renderCard(product: ProductView): string {
  const target =
    product.target_price === null
      ? ""
      : `<div class="muted">Target ${money(product.target_price, product.currency)}</div>`;

  return `<section class="product">
  <header>
    ${productImage(product, "thumb")}
    <div>
      <a href="/products/${product.id}">${escapeHtml(productTitle(product))}</a>
      <div class="price">${priceText(product)}</div>
      <div class="muted">${checkedText(product)}${errorText(product)}</div>
      ${target}
    </div>
    <form method="post" action="/products/${product.id}/delete" onsubmit="return confirm('Stop tracking this product?')">
      <button class="danger" type="submit">Remove</button>
    </form>
  </header>
</section>
`;
}

function renderEvent(
  row: HistoryView,
  previous: HistoryView | undefined,
): string {
  const change = previous
    ? formatChange(row.price, previous.price, row.currency)
    : '<span class="muted">First price recorded</span>';
  return `<li><div class="muted">${formatDate(row.checked_at)}</div><div class="price">${formatPrice(row.price, row.currency)}</div><div>${change}</div></li>`;
}

// The first price becomes the target, this far below it, unless a target is already set.
export const SUGGESTED_DROP = 0.15;

export function suggestedTargetPrice(price: number): number {
  return Math.round(price * (1 - SUGGESTED_DROP) * 100) / 100;
}

function targetStatusText(product: ProductView): string {
  if (product.target_price === null) return "No target set.";

  const target = money(product.target_price, product.currency);
  if (product.last_price === null) {
    return `Target ${target}. Waiting for the first price check.`;
  }
  if (product.last_price >= product.target_price) {
    return `Target ${target}. The price is above it, so you will be emailed when it drops below.`;
  }
  if (product.alerted_at) {
    return `Target ${target}. The price is below it. Alert email sent ${formatDate(product.alerted_at)}.`;
  }
  return `Target ${target}. The price is below it, but the alert email has not been sent yet. It will be retried on the next check.`;
}

function productTitle(product: ProductView): string {
  return product.name ?? product.url;
}

// image_url is stored only as an http or https URL (see resolveImage in extract.ts).
function productImage(product: ProductView, className: string): string {
  if (!product.image_url) return "";
  return `<img class="${className}" src="${escapeHtml(product.image_url)}" alt="${escapeHtml(productTitle(product))}" loading="lazy" referrerpolicy="no-referrer">`;
}

function priceText(product: ProductView): string {
  return product.last_price === null || product.currency === null
    ? "No price yet"
    : formatPrice(product.last_price, product.currency);
}

function checkedText(product: ProductView): string {
  return product.last_checked_at
    ? `Checked ${formatDate(product.last_checked_at)}`
    : "Not checked yet";
}

function errorText(product: ProductView): string {
  return product.last_error
    ? ` · <span class="error">${escapeHtml(product.last_error)}</span>`
    : "";
}

function money(amount: number, currency: string | null): string {
  return currency
    ? formatPrice(amount, currency)
    : amount.toLocaleString("en-US");
}

function formatChange(
  price: number,
  previous: number,
  currency: string,
): string {
  const diff = price - previous;
  if (diff === 0) return "—";
  const percent = Math.abs((diff / previous) * 100).toFixed(1);
  const arrow = diff > 0 ? "▲" : "▼";
  const sign = diff > 0 ? "+" : "−";
  const className = diff > 0 ? "up" : "down";
  return `<span class="${className}">${arrow} ${sign}${formatPrice(Math.abs(diff), currency)} (${sign}${percent}%)</span>`;
}

export function formatPrice(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: DISPLAY_TIME_ZONE,
  }).format(new Date(iso));
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}
