CREATE TYPE "public"."exit_reason" AS ENUM('target_hit', 'stop_hit', 'trailing_stop', 'manual_plan', 'manual_emotion', 'session_end');--> statement-breakpoint
CREATE TYPE "public"."trade_direction" AS ENUM('long', 'short');--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "emotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emotions_userId_label_unique" UNIQUE("user_id","label")
);
--> statement-breakpoint
CREATE TABLE "instruments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"name" text,
	"point_value" numeric(20, 8) DEFAULT 1 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instruments_userId_symbol_unique" UNIQUE("user_id","symbol")
);
--> statement-breakpoint
CREATE TABLE "setups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setups_userId_name_unique" UNIQUE("user_id","name")
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"trading_day_id" uuid NOT NULL,
	"instrument_id" uuid NOT NULL,
	"setup_id" uuid,
	"emotion_id" uuid,
	"direction" "trade_direction" NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"entry_price" numeric(20, 8) NOT NULL,
	"stop_price" numeric(20, 8) NOT NULL,
	"target_price" numeric(20, 8),
	"quantity" numeric(20, 8) NOT NULL,
	"entry_reason" text,
	"closed_at" timestamp with time zone,
	"exit_price" numeric(20, 8),
	"exit_reason" "exit_reason",
	"fees" numeric(14, 2) DEFAULT 0 NOT NULL,
	"followed_plan" boolean,
	"lesson" text,
	"screenshot_url" text,
	"broker_reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trades_userId_brokerReference_unique" UNIQUE("user_id","broker_reference"),
	CONSTRAINT "trades_quantity_positive" CHECK ("trades"."quantity" > 0),
	CONSTRAINT "trades_stop_differs_from_entry" CHECK ("trades"."stop_price" <> "trades"."entry_price"),
	CONSTRAINT "trades_fees_non_negative" CHECK ("trades"."fees" >= 0),
	CONSTRAINT "trades_exit_consistency" CHECK (("trades"."exit_price" IS NULL) = ("trades"."closed_at" IS NULL)),
	CONSTRAINT "trades_closed_after_opened" CHECK ("trades"."closed_at" IS NULL OR "trades"."closed_at" >= "trades"."opened_at")
);
--> statement-breakpoint
CREATE TABLE "trading_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_date" date NOT NULL,
	"market_context" text,
	"key_levels" text,
	"economic_events" text,
	"scenarios" text,
	"max_daily_loss" numeric(14, 2),
	"max_trades" integer,
	"energy_level" smallint,
	"mindset" text,
	"review_went_well" text,
	"review_main_mistake" text,
	"review_rule_tomorrow" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trading_days_userId_sessionDate_unique" UNIQUE("user_id","session_date"),
	CONSTRAINT "trading_days_energy_level_range" CHECK ("trading_days"."energy_level" BETWEEN 1 AND 5),
	CONSTRAINT "trading_days_max_trades_positive" CHECK ("trading_days"."max_trades" > 0),
	CONSTRAINT "trading_days_max_daily_loss_positive" CHECK ("trading_days"."max_daily_loss" > 0)
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emotions" ADD CONSTRAINT "emotions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruments" ADD CONSTRAINT "instruments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setups" ADD CONSTRAINT "setups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_trading_day_id_trading_days_id_fk" FOREIGN KEY ("trading_day_id") REFERENCES "public"."trading_days"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_setup_id_setups_id_fk" FOREIGN KEY ("setup_id") REFERENCES "public"."setups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_emotion_id_emotions_id_fk" FOREIGN KEY ("emotion_id") REFERENCES "public"."emotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trading_days" ADD CONSTRAINT "trading_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "instruments_user_id_index" ON "instruments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "trades_user_id_opened_at_index" ON "trades" USING btree ("user_id","opened_at");--> statement-breakpoint
CREATE INDEX "trades_trading_day_id_index" ON "trades" USING btree ("trading_day_id");