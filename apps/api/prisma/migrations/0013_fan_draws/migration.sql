-- الجلسة 20: قرعة المشجعين — جوائز يقدّمها الرعاة (حتى 10)، موعد سحب مسبق، أهداف رعاة شرطٌ للسحب،
-- وشرط ثانوي اختياري: الاشتراك حصراً لمشتركي شبكات هاتف محددة.

-- CreateEnum
CREATE TYPE "fan_draw_status" AS ENUM ('draft', 'open', 'paused', 'drawn', 'cancelled');

-- CreateEnum
CREATE TYPE "fan_draw_goal_metric" AS ENUM ('entries', 'impressions', 'clicks');

-- CreateTable
CREATE TABLE "fan_draws" (
    "id" SERIAL NOT NULL,
    "title_ar" TEXT NOT NULL,
    "description_ar" TEXT,
    "status" "fan_draw_status" NOT NULL DEFAULT 'draft',
    "draw_at" TIMESTAMPTZ(3) NOT NULL,
    "operator_only" BOOLEAN NOT NULL DEFAULT false,
    "operators" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "opened_at" TIMESTAMPTZ(3),
    "drawn_at" TIMESTAMPTZ(3),
    "seed" TEXT,
    "entries_hash" TEXT,
    "entries_count" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" INTEGER,
    "updated_by_id" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fan_draws_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fan_draw_prizes" (
    "id" SERIAL NOT NULL,
    "draw_id" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "title_ar" TEXT NOT NULL,
    "amount_iqd" INTEGER NOT NULL DEFAULT 0,
    "sponsor_id" INTEGER,
    "winner_entry_id" INTEGER,
    "winner_name" TEXT,
    "winner_phone" TEXT,
    "delivered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fan_draw_prizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fan_draw_goals" (
    "id" SERIAL NOT NULL,
    "draw_id" INTEGER NOT NULL,
    "sponsor_id" INTEGER,
    "metric" "fan_draw_goal_metric" NOT NULL,
    "target" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fan_draw_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fan_draw_entries" (
    "id" SERIAL NOT NULL,
    "draw_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "operator" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fan_draw_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fan_draws_status_draw_at_idx" ON "fan_draws"("status", "draw_at");

-- CreateIndex
CREATE UNIQUE INDEX "fan_draw_prizes_winner_entry_id_key" ON "fan_draw_prizes"("winner_entry_id");

-- CreateIndex
CREATE INDEX "fan_draw_prizes_sponsor_id_idx" ON "fan_draw_prizes"("sponsor_id");

-- CreateIndex
CREATE UNIQUE INDEX "fan_draw_prizes_draw_id_rank_key" ON "fan_draw_prizes"("draw_id", "rank");

-- CreateIndex
CREATE INDEX "fan_draw_goals_draw_id_idx" ON "fan_draw_goals"("draw_id");

-- CreateIndex
CREATE INDEX "fan_draw_goals_sponsor_id_idx" ON "fan_draw_goals"("sponsor_id");

-- CreateIndex
CREATE INDEX "fan_draw_entries_user_id_idx" ON "fan_draw_entries"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "fan_draw_entries_draw_id_user_id_key" ON "fan_draw_entries"("draw_id", "user_id");

-- AddForeignKey
ALTER TABLE "fan_draw_prizes" ADD CONSTRAINT "fan_draw_prizes_draw_id_fkey" FOREIGN KEY ("draw_id") REFERENCES "fan_draws"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fan_draw_prizes" ADD CONSTRAINT "fan_draw_prizes_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fan_draw_prizes" ADD CONSTRAINT "fan_draw_prizes_winner_entry_id_fkey" FOREIGN KEY ("winner_entry_id") REFERENCES "fan_draw_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fan_draw_goals" ADD CONSTRAINT "fan_draw_goals_draw_id_fkey" FOREIGN KEY ("draw_id") REFERENCES "fan_draws"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fan_draw_goals" ADD CONSTRAINT "fan_draw_goals_sponsor_id_fkey" FOREIGN KEY ("sponsor_id") REFERENCES "sponsors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fan_draw_entries" ADD CONSTRAINT "fan_draw_entries_draw_id_fkey" FOREIGN KEY ("draw_id") REFERENCES "fan_draws"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fan_draw_entries" ADD CONSTRAINT "fan_draw_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────────── قيود CHECK (لا يمثّلها Prisma) ─────────────
ALTER TABLE "fan_draws" ADD CONSTRAINT "fan_draws_title_chk" CHECK (char_length("title_ar") BETWEEN 3 AND 80);
ALTER TABLE "fan_draws" ADD CONSTRAINT "fan_draws_desc_chk" CHECK ("description_ar" IS NULL OR char_length("description_ar") <= 500);
-- الشبكات من القائمة المعروفة فقط، والشرط المفعّل يحتاج شبكة واحدة على الأقل
ALTER TABLE "fan_draws" ADD CONSTRAINT "fan_draws_operators_chk" CHECK (
  "operators" <@ ARRAY['asiacell', 'zain', 'korek']::TEXT[]
  AND (NOT "operator_only" OR cardinality("operators") > 0)
);
-- المسحوبة لها وقت السحب وبذرته وبصمة المشتركين
ALTER TABLE "fan_draws" ADD CONSTRAINT "fan_draws_drawn_chk" CHECK (
  ("status" = 'drawn') = ("drawn_at" IS NOT NULL AND "seed" IS NOT NULL AND "entries_hash" IS NOT NULL)
);
ALTER TABLE "fan_draws" ADD CONSTRAINT "fan_draws_count_chk" CHECK ("entries_count" >= 0);

ALTER TABLE "fan_draw_prizes" ADD CONSTRAINT "fan_draw_prizes_rank_chk" CHECK ("rank" BETWEEN 1 AND 10);
ALTER TABLE "fan_draw_prizes" ADD CONSTRAINT "fan_draw_prizes_amount_chk" CHECK ("amount_iqd" BETWEEN 0 AND 2000000000);
ALTER TABLE "fan_draw_prizes" ADD CONSTRAINT "fan_draw_prizes_title_chk" CHECK (char_length("title_ar") BETWEEN 2 AND 80);
-- التسليم بعد وجود فائز فقط
ALTER TABLE "fan_draw_prizes" ADD CONSTRAINT "fan_draw_prizes_delivery_chk" CHECK ("delivered_at" IS NULL OR "winner_name" IS NOT NULL);

ALTER TABLE "fan_draw_goals" ADD CONSTRAINT "fan_draw_goals_target_chk" CHECK ("target" BETWEEN 1 AND 1000000000);

-- ───────────── تجميد نتيجة السحب ─────────────
-- القرعة المسحوبة لا تعود لحالة أخرى ولا تتغير بذرتها ولا بصمتها ولا موعدها.
CREATE FUNCTION fan_draws_lock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" = 'drawn' AND (
    NEW."status" IS DISTINCT FROM OLD."status" OR NEW."seed" IS DISTINCT FROM OLD."seed"
    OR NEW."entries_hash" IS DISTINCT FROM OLD."entries_hash" OR NEW."drawn_at" IS DISTINCT FROM OLD."drawn_at"
    OR NEW."entries_count" IS DISTINCT FROM OLD."entries_count" OR NEW."draw_at" IS DISTINCT FROM OLD."draw_at"
  ) THEN
    RAISE EXCEPTION 'FAN_DRAW_LOCKED: نتيجة القرعة مسجلة ولا تُعدَّل';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fan_draws_lock BEFORE UPDATE ON "fan_draws" FOR EACH ROW EXECUTE FUNCTION fan_draws_lock();

-- الجائزة التي لها فائز: لا يتغير فائزها ولا مركزها ولا قيمتها. يُسمح فقط بتسجيل التسليم،
-- وبأن يصير winner_entry_id فارغاً إن حذف الفائز حسابه (الاسم والرقم يبقيان).
CREATE FUNCTION fan_draw_prizes_lock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."winner_name" IS NOT NULL AND (
    NEW."winner_name" IS DISTINCT FROM OLD."winner_name" OR NEW."winner_phone" IS DISTINCT FROM OLD."winner_phone"
    OR NEW."rank" IS DISTINCT FROM OLD."rank" OR NEW."title_ar" IS DISTINCT FROM OLD."title_ar"
    OR NEW."amount_iqd" IS DISTINCT FROM OLD."amount_iqd" OR NEW."draw_id" IS DISTINCT FROM OLD."draw_id"
    OR (NEW."winner_entry_id" IS DISTINCT FROM OLD."winner_entry_id" AND NEW."winner_entry_id" IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'FAN_DRAW_PRIZE_LOCKED: فائز الجائزة مسجل ولا يُعدَّل';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fan_draw_prizes_lock BEFORE UPDATE ON "fan_draw_prizes" FOR EACH ROW EXECUTE FUNCTION fan_draw_prizes_lock();
-- ولا تُحذف جائزة لها فائز إلا مع حذف القرعة كلها
CREATE FUNCTION fan_draw_prizes_keep() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."winner_name" IS NOT NULL AND EXISTS (SELECT 1 FROM "fan_draws" WHERE "id" = OLD."draw_id") THEN
    RAISE EXCEPTION 'FAN_DRAW_PRIZE_LOCKED: جائزة لها فائز لا تُحذف';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER fan_draw_prizes_keep BEFORE DELETE ON "fan_draw_prizes" FOR EACH ROW EXECUTE FUNCTION fan_draw_prizes_keep();
