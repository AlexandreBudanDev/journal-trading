CREATE TABLE "market_candle_days" (
	"symbol" text NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "market_candle_days_symbol_day_pk" PRIMARY KEY("symbol","day")
);
