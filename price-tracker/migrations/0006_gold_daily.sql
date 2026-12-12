-- Daily close of Doji's year history: the last check of each Vietnam-time day.
-- Built once from the doji_year_series rows in gold_prices, so the history page reads about 212 rows.
CREATE TABLE gold_daily (
  day TEXT PRIMARY KEY,
  buy REAL NOT NULL,
  sell REAL NOT NULL
);

INSERT INTO gold_daily (day, buy, sell)
SELECT day, buy, sell FROM (
  SELECT date(checked_at, '+7 hours') AS day,
         buy,
         sell,
         ROW_NUMBER() OVER (
           PARTITION BY date(checked_at, '+7 hours')
           ORDER BY checked_at DESC, id DESC
         ) AS rn
  FROM gold_prices
  WHERE product = 'doji_year_series'
)
WHERE rn = 1;
