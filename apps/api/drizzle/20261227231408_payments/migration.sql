CREATE TABLE "payments" (
	"order_id" uuid PRIMARY KEY,
	"provider" text NOT NULL,
	"ref" text NOT NULL,
	"url" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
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
ALTER TABLE "orders" ADD COLUMN "refunded_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "payments_open" ON "payments" ("expires_at") WHERE paid_at is null;--> statement-breakpoint
CREATE INDEX "refunds_order_id" ON "refunds" ("order_id");--> statement-breakpoint
CREATE INDEX "refunds_status" ON "refunds" ("status","created_at","id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_refunded_within_total" CHECK ("refunded_minor" between 0 and "total_minor");--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_payment_status_known", ADD CONSTRAINT "orders_payment_status_known" CHECK ("payment_status" in ('unpaid', 'to_collect', 'paid', 'refunded', 'cancelled'));