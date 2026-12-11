-- CreateEnum
CREATE TYPE "BillerCategory" AS ENUM ('ELECTRICITY', 'WATER', 'MOBILE_TOPUP', 'INTERNET');

-- CreateEnum
CREATE TYPE "FeeStrategyType" AS ENUM ('FIXED', 'PERCENTAGE_MIN', 'TIERED');

-- CreateEnum
CREATE TYPE "FraudBlockType" AS ENUM ('MANUAL', 'VELOCITY');

-- CreateTable
CREATE TABLE "billers" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "protocol" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biller_services" (
    "id" TEXT NOT NULL,
    "biller_id" TEXT NOT NULL,
    "service_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "BillerCategory" NOT NULL,
    "min_amount" DECIMAL(18,4) NOT NULL,
    "max_amount" DECIMAL(18,4) NOT NULL,
    "input_fields" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biller_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_configurations" (
    "id" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "strategy_type" "FeeStrategyType" NOT NULL,
    "fixed_fee" DECIMAL(18,4),
    "percentage_rate" DECIMAL(10,4),
    "min_fee" DECIMAL(18,4),
    "tier_threshold" DECIMAL(18,4),
    "fee_up_to_threshold" DECIMAL(18,4),
    "fee_above_threshold" DECIMAL(18,4),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_configurations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" TEXT NOT NULL,
    "biller_id" TEXT NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_configs" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_configs_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "fraud_blocks" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "block_type" "FraudBlockType" NOT NULL,
    "reason" TEXT NOT NULL,
    "blocked_by" TEXT,
    "blocked_until" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fraud_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "velocity_attempts" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "attempted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "velocity_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "billers_code_key" ON "billers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "biller_services_biller_id_service_code_key" ON "biller_services"("biller_id", "service_code");

-- CreateIndex
CREATE INDEX "fee_configurations_service_id_is_active_idx" ON "fee_configurations"("service_id", "is_active");

-- CreateIndex
CREATE INDEX "promotions_biller_id_is_active_start_date_end_date_idx" ON "promotions"("biller_id", "is_active", "start_date", "end_date");

-- CreateIndex
CREATE INDEX "fraud_blocks_customer_id_idx" ON "fraud_blocks"("customer_id");

-- CreateIndex
CREATE INDEX "fraud_blocks_customer_id_is_active_idx" ON "fraud_blocks"("customer_id", "is_active");

-- CreateIndex
CREATE INDEX "velocity_attempts_customer_id_attempted_at_idx" ON "velocity_attempts"("customer_id", "attempted_at");

-- AddForeignKey
ALTER TABLE "biller_services" ADD CONSTRAINT "biller_services_biller_id_fkey" FOREIGN KEY ("biller_id") REFERENCES "billers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_configurations" ADD CONSTRAINT "fee_configurations_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "biller_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_biller_id_fkey" FOREIGN KEY ("biller_id") REFERENCES "billers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
