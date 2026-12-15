-- AlterTable
ALTER TABLE "bill_proofs" ALTER COLUMN "uploaded_by" DROP NOT NULL;

-- AlterTable
ALTER TABLE "bills" ADD COLUMN     "delivery_link_expires_at" TIMESTAMPTZ,
ADD COLUMN     "delivery_link_hash" VARCHAR(64),
ADD COLUMN     "hired_driver_name" VARCHAR(100),
ADD COLUMN     "hired_driver_phone" VARCHAR(15),
ADD COLUMN     "trip_vehicle_no" VARCHAR(30),
ADD COLUMN     "vehicle_hired" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "bills_delivery_link_hash_key" ON "bills"("delivery_link_hash");

