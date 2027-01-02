-- Order alerts (owner request, 2026-12-31): something on an order that needs attention, shown at the
-- top of it until resolved. Additive only: the code that is already deployed keeps working against this.

-- CreateEnum
CREATE TYPE "order_alert_audience" AS ENUM ('INTERNAL', 'ALL');

-- CreateEnum
CREATE TYPE "order_alert_close_reason" AS ENUM ('RESOLVED', 'REPLACED');

-- CreateTable
CREATE TABLE "order_alerts" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "open_order_id" UUID,
    "audience" "order_alert_audience" NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "created_by_id" UUID,
    "created_by_label" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(6),
    "close_reason" "order_alert_close_reason",
    "closed_by_id" UUID,
    "closed_by_label" VARCHAR(200),
    "resolution_note" VARCHAR(300),

    CONSTRAINT "order_alerts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_alerts_body_not_blank" CHECK ("body" ~ '\S'),
    -- A row is either open (and holds its order's slot) or closed (and holds none).
    CONSTRAINT "order_alerts_open_or_closed" CHECK (
        ("closed_at" IS NULL AND "close_reason" IS NULL AND "open_order_id" IS NOT NULL AND "open_order_id" = "order_id")
        OR ("closed_at" IS NOT NULL AND "close_reason" IS NOT NULL AND "open_order_id" IS NULL)
    )
);

-- CreateIndex
CREATE INDEX "order_alerts_order_id_created_at_idx" ON "order_alerts"("order_id", "created_at");

-- CreateIndex: one open alert per order and audience (closed rows have a null open_order_id).
CREATE UNIQUE INDEX "order_alerts_open_order_id_audience_key" ON "order_alerts"("open_order_id", "audience");

-- AddForeignKey
ALTER TABLE "order_alerts" ADD CONSTRAINT "order_alerts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same lock-down as every other table (see 20260910123000_harden_public_schema).
ALTER TABLE "order_alerts" ENABLE ROW LEVEL SECURITY;
