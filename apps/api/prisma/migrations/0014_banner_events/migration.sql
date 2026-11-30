-- الجلسة 24: قياس الراعي الدائم — ظهور فقاعته ونقرها وإغلاقها، وظهور شريحته الثابتة في السلايدر

-- CreateTable
CREATE TABLE "banner_events" (
    "id" BIGSERIAL NOT NULL,
    "banner_id" INTEGER NOT NULL,
    "placement" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "device_id" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT 'fan',
    "screen" TEXT,
    "day" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "banner_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "banner_events_banner_id_created_at_idx" ON "banner_events"("banner_id", "created_at");

-- CreateIndex
CREATE INDEX "banner_events_device_id_day_idx" ON "banner_events"("device_id", "day");

-- AddForeignKey
ALTER TABLE "banner_events" ADD CONSTRAINT "banner_events_banner_id_fkey" FOREIGN KEY ("banner_id") REFERENCES "sponsor_banners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────────── قيود CHECK (لا يمثّلها Prisma) ─────────────
ALTER TABLE "banner_events" ADD CONSTRAINT "banner_events_placement_chk" CHECK ("placement" IN ('bubble', 'slide'));
ALTER TABLE "banner_events" ADD CONSTRAINT "banner_events_type_chk"
  CHECK ("type" IN ('impression', 'click', 'dismiss') AND ("type" <> 'dismiss' OR "placement" = 'bubble'));
ALTER TABLE "banner_events" ADD CONSTRAINT "banner_events_audience_chk" CHECK ("audience" IN ('fan', 'player', 'team_manager', 'official'));
ALTER TABLE "banner_events" ADD CONSTRAINT "banner_events_screen_chk" CHECK ("screen" IS NULL OR "screen" IN ('home', 'tournament', 'match'));
ALTER TABLE "banner_events" ADD CONSTRAINT "banner_events_device_chk" CHECK ("device_id" ~ '^[A-Za-z0-9_-]{8,64}$');
