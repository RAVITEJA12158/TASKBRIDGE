ALTER TABLE "ProviderProfile"
ADD COLUMN "negotiationEnabled" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "PlatformSetting"
ALTER COLUMN "commissionRate" SET DEFAULT 15;

UPDATE "PlatformSetting"
SET "commissionRate" = 15
WHERE "id" = 1;
