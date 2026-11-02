CREATE TYPE "public"."currency" AS ENUM('EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD');--> statement-breakpoint
CREATE TABLE "fx_rates" (
	"currency" "currency" NOT NULL,
	"rate_date" date NOT NULL,
	"rate" numeric(20, 8) NOT NULL,
	CONSTRAINT "fx_rates_currency_rate_date_pk" PRIMARY KEY("currency","rate_date")
);
--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN "currency" "currency" DEFAULT 'EUR' NOT NULL;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "fx_rate" numeric(20, 8) DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "trades" ADD COLUMN "fx_rate_date" date;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_fx_rate_positive" CHECK ("trades"."fx_rate" > 0);