-- CreateTable
CREATE TABLE "print_job" (
    "print_job_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "personalisation_type" TEXT NOT NULL,
    "personalisation_text" TEXT,
    "personalisation_asset_url" TEXT,
    "is_priority" BOOLEAN NOT NULL DEFAULT false,
    "is_reprint" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'WAITING_FOR_BLANKS',
    "scheduled_date" DATETIME,
    "expected_ready_date" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" DATETIME,
    CONSTRAINT "print_job_scheduled_date_fkey" FOREIGN KEY ("scheduled_date") REFERENCES "daily_capacity" ("capacity_date") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "print_exception" (
    "exception_id" TEXT NOT NULL PRIMARY KEY,
    "print_job_id" TEXT NOT NULL,
    "exception_type" TEXT NOT NULL,
    "problem_dimension" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "revised_ready_date" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "print_exception_print_job_id_fkey" FOREIGN KEY ("print_job_id") REFERENCES "print_job" ("print_job_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "daily_capacity" (
    "capacity_date" DATETIME NOT NULL PRIMARY KEY,
    "max_jobs_per_day" INTEGER NOT NULL,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "outbox_event" (
    "event_id" TEXT NOT NULL PRIMARY KEY,
    "event_type" TEXT NOT NULL,
    "correlation_id" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "published_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "print_job_order_id_idx" ON "print_job"("order_id");
