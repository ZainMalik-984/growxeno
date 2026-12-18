-- Per-service link settings for services without a metric type
ALTER TABLE "services" ADD COLUMN "has_link" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "services" ADD COLUMN "link_optional" BOOLEAN NOT NULL DEFAULT false;
