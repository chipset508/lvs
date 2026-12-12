// Client-side charts for the list page: Chart.js with the zoom plugin, loaded from cdnjs.
// The server sends each series as JSON in a data-series attribute. Nothing here is interpolated, so the
// script is a plain string.
export const CHART_SCRIPT = String.raw`<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js" integrity="sha384-bs/nf9FbdNouRbMiFcrcZfLXYPKiPaGVGplVbv7dLGECccEXDW+S3zjqSKR5ZEaD" crossorigin="anonymous"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/chartjs-plugin-zoom/2.0.1/chartjs-plugin-zoom.min.js" integrity="sha384-zPzbVRXfR492Sd5D+HydTYCxxgHAfgVO8KERbLlpeH5unsmbAEXrscGUUqLZG9BM" crossorigin="anonymous"></script>
<script>
(function () {
  if (typeof Chart === "undefined") return;
  if (typeof ChartZoom !== "undefined") Chart.register(ChartZoom);
  Chart.defaults.font.family = "system-ui, -apple-system, Segoe UI, sans-serif";
  Chart.defaults.font.size = 12;

  var styles = getComputedStyle(document.documentElement);
  function token(name) { return styles.getPropertyValue(name).trim(); }
  var colors = {
    buy: token("--series-buy"),
    sell: token("--series-sell"),
    grid: token("--chart-grid"),
    axis: token("--chart-axis"),
    muted: token("--chart-muted"),
    surface: token("--chart-surface")
  };

  var TZ = "Asia/Ho_Chi_Minh";
  var HOUR = 60 * 60 * 1000;
  var DAY = 24 * HOUR;
  var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
  var compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  var dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  var monthKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
  var dayLabel = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit" });
  var monthLabel = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, month: "short", year: "2-digit" });
  var dateTime = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  var dateOnly = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });

  // Inserts a null point between two points that are too far apart, so the line breaks there.
  function toSeries(pairs, maxGap) {
    var out = [];
    var prev = null;
    for (var i = 0; i < pairs.length; i++) {
      var t = pairs[i][0];
      if (prev !== null && t - prev > maxGap) out.push({ x: prev + (t - prev) / 2, y: null });
      out.push({ x: t, y: pairs[i][1] });
      prev = t;
    }
    return out;
  }

  // Marks the points to draw as dots: the last point, and any point with no neighbour in its segment.
  function dotIndexes(data) {
    var dots = {};
    for (var i = 0; i < data.length; i++) {
      if (data[i].y === null) continue;
      var alone = (i === 0 || data[i - 1].y === null) && (i === data.length - 1 || data[i + 1].y === null);
      if (alone) dots[i] = true;
    }
    if (data.length) dots[data.length - 1] = true;
    return dots;
  }

  // Axis ticks at the first hour of each Vietnam day (hourly) or month (daily) in the visible range.
  function boundaryTicks(min, max, daily) {
    var keyOf = daily ? monthKey : dayKey;
    var minSpacing = daily ? 20 * DAY : 12 * HOUR;
    var ticks = [];
    var previousKey = null;
    var lastTick = null;
    for (var t = Math.floor(min / HOUR) * HOUR; t <= max + HOUR; t += HOUR) {
      if (t < min) continue;
      var key = keyOf.format(t);
      if (key === previousKey) continue;
      previousKey = key;
      // Skip a boundary that would sit on top of the previous label, e.g. 1 April right after 27 March.
      if (lastTick !== null && t - lastTick < minSpacing) continue;
      ticks.push({ value: t });
      lastTick = t;
    }
    return ticks;
  }

  // Fits the y-axis to the points in the visible x-range, so zooming in also zooms the prices.
  function fitY(chart) {
    var xs = chart.scales.x;
    var lo = Infinity;
    var hi = -Infinity;
    chart.data.datasets.forEach(function (ds) {
      ds.data.forEach(function (p) {
        if (p.y === null || p.x < xs.min || p.x > xs.max) return;
        if (p.y < lo) lo = p.y;
        if (p.y > hi) hi = p.y;
      });
    });
    var y = chart.options.scales.y;
    if (lo === Infinity) {
      delete y.min;
      delete y.max;
      return;
    }
    var pad = Math.max((hi - lo) * 0.12, hi * 0.002);
    y.min = lo - pad;
    y.max = hi + pad;
  }

  function lineDataset(label, data, color, dots) {
    return {
      label: label,
      data: data,
      borderColor: color,
      backgroundColor: color,
      borderWidth: 2,
      tension: 0,
      spanGaps: false,
      pointRadius: function (ctx) { return dots[ctx.dataIndex] ? 4 : 0; },
      pointHoverRadius: 5,
      pointHitRadius: 12,
      pointBorderColor: colors.surface,
      pointBorderWidth: 2
    };
  }

  // Vertical line through the hovered x-position.
  var crosshair = {
    id: "crosshair",
    afterDatasetsDraw: function (chart) {
      var active = chart.tooltip && chart.tooltip.getActiveElements ? chart.tooltip.getActiveElements() : [];
      if (!active.length) return;
      var x = active[0].element.x;
      var area = chart.chartArea;
      var ctx = chart.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, area.top);
      ctx.lineTo(x, area.bottom);
      ctx.lineWidth = 1;
      ctx.strokeStyle = colors.axis;
      ctx.stroke();
      ctx.restore();
    }
  };

  function refit(chart) {
    fitY(chart);
    chart.update("none");
  }

  function init(canvas) {
    var data = JSON.parse(canvas.getAttribute("data-series"));
    var daily = data.daily;
    // Pin the x-range to the data (plus a small margin), so Chart.js does not round it outward.
    var times = data.buy.map(function (p) { return p[0]; });
    var margin = daily ? 12 * HOUR : HOUR;
    var xMin = Math.min.apply(null, times) - margin;
    var xMax = Math.max.apply(null, times) + margin;
    var buy = toSeries(data.buy, data.maxGapMs);
    var sell = toSeries(data.sell, data.maxGapMs);
    var chart = new Chart(canvas, {
      type: "line",
      data: {
        datasets: [
          lineDataset("Giá mua", buy, colors.buy, dotIndexes(buy)),
          lineDataset("Giá bán", sell, colors.sell, dotIndexes(sell))
        ]
      },
      plugins: [crosshair],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: function (items) {
                return items.length ? (daily ? dateOnly : dateTime).format(items[0].parsed.x) : "";
              },
              label: function (item) {
                return item.dataset.label + ": " + money.format(item.parsed.y);
              }
            }
          },
          zoom: {
            limits: { x: { min: "original", max: "original" } },
            pan: { enabled: true, mode: "x", onPanComplete: function (c) { refit(c.chart); } },
            zoom: {
              mode: "x",
              wheel: { enabled: true },
              pinch: { enabled: false },
              drag: { enabled: false },
              onZoomComplete: function (c) { refit(c.chart); }
            }
          }
        },
        scales: {
          x: {
            type: "linear",
            min: xMin,
            max: xMax,
            grid: { color: colors.grid },
            border: { color: colors.axis },
            ticks: {
              color: colors.muted,
              maxRotation: 0,
              autoSkip: true,
              callback: function (v) { return (daily ? monthLabel : dayLabel).format(v); }
            },
            afterBuildTicks: function (scale) {
              scale.ticks = boundaryTicks(scale.min, scale.max, daily);
            }
          },
          y: {
            grid: { color: colors.grid },
            border: { color: colors.axis },
            ticks: {
              color: colors.muted,
              callback: function (v) { return compact.format(v); }
            }
          }
        }
      }
    });

    var container = canvas.closest(".chart");
    container.querySelectorAll("[data-zoom]").forEach(function (button) {
      button.addEventListener("click", function () {
        var action = button.getAttribute("data-zoom");
        if (action === "reset") {
          chart.resetZoom();
          delete chart.options.scales.y.min;
          delete chart.options.scales.y.max;
          chart.update("none");
        } else {
          chart.zoom(action === "in" ? 1.5 : 1 / 1.5);
          refit(chart);
        }
      });
    });
  }

  document.querySelectorAll("canvas[data-series]").forEach(init);
})();
</script>`;
