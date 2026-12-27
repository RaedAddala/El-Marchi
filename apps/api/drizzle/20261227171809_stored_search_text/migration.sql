DROP INDEX "product_translations_words";--> statement-breakpoint
DROP INDEX "product_translations_name_letters";--> statement-breakpoint
DROP INDEX "products_category_id";--> statement-breakpoint
DROP INDEX "products_on_sale_created_at";--> statement-breakpoint
DROP INDEX "products_words";--> statement-breakpoint
DROP INDEX "products_name_letters";--> statement-breakpoint
ALTER TABLE "product_translations" ADD COLUMN "search_name" text GENERATED ALWAYS AS (search_text(name)) STORED;--> statement-breakpoint
ALTER TABLE "product_translations" ADD COLUMN "search_words" tsvector GENERATED ALWAYS AS (to_tsvector('simple', search_text(name || ' ' || description))) STORED;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "search_name" text GENERATED ALWAYS AS (search_text(name)) STORED;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "search_words" tsvector GENERATED ALWAYS AS (to_tsvector('simple', search_text(name || ' ' || coalesce(brand, '') || ' ' || description))) STORED;--> statement-breakpoint
DROP INDEX "products_on_sale_price";--> statement-breakpoint
CREATE INDEX "products_on_sale_price" ON "products" ("price_minor","id") WHERE status = 'active';--> statement-breakpoint
CREATE INDEX "product_translations_search_words" ON "product_translations" USING gin ("search_words");--> statement-breakpoint
CREATE INDEX "product_translations_search_name" ON "product_translations" USING gin ("search_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "products_on_sale_newest" ON "products" ("created_at","id") WHERE status = 'active';--> statement-breakpoint
CREATE INDEX "products_in_category" ON "products" ("category_id","created_at","id");--> statement-breakpoint
CREATE INDEX "products_search_words" ON "products" USING gin ("search_words");--> statement-breakpoint
CREATE INDEX "products_search_name" ON "products" USING gin ("search_name" gin_trgm_ops);