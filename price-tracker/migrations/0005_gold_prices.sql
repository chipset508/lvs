-- One row per hourly check and gold product. buy is giá mua and sell is giá bán, both in VND.
CREATE TABLE gold_prices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product TEXT NOT NULL,
  buy REAL NOT NULL,
  sell REAL NOT NULL,
  checked_at TEXT NOT NULL
);

CREATE INDEX gold_prices_checked_idx ON gold_prices (checked_at);
