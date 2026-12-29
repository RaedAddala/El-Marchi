CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;--> statement-breakpoint
-- Written by hand; drizzle-kit does not know functions. Without case, accents, Arabic vowel signs
-- (064B-0652, 0670) and the stretching line (0640), and with the forms of alef, final ya and ta
-- marbuta made one. Immutable, for the indexes: so the dictionary is named, not looked up.
CREATE FUNCTION public.search_text(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT lower(public.unaccent(
    'public.unaccent'::regdictionary,
    translate(
      normalize(value, NFKC),
      U&'\0623\0625\0622\0671\0649\0629\0640\064B\064C\064D\064E\064F\0650\0651\0652\0670',
      U&'\0627\0627\0627\0627\064A\0647'
    )
  ))
$$;--> statement-breakpoint
CREATE TABLE "cart_lines" (
	"cart_id" uuid,
	"product_id" uuid,
	"quantity" integer NOT NULL,
	"seen_price_minor" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_lines_pkey" PRIMARY KEY("cart_id","product_id"),
	CONSTRAINT "cart_lines_quantity_in_range" CHECK ("quantity" between 1 and 99)
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid UNIQUE,
	"token_hash" text UNIQUE,
	"expires_at" timestamp with time zone,
	CONSTRAINT "carts_one_owner" CHECK (("user_id" is null) <> ("token_hash" is null)),
	CONSTRAINT "carts_guests_expire" CHECK (("user_id" is null) = ("expires_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"parent_id" uuid,
	"slug" text NOT NULL UNIQUE,
	"position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "categories_not_in_itself" CHECK ("parent_id" <> "id")
);
--> statement-breakpoint
CREATE TABLE "category_translations" (
	"category_id" uuid,
	"locale" text,
	"name" text NOT NULL,
	CONSTRAINT "category_translations_pkey" PRIMARY KEY("category_id","locale")
);
--> statement-breakpoint
CREATE TABLE "product_images" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"product_id" uuid NOT NULL,
	"media_id" uuid NOT NULL UNIQUE,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_translations" (
	"product_id" uuid,
	"locale" text,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"search_name" text GENERATED ALWAYS AS (search_text(name)) STORED NOT NULL,
	"search_words" tsvector GENERATED ALWAYS AS (to_tsvector('simple', search_text(name || ' ' || description))) STORED NOT NULL,
	CONSTRAINT "product_translations_pkey" PRIMARY KEY("product_id","locale")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"seller_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"slug" text NOT NULL UNIQUE,
	"status" text DEFAULT 'draft' NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"source_locale" text NOT NULL,
	"brand" text,
	"price_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search_name" text GENERATED ALWAYS AS (search_text(name)) STORED NOT NULL,
	"search_words" tsvector GENERATED ALWAYS AS (to_tsvector('simple', search_text(name || ' ' || coalesce(brand, '') || ' ' || description))) STORED NOT NULL,
	CONSTRAINT "products_status_known" CHECK ("status" in ('draft', 'active', 'archived')),
	CONSTRAINT "products_price_not_negative" CHECK ("price_minor" >= 0),
	CONSTRAINT "products_stock_not_negative" CHECK ("stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sellers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"owner_id" uuid NOT NULL UNIQUE,
	"name" text NOT NULL,
	"slug" text NOT NULL UNIQUE,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "sellers_status_known" CHECK ("status" in ('active', 'suspended'))
);
--> statement-breakpoint
CREATE TABLE "auth_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"type" text NOT NULL,
	"user_id" uuid,
	"actor_id" uuid,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credentials" (
	"user_id" uuid PRIMARY KEY,
	"password_hash" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_tokens" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"previous_token_hash" text UNIQUE,
	"renewal_salt" text,
	"rotated_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone,
	"reauth_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"idle_expires_at" timestamp with time zone NOT NULL,
	"absolute_expires_at" timestamp with time zone NOT NULL,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "two_factor_challenges" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"code_hash" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"codes_sent" integer DEFAULT 1 NOT NULL,
	"last_sent_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid,
	"role" text,
	CONSTRAINT "user_roles_pkey" PRIMARY KEY("user_id","role")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"email" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"phone" text,
	"birth_date" date,
	"locale" text NOT NULL,
	"email_verified_at" timestamp with time zone,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_lower_case" CHECK ("email" = lower("email")),
	CONSTRAINT "users_status_known" CHECK ("status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "addresses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"line1" text NOT NULL,
	"line2" text,
	"city" text NOT NULL,
	"region" text,
	"postal_code" text
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"seller_order_id" uuid,
	"product_id" uuid,
	"name" text NOT NULL,
	"locale" text NOT NULL,
	"price_minor" integer NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "order_items_pkey" PRIMARY KEY("seller_order_id","product_id"),
	CONSTRAINT "order_items_quantity_positive" CHECK ("quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"number" text NOT NULL UNIQUE,
	"user_id" uuid,
	"locale" text NOT NULL,
	"payment_status" text NOT NULL,
	"payment_method" text NOT NULL,
	"payment_instructions" text,
	"pay_by" timestamp with time zone,
	"delivery" jsonb,
	"currency" text NOT NULL,
	"total_minor" integer NOT NULL,
	"tax_minor" integer,
	"refunded_minor" integer DEFAULT 0 NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_placed_once" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "orders_payment_status_known" CHECK ("payment_status" in ('unpaid', 'to_collect', 'paid', 'refunded', 'cancelled')),
	CONSTRAINT "orders_refunded_within_total" CHECK ("refunded_minor" between 0 and "total_minor")
);
--> statement-breakpoint
CREATE TABLE "seller_orders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"order_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"shop_name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"subtotal_minor" integer NOT NULL,
	"shipping_minor" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seller_orders_one_per_shop" UNIQUE("order_id","seller_id"),
	CONSTRAINT "seller_orders_status_known" CHECK ("status" in ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"order_id" uuid PRIMARY KEY,
	"provider" text NOT NULL,
	"ref" text NOT NULL,
	"url" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	CONSTRAINT "payments_ref" UNIQUE("provider","ref")
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"order_id" uuid NOT NULL,
	"amount_minor" integer NOT NULL,
	"reason" text NOT NULL,
	"status" text NOT NULL,
	"key" text NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_amount_positive" CHECK ("amount_minor" > 0),
	CONSTRAINT "refunds_reason_known" CHECK ("reason" in ('cancelled', 'late', 'staff')),
	CONSTRAINT "refunds_status_known" CHECK ("status" in ('pending', 'by_hand', 'done'))
);
--> statement-breakpoint
CREATE TABLE "shipping_terms" (
	"seller_id" uuid PRIMARY KEY,
	"region" text,
	"city" text NOT NULL,
	"city_fee_minor" integer NOT NULL,
	"region_fee_minor" integer NOT NULL,
	"country_fee_minor" integer,
	CONSTRAINT "shipping_terms_fees_not_negative" CHECK ("city_fee_minor" >= 0 and "region_fee_minor" >= 0 and "country_fee_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"key" text NOT NULL UNIQUE,
	"widths" integer[] NOT NULL,
	"has_avif" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX "cart_lines_product_id" ON "cart_lines" ("product_id");--> statement-breakpoint
CREATE INDEX "carts_expires_at" ON "carts" ("expires_at") WHERE user_id is null;--> statement-breakpoint
CREATE INDEX "categories_parent_id" ON "categories" ("parent_id");--> statement-breakpoint
CREATE INDEX "product_images_position" ON "product_images" ("product_id","position");--> statement-breakpoint
CREATE INDEX "product_translations_search_words" ON "product_translations" USING gin ("search_words");--> statement-breakpoint
CREATE INDEX "product_translations_search_name" ON "product_translations" USING gin ("search_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "products_seller_id" ON "products" ("seller_id");--> statement-breakpoint
CREATE INDEX "products_on_sale_newest" ON "products" ("created_at","id") WHERE status = 'active';--> statement-breakpoint
CREATE INDEX "products_in_category" ON "products" ("category_id","created_at","id");--> statement-breakpoint
CREATE INDEX "products_on_sale_price" ON "products" ("price_minor","id") WHERE status = 'active';--> statement-breakpoint
CREATE INDEX "products_search_words" ON "products" USING gin ("search_words");--> statement-breakpoint
CREATE INDEX "products_search_name" ON "products" USING gin ("search_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "auth_events_user_id" ON "auth_events" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "auth_events_actor_id" ON "auth_events" ("actor_id");--> statement-breakpoint
CREATE INDEX "auth_events_created_at" ON "auth_events" ("created_at");--> statement-breakpoint
CREATE INDEX "email_tokens_user_id" ON "email_tokens" ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id" ON "sessions" ("user_id");--> statement-breakpoint
CREATE INDEX "two_factor_challenges_user_id" ON "two_factor_challenges" ("user_id");--> statement-breakpoint
CREATE INDEX "user_roles_role" ON "user_roles" ("role");--> statement-breakpoint
CREATE INDEX "addresses_user_id" ON "addresses" ("user_id");--> statement-breakpoint
CREATE INDEX "order_items_product_id" ON "order_items" ("product_id");--> statement-breakpoint
CREATE INDEX "orders_of_user" ON "orders" ("user_id","created_at","id");--> statement-breakpoint
CREATE INDEX "orders_pay_by" ON "orders" ("pay_by") WHERE payment_status = 'unpaid';--> statement-breakpoint
CREATE INDEX "seller_orders_of_shop" ON "seller_orders" ("seller_id","created_at","id");--> statement-breakpoint
CREATE INDEX "seller_orders_created_at" ON "seller_orders" ("created_at","id");--> statement-breakpoint
CREATE INDEX "payments_open" ON "payments" ("expires_at") WHERE paid_at is null;--> statement-breakpoint
CREATE INDEX "refunds_order_id" ON "refunds" ("order_id");--> statement-breakpoint
CREATE INDEX "refunds_status" ON "refunds" ("status","created_at","id");--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_cart_id_carts_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "category_translations" ADD CONSTRAINT "category_translations_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_media_id_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "product_translations" ADD CONSTRAINT "product_translations_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_seller_id_sellers_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_owner_id_users_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "auth_events" ADD CONSTRAINT "auth_events_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "auth_events" ADD CONSTRAINT "auth_events_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "two_factor_challenges" ADD CONSTRAINT "two_factor_challenges_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_seller_order_id_seller_orders_id_fkey" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "seller_orders" ADD CONSTRAINT "seller_orders_seller_id_sellers_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shipping_terms" ADD CONSTRAINT "shipping_terms_seller_id_sellers_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE;