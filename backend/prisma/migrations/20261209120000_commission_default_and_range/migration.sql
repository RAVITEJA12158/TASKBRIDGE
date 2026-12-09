ALTER TABLE "PlatformSetting"
  ALTER COLUMN "commissionRate" SET DEFAULT 20;

UPDATE "PlatformSetting"
SET "commissionRate" = CASE
  WHEN "commissionRate" < 20 THEN 20
  WHEN "commissionRate" > 30 THEN 30
  ELSE "commissionRate"
END;
