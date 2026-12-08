ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'REVIEWER';

CREATE TYPE "VerificationIdType" AS ENUM ('PAN', 'PASSPORT', 'DRIVING_LICENSE', 'VOTER_ID');
CREATE TYPE "VerificationDecision" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "VerificationRequest" (
  "id" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "legalName" TEXT,
  "phone" TEXT,
  "idType" "VerificationIdType",
  "bankDetailsEncrypted" TEXT,
  "consentAt" TIMESTAMP(3) NOT NULL,
  "status" "VerificationDecision" NOT NULL DEFAULT 'PENDING',
  "reviewerId" TEXT,
  "decidedAt" TIMESTAMP(3),
  "rejectionReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VerificationRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VerificationDocument" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "path" TEXT NOT NULL DEFAULT '',
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "VerificationDocument_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VerificationRequest_status_createdAt_idx" ON "VerificationRequest"("status", "createdAt");
CREATE INDEX "VerificationRequest_providerId_createdAt_idx" ON "VerificationRequest"("providerId", "createdAt");
CREATE INDEX "VerificationDocument_requestId_idx" ON "VerificationDocument"("requestId");
ALTER TABLE "VerificationRequest" ADD CONSTRAINT "VerificationRequest_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "ProviderProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VerificationRequest" ADD CONSTRAINT "VerificationRequest_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VerificationDocument" ADD CONSTRAINT "VerificationDocument_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "VerificationRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Previous badges were based on public profile review only, not identity verification.
UPDATE "ProviderProfile"
SET "verificationStatus" = 'NOT_REQUESTED', "verificationRequestedAt" = NULL, "verifiedAt" = NULL, "verificationNote" = ''
WHERE "verificationStatus" IN ('PENDING', 'VERIFIED', 'NEEDS_CHANGES');
