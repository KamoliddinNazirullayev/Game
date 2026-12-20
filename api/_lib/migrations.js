import { query, transaction } from './db.js';

// Life OS alohida `lifeos` sxemasida yashaydi: eski "Hayot o'yini" jadvallari (public.*) tegilmaydi.
// Qoida: migratsiya faqat qo'shiladi, o'zgartirilmaydi. Har bir buyruq qayta ishga tushsa ham xavfsiz
// (IF NOT EXISTS / ON CONFLICT), chunki ikki serverless nusxa bir vaqtda migratsiya qilishi mumkin.

const AREAS = [
  ['business', 'Biznes va karyera', 'Ish, biznes, professional rivojlanish va daromad yaratish.', true],
  ['finance', 'Moliya', "Shaxsiy moliya, daromad, xarajat, budjet va kapitalni boshqarish.", true],
  ['health', "Salomatlik va sport", "Jismoniy salomatlik, uyqu, ovqatlanish, sport va energiya.", true],
  ['learning', "O'rganish", "Bilim, kasbiy rivojlanish va intellektual o'sish.", true],
  ['personal', 'Shaxsiy hayot', "Oila, munosabatlar, shaxsiy vaqt va dam olish.", false],
  ['mindset', 'Fikrlash', "Fikrlash, diqqat, emotsional boshqaruv va o'zini anglash.", false],
  ['environment', 'Muhit', "Yashash joyi, ish joyi, tartib va atrof-muhit.", false],
];

const REVIEW_TEMPLATES = {
  daily: [
    { key: 'summary', label: 'Bugun nima yaxshi ishladi?', kind: 'text' },
    { key: 'tomorrow', label: 'Ertangi eng muhim natija nima?', kind: 'text' },
  ],
  weekly: [
    { key: 'results', label: 'Haftaning asosiy natijalari', kind: 'text' },
    { key: 'neglected', label: "Qaysi yo'nalish e'tiborsiz qoldi va nega?", kind: 'text' },
    { key: 'next_priorities', label: 'Keyingi hafta ustuvorliklari', kind: 'text' },
  ],
  monthly: [
    { key: 'goals', label: 'Oylik maqsadlar bo\u2018yicha natija', kind: 'text' },
    { key: 'finance', label: 'Moliyaviy natijalar', kind: 'text' },
    { key: 'professional', label: 'Professional rivojlanish', kind: 'text' },
    { key: 'health', label: "Sog'liq va jismoniy holat", kind: 'text' },
    { key: 'areas', label: "Hayot yo'nalishlari bo'yicha umumiy tahlil", kind: 'text' },
  ],
};

const SETTINGS = {
  timezone: 'Asia/Tashkent',
  week_start: 1,
  reminder_morning: '08:00',
  reminder_evening: '21:00',
  reminder_weekly: { weekday: 7, time: '20:00' },
  daily_capacity_min: 360,
  max_mit: 3,
};

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

