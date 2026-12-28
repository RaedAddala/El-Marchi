CREATE TABLE "shipping_terms" (
	"seller_id" uuid PRIMARY KEY,
	"region" text,
	"city" text NOT NULL,
	"city_fee_minor" integer NOT NULL,
	"region_fee_minor" integer NOT NULL,
	"country_fee_minor" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipping_terms_fees_not_negative" CHECK ("city_fee_minor" >= 0 and "region_fee_minor" >= 0 and "country_fee_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "shipping_terms" ADD CONSTRAINT "shipping_terms_seller_id_sellers_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE;