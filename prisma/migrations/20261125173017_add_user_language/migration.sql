-- CreateEnum
CREATE TYPE "public"."Language" AS ENUM ('FI', 'EN');

-- AlterTable
ALTER TABLE "public"."User" ADD COLUMN     "language" "public"."Language" NOT NULL DEFAULT 'FI';
