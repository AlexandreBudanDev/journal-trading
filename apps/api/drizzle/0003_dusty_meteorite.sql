CREATE TABLE "market_candles" (
	"symbol" text NOT NULL,
	"time" timestamp with time zone NOT NULL,
	"open" numeric(20, 8) NOT NULL,
	"high" numeric(20, 8) NOT NULL,
	"low" numeric(20, 8) NOT NULL,
	"close" numeric(20, 8) NOT NULL,
	CONSTRAINT "market_candles_symbol_time_pk" PRIMARY KEY("symbol","time")
);
--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN "market_symbol" text;