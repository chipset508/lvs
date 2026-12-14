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
  var MINUTE = 60 * 1000;
  var HOUR = 60 * MINUTE;
  var DAY = 24 * HOUR;
  // Checks run from 00:00 to 12:00 UTC each day (07:00 to 19:00 in Vietnam). Each day gets a slot of this
  // length on the x-axis, so the hours between sessions are not drawn.
  var SESSION = 12 * HOUR;
  var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
  var compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  var dayLabel = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit" });
  var dateTime = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  // Position on the x-axis for a timestamp. Each day's session takes SESSION of axis, and the hours between
  // sessions take none, so the 19:00 check and the next day's 07:00 check share a position and the line runs
  // straight between them.
  function axisX(t) {
    var day = Math.floor(t / DAY);
    return day * SESSION + Math.min(t - day * DAY, SESSION);
  }

  // The timestamp at an axis position. Used for tick labels.
  function timeAt(x) {
    var day = Math.floor(x / SESSION);
    return day * DAY + (x - day * SESSION);
  }

  // Points as {x, y, t}: x is the axis position, t the real time shown in the tooltip. Each check is joined to
  // the next one, so the line has no breaks, including where a check is missing.
  function toPoints(pairs) {
    return pairs.map(function (p) { return { x: axisX(p[0]), y: p[1], t: p[0] }; });
  }

  // One axis tick at the start of each day's session in the visible range, labelled with its date.
  function dayTicks(min, max) {
    var ticks = [];
    for (var x = Math.floor(min / SESSION) * SESSION; x <= max; x += SESSION) {
      if (x >= min) ticks.push({ value: x });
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
        if (p.x < xs.min || p.x > xs.max) return;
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

  // Only the latest check gets a dot.
  function lineDataset(label, data, color) {
    return {
      label: label,
      data: data,
      borderColor: color,
      backgroundColor: color,
      borderWidth: 2,
      tension: 0,
      pointRadius: function (ctx) { return ctx.dataIndex === data.length - 1 ? 4 : 0; },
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
    var buy = toPoints(data.buy);
    var sell = toPoints(data.sell);
    // Pin the x-range to the data (plus a small margin), so Chart.js does not round it outward.
    var xs = data.buy.map(function (p) { return axisX(p[0]); });
    var xMin = Math.min.apply(null, xs) - HOUR;
    var xMax = Math.max.apply(null, xs) + HOUR;
    var chart = new Chart(canvas, {
      type: "line",
      data: {
        datasets: [
          lineDataset("Giá mua", buy, colors.buy),
          lineDataset("Giá bán", sell, colors.sell)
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
                return items.length ? dateTime.format(items[0].raw.t) : "";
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
              callback: function (v) { return dayLabel.format(timeAt(v)); }
            },
            afterBuildTicks: function (scale) {
              scale.ticks = dayTicks(scale.min, scale.max);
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
