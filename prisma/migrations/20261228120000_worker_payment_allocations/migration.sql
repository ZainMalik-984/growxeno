-- Receipts on worker payments, and which payment paid which task (2026-12-28, owner request).
-- Additive only: the code that is already deployed keeps working against this.

-- AlterTable
ALTER TABLE "worker_payments" ADD COLUMN     "receipt_paths" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "request_id" UUID;

-- CreateTable
CREATE TABLE "worker_payment_allocations" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "worker_payment_allocations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "worker_payment_allocations_amount_positive" CHECK ("amount" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "worker_payments_request_id_key" ON "worker_payments"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "worker_payment_allocations_payment_id_order_item_id_key" ON "worker_payment_allocations"("payment_id", "order_item_id");

-- CreateIndex
CREATE INDEX "worker_payment_allocations_order_item_id_idx" ON "worker_payment_allocations"("order_item_id");

-- AddForeignKey
ALTER TABLE "worker_payment_allocations" ADD CONSTRAINT "worker_payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "worker_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worker_payment_allocations" ADD CONSTRAINT "worker_payment_allocations_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same lock-down as every other table (see 20260910123000_harden_public_schema).
ALTER TABLE "worker_payment_allocations" ENABLE ROW LEVEL SECURITY;
