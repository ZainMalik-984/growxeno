-- CreateEnum
CREATE TYPE "order_alert_level" AS ENUM ('INFO', 'WARNING', 'DANGER');

-- AlterTable
ALTER TABLE "order_alerts" ADD COLUMN     "level" "order_alert_level" NOT NULL DEFAULT 'WARNING';

