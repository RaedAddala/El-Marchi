CREATE TABLE "cart_lines" (
	"cart_id" uuid,
	"product_id" uuid,
	"quantity" integer NOT NULL,
	"seen_price_minor" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_lines_pkey" PRIMARY KEY("cart_id","product_id"),
	CONSTRAINT "cart_lines_quantity_in_range" CHECK ("quantity" between 1 and 99)
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid UNIQUE,
	"token_hash" text UNIQUE,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "carts_one_owner" CHECK (("user_id" is null) <> ("token_hash" is null)),
	CONSTRAINT "carts_guests_expire" CHECK (("user_id" is null) = ("expires_at" is not null))
);
--> statement-breakpoint
CREATE INDEX "cart_lines_product_id" ON "cart_lines" ("product_id");--> statement-breakpoint
CREATE INDEX "carts_expires_at" ON "carts" ("expires_at") WHERE user_id is null;--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_cart_id_carts_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;