export const MIGRATIONS = [
  {
    version: 1,
    name: 'init',
    statements: [
      `CREATE TABLE IF NOT EXISTS lifeos.life_areas (
        id SERIAL PRIMARY KEY,
        key TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        audited BOOLEAN NOT NULL DEFAULT false,
        sort_order INT NOT NULL DEFAULT 0,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      `CREATE TABLE IF NOT EXISTS lifeos.metrics (
        id SERIAL PRIMARY KEY,
        area_id INT NOT NULL REFERENCES lifeos.life_areas(id),
        name TEXT NOT NULL,
        unit TEXT,
        value_type TEXT NOT NULL DEFAULT 'number' CHECK (value_type IN ('number','scale','duration','time_of_day','money')),
        direction TEXT NOT NULL DEFAULT 'up' CHECK (direction IN ('up','down','range')),
        target_value NUMERIC,
        frequency TEXT NOT NULL DEFAULT 'adhoc' CHECK (frequency IN ('daily','weekly','monthly','adhoc')),
        legacy_ref TEXT UNIQUE,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      `CREATE TABLE IF NOT EXISTS lifeos.metric_values (
        id BIGSERIAL PRIMARY KEY,
        metric_id INT NOT NULL REFERENCES lifeos.metrics(id),
        measured_on DATE NOT NULL,
        value NUMERIC NOT NULL,
        note TEXT,
        source TEXT NOT NULL DEFAULT 'manual',
        legacy_ref TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      `CREATE INDEX IF NOT EXISTS metric_values_metric_day ON lifeos.metric_values (metric_id, measured_on DESC)`,

      `CREATE TABLE IF NOT EXISTS lifeos.goals (
        id SERIAL PRIMARY KEY,
        area_id INT NOT NULL REFERENCES lifeos.life_areas(id),
        parent_id INT REFERENCES lifeos.goals(id),
        title TEXT NOT NULL,
        description TEXT,
        start_date DATE,
        target_date DATE,
        metric_id INT REFERENCES lifeos.metrics(id),
        target_value NUMERIC,
        current_value NUMERIC,
        unit TEXT,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','achieved','dropped')),
        priority SMALLINT NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
        confirmed_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      `CREATE TABLE IF NOT EXISTS lifeos.projects (
        id SERIAL PRIMARY KEY,
        area_id INT NOT NULL REFERENCES lifeos.life_areas(id),
        goal_id INT REFERENCES lifeos.goals(id),
        title TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('planned','active','on_hold','done','dropped')),
        start_date DATE,
        target_date DATE,
        completed_at TIMESTAMPTZ,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      `CREATE TABLE IF NOT EXISTS lifeos.tasks (
        id SERIAL PRIMARY KEY,
        area_id INT REFERENCES lifeos.life_areas(id),
        goal_id INT REFERENCES lifeos.goals(id),
        project_id INT REFERENCES lifeos.projects(id),
        title TEXT NOT NULL,
        description TEXT,
        priority SMALLINT NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
        due_date DATE,
        estimate_min INT CHECK (estimate_min > 0),
        status TEXT NOT NULL DEFAULT 'inbox' CHECK (status IN ('inbox','planned','in_progress','done','cancelled')),
        completed_at TIMESTAMPTZ,
        legacy_ref TEXT UNIQUE,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      `CREATE INDEX IF NOT EXISTS tasks_status ON lifeos.tasks (status, due_date)`,

      `CREATE TABLE IF NOT EXISTS lifeos.time_entries (
        id BIGSERIAL PRIMARY KEY,
        task_id INT REFERENCES lifeos.tasks(id),
        area_id INT REFERENCES lifeos.life_areas(id),
        kind TEXT NOT NULL DEFAULT 'focus',
        started_at TIMESTAMPTZ,
        ended_at TIMESTAMPTZ,
        minutes INT NOT NULL CHECK (minutes > 0),
        day DATE NOT NULL,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      `CREATE INDEX IF NOT EXISTS time_entries_day ON lifeos.time_entries (day)`,

      `CREATE TABLE IF NOT EXISTS lifeos.habits (
        id SERIAL PRIMARY KEY,
        area_id INT NOT NULL REFERENCES lifeos.life_areas(id),
        name TEXT NOT NULL,
        notes TEXT,
        frequency_type TEXT NOT NULL CHECK (frequency_type IN ('daily','weekdays','times_per_week')),
        weekdays SMALLINT[],
        times_per_week SMALLINT CHECK (times_per_week BETWEEN 1 AND 7),
        target_value NUMERIC,
        unit TEXT,
        started_on DATE NOT NULL,
        legacy_ref TEXT UNIQUE,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      `CREATE TABLE IF NOT EXISTS lifeos.habit_logs (
        habit_id INT NOT NULL REFERENCES lifeos.habits(id),
        day DATE NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('done','skipped')),
        value NUMERIC,
        note TEXT,
        logged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (habit_id, day))`,

      `CREATE TABLE IF NOT EXISTS lifeos.daily_plans (
        day DATE PRIMARY KEY,
        intention TEXT,
        planned_at TIMESTAMPTZ,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed')))`,

      `CREATE TABLE IF NOT EXISTS lifeos.daily_plan_items (
        id SERIAL PRIMARY KEY,
        day DATE NOT NULL REFERENCES lifeos.daily_plans(day),
        task_id INT NOT NULL REFERENCES lifeos.tasks(id),
        is_mit BOOLEAN NOT NULL DEFAULT false,
        position SMALLINT NOT NULL DEFAULT 0,
        outcome TEXT CHECK (outcome IN ('done','partly','not_done','moved')),
        reason TEXT,
        UNIQUE (day, task_id))`,

      `CREATE TABLE IF NOT EXISTS lifeos.review_templates (
        id SERIAL PRIMARY KEY,
        type TEXT NOT NULL UNIQUE CHECK (type IN ('daily','weekly','monthly')),
        questions JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      `CREATE TABLE IF NOT EXISTS lifeos.reviews (
        id SERIAL PRIMARY KEY,
        type TEXT NOT NULL CHECK (type IN ('daily','weekly','monthly')),
        period_start DATE NOT NULL,
        period_end DATE NOT NULL,
        answers JSONB NOT NULL DEFAULT '{}',
        energy SMALLINT CHECK (energy BETWEEN 1 AND 10),
        mood SMALLINT CHECK (mood BETWEEN 1 AND 10),
        summary TEXT,
        snapshot JSONB,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (type, period_start))`,

      `CREATE TABLE IF NOT EXISTS lifeos.settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      `CREATE TABLE IF NOT EXISTS lifeos.login_attempts (
        id BIGSERIAL PRIMARY KEY,
        ok BOOLEAN NOT NULL,
        at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      // Boshlang'ich ma'lumot: faqat tuzilma. Maqsad, odat, metrika yaratilmaydi (spec qoidalari 8 va 9).
      `INSERT INTO lifeos.life_areas (key, name, description, audited, sort_order) VALUES ${AREAS.map(
        ([key, name, desc, audited], i) => `(${lit(key)}, ${lit(name)}, ${lit(desc)}, ${audited}, ${i + 1})`,
      ).join(', ')} ON CONFLICT (key) DO NOTHING`,
      `INSERT INTO lifeos.review_templates (type, questions) VALUES ${Object.entries(REVIEW_TEMPLATES)
        .map(([type, q]) => `(${lit(type)}, ${lit(JSON.stringify(q))}::jsonb)`)
        .join(', ')} ON CONFLICT (type) DO NOTHING`,
      `INSERT INTO lifeos.settings (key, value) VALUES ${Object.entries(SETTINGS)
        .map(([k, v]) => `(${lit(k)}, ${lit(JSON.stringify(v))}::jsonb)`)
        .join(', ')} ON CONFLICT (key) DO NOTHING`,
    ],
  },
  {
    version: 2,
    name: 'metric_value_void',
    statements: [
      // Noto'g'ri kiritilgan qiymat o'chirilmaydi, "bekor qilingan" deb belgilanadi: tarix saqlanadi.
      'ALTER TABLE lifeos.metric_values ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ',
    ],
  },
  {
    version: 3,
    name: 'goal_baseline',
    statements: [
      // Boshlang'ich qiymat: progress = (joriy - boshlang'ich) / (maqsad - boshlang'ich). Qarzni kamaytirish kabi maqsadlar uchun zarur.
      'ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS baseline_value NUMERIC',
      'ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS suggestion_key TEXT',
      'CREATE INDEX IF NOT EXISTS goals_area_status ON lifeos.goals (area_id, status)',
    ],
  },
  {
    version: 4,
    name: 'reminders_on',
    statements: [
      // 6-bosqich: kunlik reja va kechki review tayyor, eslatmalar yoqiladi (Sozlamalarda o'chirish mumkin)
      `INSERT INTO lifeos.settings (key, value) VALUES ('reminders_enabled', 'true'::jsonb) ON CONFLICT (key) DO NOTHING`,
    ],
  },
  {
    version: 5,
    name: 'goal_levels_focus',
    statements: [
      // v2.0: uzoq muddatli maqsad / bosqich (milestone) va 1-3 ta faol fokus
      `ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'long_term'`,
      `DO $$ BEGIN
         ALTER TABLE lifeos.goals ADD CONSTRAINT goals_level_check CHECK (level IN ('long_term','milestone'));
       EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
      'ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS is_focus BOOLEAN NOT NULL DEFAULT false',
      'ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS focus_order SMALLINT',
      'ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS review_date DATE',
      'ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS measure TEXT',
      // Mavjud ma'lumot: ota-maqsadi bor maqsadlar bosqich bo'ladi. Hech biri avtomatik fokus bo'lmaydi.
      `UPDATE lifeos.goals SET level = 'milestone' WHERE parent_id IS NOT NULL AND level = 'long_term'`,
      `INSERT INTO lifeos.settings (key, value) VALUES ('daily_capacity_min', '240'::jsonb) ON CONFLICT (key) DO UPDATE SET value = '240'::jsonb
         WHERE lifeos.settings.value = '360'::jsonb`,
      `INSERT INTO lifeos.settings (key, value) VALUES ('small_capacity_min', '120'::jsonb) ON CONFLICT (key) DO NOTHING`,
    ],
  },
  {
    version: 6,
    name: 'projects_outcome_task_kind',
    statements: [
      // v2.0: loyiha natijasi, ustuvorligi, ko'rib chiqish sanasi; vazifa turi (natija / qo'llab-quvvatlash)
      'ALTER TABLE lifeos.projects ADD COLUMN IF NOT EXISTS outcome TEXT',
      'ALTER TABLE lifeos.projects ADD COLUMN IF NOT EXISTS priority SMALLINT NOT NULL DEFAULT 2',
      `DO $$ BEGIN
         ALTER TABLE lifeos.projects ADD CONSTRAINT projects_priority_check CHECK (priority BETWEEN 1 AND 3);
       EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
      'ALTER TABLE lifeos.projects ADD COLUMN IF NOT EXISTS review_date DATE',
      "ALTER TABLE lifeos.tasks ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'outcome'",
      `DO $$ BEGIN
         ALTER TABLE lifeos.tasks ADD CONSTRAINT tasks_kind_check CHECK (kind IN ('outcome','maintenance'));
       EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    ],
  },
  {
    version: 7,
    name: 'task_postponements',
    statements: [
      // v2.0: vazifa necha marta ko'chirilgani. Avtomatik ko'chirish yo'q, faqat foydalanuvchi tanlovi sanaladi.
      'ALTER TABLE lifeos.tasks ADD COLUMN IF NOT EXISTS postponed_count INT NOT NULL DEFAULT 0',
      'ALTER TABLE lifeos.tasks ADD COLUMN IF NOT EXISTS last_postponed_at TIMESTAMPTZ',
    ],
  },
  {
    version: 8,
    name: 'interruptions',
    statements: [
      // v2.0: "Chalg'idim" — chalg'ishlarni yozib borish (tahlil uchun; ayblov yo'q)
      `CREATE TABLE IF NOT EXISTS lifeos.interruptions (
        id SERIAL PRIMARY KEY,
        day DATE NOT NULL,
        note TEXT,
        minutes INT CHECK (minutes IS NULL OR minutes BETWEEN 1 AND 600),
        task_id INT REFERENCES lifeos.tasks(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      'CREATE INDEX IF NOT EXISTS interruptions_day ON lifeos.interruptions (day)',
    ],
  },
  {
    version: 9,
    name: 'planning_review_notifications',
    statements: [
      // Ertalabki reja: 2 ta majburiy (asosiy natija, asosiy ishlar) + 3 ta ixtiyoriy savol
      'ALTER TABLE lifeos.daily_plans ADD COLUMN IF NOT EXISTS mit_time TEXT',
      'ALTER TABLE lifeos.daily_plans ADD COLUMN IF NOT EXISTS obstacle TEXT',
      'ALTER TABLE lifeos.daily_plans ADD COLUMN IF NOT EXISTS minimum_result TEXT',
      // Kechki xulosa: bajarilmagan ish sababi tanlovdan
      'ALTER TABLE lifeos.daily_plan_items ADD COLUMN IF NOT EXISTS reason_code TEXT',
      // Kunlik shablon 5 savolga: eski "summary" javoblari saqlanadi (kalit o'zgarmaydi)
      `UPDATE lifeos.review_templates SET questions = '[{"key":"summary","label":"Bugun nima yaxshi ishladi?","kind":"text"},{"key":"tomorrow","label":"Ertangi eng muhim natija nima?","kind":"text"}]'::jsonb, updated_at = now()
         WHERE type = 'daily' AND questions = '[{"key":"summary","label":"Kunlik xulosa","kind":"text"}]'::jsonb`,
      // Bildirishnomalar jurnali: rejalashtirilgan / yuborilgan / Telegram qabul qilgan / xato / o'tkazib yuborilgan / foydalanuvchi tasdiqlagan
      `CREATE TABLE IF NOT EXISTS lifeos.notification_log (
        id SERIAL PRIMARY KEY,
        job TEXT NOT NULL,
        day DATE NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('scheduled','sent','accepted','failed','skipped','confirmed')),
        detail TEXT,
        telegram_message_id BIGINT,
        error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      'CREATE INDEX IF NOT EXISTS notification_log_day ON lifeos.notification_log (day DESC, id DESC)',
    ],
  },
];

const LOCK_ID = 7270001;

async function runMigrations() {
  await query('CREATE SCHEMA IF NOT EXISTS lifeos');
  await query(`CREATE TABLE IF NOT EXISTS lifeos.schema_migrations (
    version INT PRIMARY KEY, name TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const done = new Set((await query('SELECT version FROM lifeos.schema_migrations')).map((r) => r.version));
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    await transaction([
      ['SELECT pg_advisory_xact_lock($1)', [LOCK_ID]],
      ...m.statements.map((s) => [s]),
      ['INSERT INTO lifeos.schema_migrations (version, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [m.version, m.name]],
    ]);
  }
}

let ready;
/** Har bir server nusxasida bir marta: kerakli migratsiyalarni qo'llaydi. */
export function ensureSchema() {
  if (!ready) ready = runMigrations().catch((e) => { ready = undefined; throw e; });
  return ready;
}
