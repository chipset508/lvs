// HTML for the tracker pages. Everything from the database goes through escapeHtml.
import {
  GOLD_CHART_DAYS,
  GOLD_PRODUCTS,
  type GoldDay,
  type GoldRow,
} from "./gold";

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
  daily: GoldDay[],
): string {
  const cards =
    products.length === 0
      ? '<p class="muted">Nothing tracked yet.</p>'
      : products.map(renderCard).join("");

  return layout(
    notice,
    `${renderGoldSection(gold)}
${renderHistorySection(daily)}
<form class="add" method="post" action="/products">
  <input type="url" name="url" placeholder="Paste a product link" required>
  ${PER_PRODUCT_ALERT_EMAIL ? '<input type="email" name="email" placeholder="Alert email (optional)">' : ""}
  <button type="submit">Track</button>
</form>
${cards}`,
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

// Doji's year history, one point per day. Kept apart from the SJC and ring cards because the product is not confirmed.
function renderHistorySection(days: GoldDay[]): string {
  const heading = `<h2>Doji gold price history</h2>
  <p class="muted">Doji's year chart, one point per day (last check of each Vietnam day). Prices are VND per chỉ. The product is not confirmed, so this series is shown separately.</p>`;
  if (days.length === 0) {
    return `<section class="gold">
  ${heading}
  <p class="muted">No history recorded yet.</p>
</section>`;
  }

  const buy = days.map((d) => toPoint(`${d.day}T12:00:00+07:00`, d.buy));
  const sell = days.map((d) => toPoint(`${d.day}T12:00:00+07:00`, d.sell));
  const latest = days[days.length - 1];
  const tableRows = days
    .slice()
    .reverse()
    .map(
      (d) =>
        `<tr><td>${DATE_ONLY.format(Date.parse(`${d.day}T12:00:00+07:00`))}</td><td>${formatPrice(d.buy, "VND")}</td><td>${formatPrice(d.sell, "VND")}</td></tr>`,
    )
    .join("");

  return `<section class="gold">
  ${heading}
  <article class="card gold-card">
    <h3>Daily close</h3>
    <div class="latest">
      <span>Giá mua <strong>${formatPrice(latest.buy, "VND")}</strong></span>
      <span>Giá bán <strong>${formatPrice(latest.sell, "VND")}</strong></span>
      <span class="muted">${DATE_ONLY.format(Date.parse(`${latest.day}T12:00:00+07:00`))}</span>
    </div>
    <div class="legend"><span><i class="key buy"></i>Giá mua</span><span><i class="key sell"></i>Giá bán</span></div>
    ${renderLineChart("Doji gold price history", buy, sell, DAILY_CHART)}
    <details>
      <summary>Table</summary>
      <table class="gold-table">
        <thead><tr><th>Date</th><th>Giá mua</th><th>Giá bán</th></tr></thead>
        <tbody>${tableRows}</tbody>
      </table>
    </details>
  </article>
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
  ${renderLineChart(label, buy, sell)}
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

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

interface ChartMode {
  // Points further apart than this are not joined, so a missing point shows as a gap.
  maxGapMs: number;
  // Labels sit under the first point of each day (hourly) or each month (daily).
  labelEvery: "day" | "month";
  // Tooltips show date and time (hourly) or the date only (daily).
  tooltip: "datetime" | "date";
  // Used in the chart's accessible name.
  unit: string;
}

const HOURLY_CHART: ChartMode = {
  maxGapMs: 90 * 60 * 1000,
  labelEvery: "day",
  tooltip: "datetime",
  unit: "by hour",
};
const DAILY_CHART: ChartMode = {
  maxGapMs: DAY_MS + 12 * HOUR_MS,
  labelEvery: "month",
  tooltip: "date",
  unit: "by day",
};
// viewBox units. The chart scales to the card width; text is enlarged on phones in the CSS.
const CHART = {
  width: 640,
  height: 260,
  left: 72,
  right: 16,
  top: 12,
  bottom: 36,
};
// Minimum horizontal distance between two x-axis labels, in viewBox units.
// A month is about 64 units on the history chart, so this only drops labels that would collide.
const MIN_LABEL_SPACING = 46;
const COMPACT_AXIS = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const DAY_LABEL = new Intl.DateTimeFormat("en-GB", {
  timeZone: DISPLAY_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
});
const MONTH_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
});
const MONTH_LABEL = new Intl.DateTimeFormat("en-GB", {
  timeZone: DISPLAY_TIME_ZONE,
  month: "short",
  year: "2-digit",
});
const DATE_ONLY = new Intl.DateTimeFormat("en-GB", {
  timeZone: DISPLAY_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

// Inline SVG, no script. Each check has a transparent 24px hover target with a native tooltip.
function renderLineChart(
  label: string,
  buy: ChartPoint[],
  sell: ChartPoint[],
  mode: ChartMode = HOURLY_CHART,
): string {
  const { width: W, height: H, left, right, top, bottom } = CHART;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const all = [...buy, ...sell];

  let tMin = Math.min(...all.map((p) => p.t));
  let tMax = Math.max(...all.map((p) => p.t));
  if (tMax - tMin < 2 * HOUR_MS) {
    const mid = (tMin + tMax) / 2;
    tMin = mid - HOUR_MS;
    tMax = mid + HOUR_MS;
  }
  const axis = niceAxis(all.map((p) => p.v));
  const x = (t: number) => left + ((t - tMin) / (tMax - tMin)) * plotW;
  const y = (v: number) =>
    top + plotH - ((v - axis.min) / (axis.max - axis.min)) * plotH;

  let grid = "";
  const tickCount = Math.round((axis.max - axis.min) / axis.step);
  for (let k = 0; k <= tickCount; k++) {
    const value = axis.min + k * axis.step;
    const py = y(value).toFixed(1);
    grid += `<line class="grid" x1="${left}" x2="${W - right}" y1="${py}" y2="${py}"/>`;
    grid += `<text class="tick" x="${left - 8}" y="${py}" text-anchor="end" dy="0.32em">${COMPACT_AXIS.format(value)}</text>`;
  }

  // Labels sit under the first point of each day or month (Vietnam time).
  // On phones the odd-numbered labels are hidden (CSS), so the remaining ones do not touch.
  const groupKey = mode.labelEvery === "month" ? MONTH_KEY : DAY_KEY;
  const groupLabel = mode.labelEvery === "month" ? MONTH_LABEL : DAY_LABEL;
  let dayLabels = "";
  let lastGroup = "";
  let labelIndex = -1;
  let lastLabelX = -Infinity;
  for (const p of buy) {
    const group = groupKey.format(p.t);
    if (group === lastGroup) continue;
    lastGroup = group;
    const px = Math.min(Math.max(x(p.t), left + 24), W - right - 24);
    // Skip a label that would run into the previous one, e.g. a month that starts a few days after the first point.
    if (px - lastLabelX < MIN_LABEL_SPACING) continue;
    lastLabelX = px;
    labelIndex++;
    const className = labelIndex % 2 === 1 ? "tick day-alt" : "tick";
    dayLabels += `<text class="${className}" x="${px.toFixed(1)}" y="${H - 10}" text-anchor="middle">${groupLabel.format(p.t)}</text>`;
  }

  let lines = "";
  let dots = "";
  let hits = "";
  for (const [name, seriesLabel, points] of [
    ["buy", "Giá mua", buy],
    ["sell", "Giá bán", sell],
  ] as const) {
    const dotted = new Set<ChartPoint>();
    dotted.add(points[points.length - 1]);
    for (const segment of splitSegments(points, mode.maxGapMs)) {
      if (segment.length === 1) {
        dotted.add(segment[0]);
        continue;
      }
      const d = segment
        .map(
          (p, i) =>
            `${i === 0 ? "M" : "L"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`,
        )
        .join(" ");
      lines += `<path class="line ${name}" d="${d}"/>`;
    }
    for (const p of dotted) {
      dots += `<circle class="dot ${name}" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4"/>`;
    }
    for (const p of points) {
      const when =
        mode.tooltip === "date" ? DATE_ONLY.format(p.t) : formatDate(p.at);
      const text = `${when} · ${seriesLabel} ${formatPrice(p.v, "VND")}`;
      hits += `<circle class="hit" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="12"><title>${escapeHtml(text)}</title></circle>`;
    }
  }

  const formatWhen = (p: ChartPoint) =>
    mode.tooltip === "date" ? DATE_ONLY.format(p.t) : formatDate(p.at);
  const first = formatWhen(buy[0]);
  const last = formatWhen(buy[buy.length - 1]);
  return `<svg class="gold-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(`${label}, buy and sell prices ${mode.unit} from ${first} to ${last}`)}">
  ${grid}
  <line class="axis" x1="${left}" x2="${W - right}" y1="${top + plotH}" y2="${top + plotH}"/>
  ${dayLabels}
  ${lines}
  ${dots}
  ${hits}
</svg>`;
}

// Splits a series wherever the gap between points is longer than maxGapMs.
function splitSegments(points: ChartPoint[], maxGapMs: number): ChartPoint[][] {
  const segments: ChartPoint[][] = [];
  let current: ChartPoint[] = [];
  for (const p of points) {
    const prev = current[current.length - 1];
    if (prev && p.t - prev.t > maxGapMs) {
      segments.push(current);
      current = [];
    }
    current.push(p);
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

// Picks a round step for about four gridlines, then widens the range to whole steps.
function niceAxis(values: number[]): {
  min: number;
  max: number;
  step: number;
} {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || hi * 0.02 || 1;
  const raw = span / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / magnitude;
  const factor =
    fraction <= 1
      ? 1
      : fraction <= 2
        ? 2
        : fraction <= 2.5
          ? 2.5
          : fraction <= 5
            ? 5
            : 10;
  const step = factor * magnitude;
  const min = Math.floor(lo / step) * step;
  let max = Math.ceil(hi / step) * step;
  if (max === min) max += step;
  return { min, max, step };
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
  .gold-chart { display: block; width: 100%; height: auto; margin-top: 4px; font-family: inherit; }
  .gold-chart .grid { stroke: var(--chart-grid); stroke-width: 1; }
  .gold-chart .axis { stroke: var(--chart-axis); stroke-width: 1; }
  .gold-chart .tick { fill: var(--chart-muted); font-size: 12px; }
  .gold-chart .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .gold-chart .line.buy { stroke: var(--series-buy); }
  .gold-chart .line.sell { stroke: var(--series-sell); }
  .gold-chart .dot { stroke: var(--chart-surface); stroke-width: 2; }
  .gold-chart .dot.buy { fill: var(--series-buy); }
  .gold-chart .dot.sell { fill: var(--series-sell); }
  .gold-chart .hit { fill: transparent; }
  @media (max-width: 640px) { .gold-chart .tick { font-size: 24px; } .gold-chart .day-alt { display: none; } }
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
