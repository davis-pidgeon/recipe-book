-- AlterTable
ALTER TABLE "GroceryItem" ADD COLUMN     "autoTag" TEXT;

-- AlterTable
ALTER TABLE "PlanSlot" ADD COLUMN     "sourceStatus" TEXT;

-- AlterTable
ALTER TABLE "PushSubscription" ADD COLUMN     "autoPlanReminderEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Recipe" ADD COLUMN     "estCalories" INTEGER,
ADD COLUMN     "estCarbsG" INTEGER,
ADD COLUMN     "estProteinG" INTEGER,
ADD COLUMN     "fuelTier" TEXT,
ADD COLUMN     "mealType" TEXT,
ADD COLUMN     "modularCarb" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "prepTimeMinutes" INTEGER,
ADD COLUMN     "servingUnit" TEXT;

-- CreateTable
CREATE TABLE "PlannerConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "autoDraftEnabled" BOOLEAN NOT NULL DEFAULT true,
    "autoDraftDayOfWeek" INTEGER NOT NULL DEFAULT 4,
    "autoDraftHour" INTEGER NOT NULL DEFAULT 19,
    "autoDraftMinute" INTEGER NOT NULL DEFAULT 0,
    "timezone" TEXT NOT NULL DEFAULT 'America/New_York',
    "windowStartDay" INTEGER NOT NULL DEFAULT 5,
    "windowStartMeal" TEXT NOT NULL DEFAULT 'dinner',
    "windowEndDay" INTEGER NOT NULL DEFAULT 5,
    "windowEndMeal" TEXT NOT NULL DEFAULT 'lunch',
    "sheetId" TEXT NOT NULL DEFAULT '1rbqEkCPwmqTRVknMjvR-2YSLS4CQhiWLB7fddP5F2j0',
    "calendarIds" TEXT[] DEFAULT ARRAY['davispidgeon81@gmail.com', 'Courtney.eagle.01@gmail.com']::TEXT[],
    "lastAutoDraftWindowKey" TEXT,
    "lastAutoDraftAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlannerConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanWeekSync" (
    "id" TEXT NOT NULL,
    "weekStart" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "draftedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3),
    "summaryJson" JSONB,
    "lastError" TEXT,

    CONSTRAINT "PlanWeekSync_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanWeekSync_weekStart_key" ON "PlanWeekSync"("weekStart");
