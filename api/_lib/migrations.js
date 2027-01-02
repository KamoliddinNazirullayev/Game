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

// v10: sohalar bo'yicha tuzilma. Har bir bo'lim (space) chap menyuda turadi va o'z shabloniga ega.
// Faqat tuzilma yaratiladi: mijoz, pul yozuvi yoki namuna ma'lumoti qo'shilmaydi.
const SPACES = [
  ['synonym', 'Synonym Agency', 'ish', 'agency', '#4C8DF6', 'S'],
  ['adpulce', 'AdPulce Agency', 'ish', 'agency', '#7C6CF2', 'A'],
  ['daraja', 'Daraja Mock', 'ish', 'product', '#E2559B', 'D'],
  ['blog', 'Shaxsiy Blog', 'ish', 'content', '#F5A524', '✎'],
  ['masterclass', 'Master-Class', 'ish', 'launch', '#EF4444', '▶'],
  ['finance', 'Finance', 'hayot', 'finance', '#34C77B', '$'],
  ['habits', 'Odatlar', 'hayot', 'habits', '#2EC4B6', '✓'],
  ['goals', '2027 maqsadlar', 'hayot', 'goals', '#F97316', '◎'],
  ['family', 'Oila', 'hayot', 'family', '#F472B6', '♥'],
  ['tools', 'Instrumentlar', 'baza', 'tools', '#64748B', '⚒'],
  ['learning', 'Bilim', 'baza', 'learning', '#9B7CF6', 'B'],
];
// Boshlang'ich bosqichlar: tahrirlanadi va o'chiriladi
const LAUNCH_STEPS = [
  ['Mavzu va format', "Kim uchun, qaysi muammo, bitta video qancha davom etadi."],
  ['Kanal va oformleniye', 'Nom, avatar, banner, birinchi treyler.'],
  ['Birinchi 3 video', "Ssenariy, suratga olish, montaj."],
  ['Muntazam chiqarish', "Haftasiga 1 video. Shu bosqichdan raqamlar kuzatiladi."],
  ['Pullik master-klass', 'Birinchi sotuv.'],
];
// Eski vazifa va maqsadlarni bo'limga ko'chirish uchun aniq so'zlar (umumiy so'zlar ataylab yo'q)
const MATCH = [['synonym', 'synonym'], ['adpulce', 'adpulce'], ['daraja', 'daraja'], ['masterclass', 'master-class'], ['masterclass', 'master class'], ['masterclass', 'masterclass']]
  .map(([k, w]) => `(${lit(k)}, ${lit(w)})`).join(', ');
// Eski tayyor bosqichlar (v10). v15 ularni yangi tartib va amaliy sinovlarga o'tkazadi.
const LEARNING_STAGES = [
  'Asoslar: voronka, unit-ekonomika',
  'Meta Ads: tuzilma va kampaniyalar',
  'Auksion, CPM va kreativ strategiya',
  'Analitika: CPQL, CAC, LTV',
  'Offer va customer research',
  'Strategiya yozish: 3 ta real mijoz',
];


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
  {
    version: 10,
    name: 'spaces',
    statements: [
      `CREATE TABLE IF NOT EXISTS lifeos.spaces (
        id SERIAL PRIMARY KEY,
        key TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        grp TEXT NOT NULL CHECK (grp IN ('ish','hayot','baza')),
        kind TEXT NOT NULL CHECK (kind IN ('agency','product','content','launch','finance','habits','goals','family','tools','learning','basic')),
        color TEXT NOT NULL DEFAULT '#7B84FF',
        icon TEXT NOT NULL DEFAULT '•',
        sort_order INT NOT NULL DEFAULT 0,
        settings JSONB NOT NULL DEFAULT '{}',
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      `INSERT INTO lifeos.spaces (key, name, grp, kind, color, icon, sort_order) VALUES ${SPACES.map(
        ([key, name, grp, kind, color, icon], i) => `(${lit(key)}, ${lit(name)}, ${lit(grp)}, ${lit(kind)}, ${lit(color)}, ${lit(icon)}, ${i + 1})`,
      ).join(', ')} ON CONFLICT (key) DO NOTHING`,
      `UPDATE lifeos.spaces SET settings = '{"path_title":"Performance Marketing Strateg"}'::jsonb WHERE key = 'learning' AND settings = '{}'::jsonb`,
      `UPDATE lifeos.spaces SET settings = '{"weekly_plan":3}'::jsonb WHERE key = 'blog' AND settings = '{}'::jsonb`,

      `CREATE TABLE IF NOT EXISTS lifeos.items (
        id SERIAL PRIMARY KEY,
        space_id INT NOT NULL REFERENCES lifeos.spaces(id),
        kind TEXT NOT NULL CHECK (kind IN ('topic','note','content','step','stage','course','tool','date','plan')),
        title TEXT NOT NULL,
        body TEXT,
        stage TEXT,
        format TEXT,
        day DATE,
        url TEXT,
        position INT NOT NULL DEFAULT 0,
        progress_done INT,
        progress_total INT,
        done_at TIMESTAMPTZ,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      'CREATE INDEX IF NOT EXISTS items_space_kind ON lifeos.items (space_id, kind)',

      `CREATE TABLE IF NOT EXISTS lifeos.clients (
        id SERIAL PRIMARY KEY,
        space_id INT NOT NULL REFERENCES lifeos.spaces(id),
        name TEXT NOT NULL,
        service TEXT,
        monthly_fee NUMERIC,
        next_payment DATE,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','ended')),
        notes TEXT,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      `CREATE TABLE IF NOT EXISTS lifeos.leads (
        id SERIAL PRIMARY KEY,
        space_id INT NOT NULL REFERENCES lifeos.spaces(id),
        name TEXT NOT NULL,
        stage TEXT NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead','meeting','proposal','contract','lost')),
        note TEXT,
        archived_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,

      // Pul: har bir yozuv bitta bo'limga tegishli. O'tkazma ikki yozuv (chiqim + kirim), peer_id bilan bog'langan.
      // Loyiha foydasi = income - expense; o'tkazmalar tushum yoki xarajat hisoblanmaydi.
      `CREATE TABLE IF NOT EXISTS lifeos.money_entries (
        id SERIAL PRIMARY KEY,
        space_id INT NOT NULL REFERENCES lifeos.spaces(id),
        day DATE NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('income','expense','transfer_in','transfer_out')),
        amount NUMERIC NOT NULL CHECK (amount > 0),
        category TEXT,
        note TEXT,
        qty INT CHECK (qty IS NULL OR qty >= 0),
        client_id INT REFERENCES lifeos.clients(id),
        peer_id INT,
        voided_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      'CREATE INDEX IF NOT EXISTS money_space_day ON lifeos.money_entries (space_id, day)',

      'ALTER TABLE lifeos.tasks ADD COLUMN IF NOT EXISTS space_id INT REFERENCES lifeos.spaces(id)',
      'ALTER TABLE lifeos.tasks ADD COLUMN IF NOT EXISTS item_id INT REFERENCES lifeos.items(id)',
      'CREATE INDEX IF NOT EXISTS tasks_space ON lifeos.tasks (space_id)',
      'ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS space_id INT REFERENCES lifeos.spaces(id)',
      'ALTER TABLE lifeos.goals ADD COLUMN IF NOT EXISTS auto_source TEXT',

      // Boshlang'ich bosqichlar (faqat bo'sh bo'limga)
      `INSERT INTO lifeos.items (space_id, kind, title, body, position)
        SELECT s.id, 'step', v.title, v.body, v.pos FROM lifeos.spaces s,
        (VALUES ${LAUNCH_STEPS.map(([t, b], i) => `(${lit(t)}, ${lit(b)}, ${i + 1})`).join(', ')}) AS v(title, body, pos)
        WHERE s.key = 'masterclass' AND NOT EXISTS (SELECT 1 FROM lifeos.items i WHERE i.space_id = s.id AND i.kind = 'step')`,
      `INSERT INTO lifeos.items (space_id, kind, title, position)
        SELECT s.id, 'stage', v.title, v.pos FROM lifeos.spaces s,
        (VALUES ${LEARNING_STAGES.map((t, i) => `(${lit(t)}, ${i + 1})`).join(', ')}) AS v(title, pos)
        WHERE s.key = 'learning' AND NOT EXISTS (SELECT 1 FROM lifeos.items i WHERE i.space_id = s.id AND i.kind = 'stage')`,

      // Mavjud vazifalarni ko'chirish: loyiha yoki maqsad nomida bo'lim nomi bo'lsa, o'sha bo'limga.
      // O'rganish yo'nalishidagilar Bilim'ga. Qolganlari Umumiy vazifalarda qoladi.
      `UPDATE lifeos.tasks t SET space_id = s.id FROM lifeos.spaces s, (VALUES ${MATCH}) AS m(key, word)
        WHERE t.space_id IS NULL AND s.key = m.key AND (
          EXISTS (SELECT 1 FROM lifeos.projects p WHERE p.id = t.project_id AND p.title ILIKE '%' || m.word || '%')
          OR EXISTS (SELECT 1 FROM lifeos.goals g WHERE g.id = t.goal_id AND g.title ILIKE '%' || m.word || '%')
          OR t.title ILIKE '%' || m.word || '%')`,
      `UPDATE lifeos.tasks t SET space_id = s.id FROM lifeos.spaces s, lifeos.life_areas a
        WHERE t.space_id IS NULL AND s.key = 'learning' AND a.id = t.area_id AND a.key = 'learning'`,
      `UPDATE lifeos.goals g SET space_id = s.id FROM lifeos.spaces s, (VALUES ${MATCH}) AS m(key, word)
        WHERE g.space_id IS NULL AND s.key = m.key AND g.title ILIKE '%' || m.word || '%'`,
    ],
  },
  {
    version: 11,
    name: 'agency_money',
    statements: [
      // Mijoz: oylik to'lov valyutasi va usuli; to'lov kuni (bo'sh bo'lsa bo'lim sozlamasi, odatda 5-sana)
      'ALTER TABLE lifeos.clients ADD COLUMN IF NOT EXISTS pay_day SMALLINT CHECK (pay_day BETWEEN 1 AND 28)',
      "ALTER TABLE lifeos.clients ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'usd' CHECK (currency IN ('usd','uzs'))",
      "ALTER TABLE lifeos.clients ADD COLUMN IF NOT EXISTS method TEXT NOT NULL DEFAULT 'bank' CHECK (method IN ('cash','bank'))",
      // Pul yozuvi: asl summa va valyuta, kurs, naqd/naqdsiz; amount esa dollar ekvivalenti (yig'indilar uchun)
      "ALTER TABLE lifeos.money_entries ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'usd' CHECK (currency IN ('usd','uzs'))",
      "ALTER TABLE lifeos.money_entries ADD COLUMN IF NOT EXISTS method TEXT NOT NULL DEFAULT 'bank' CHECK (method IN ('cash','bank'))",
      'ALTER TABLE lifeos.money_entries ADD COLUMN IF NOT EXISTS amount_orig NUMERIC',
      'ALTER TABLE lifeos.money_entries ADD COLUMN IF NOT EXISTS rate NUMERIC',
      'ALTER TABLE lifeos.money_entries ADD COLUMN IF NOT EXISTS period TEXT',
      'UPDATE lifeos.money_entries SET amount_orig = amount WHERE amount_orig IS NULL',
      "UPDATE lifeos.money_entries SET period = to_char(day, 'YYYY-MM') WHERE client_id IS NOT NULL AND period IS NULL",
      'CREATE INDEX IF NOT EXISTS money_client_period ON lifeos.money_entries (client_id, period)',
      // Vazifa mijoz loyihasiga tegishli bo'lishi mumkin
      'ALTER TABLE lifeos.tasks ADD COLUMN IF NOT EXISTS client_id INT REFERENCES lifeos.clients(id)',
      'CREATE INDEX IF NOT EXISTS tasks_client ON lifeos.tasks (client_id)',
    ],
  },
  {
    version: 12,
    name: 'episodes',
    statements: [
      // Master-Class epizodlari: epizod, mehmon roadmapi qadamlari va savollar (epizodga bog'langan)
      'ALTER TABLE lifeos.items DROP CONSTRAINT IF EXISTS items_kind_check',
      "ALTER TABLE lifeos.items ADD CONSTRAINT items_kind_check CHECK (kind IN ('topic','note','content','step','stage','course','tool','date','plan','episode','roadmap','question'))",
      'ALTER TABLE lifeos.items ADD COLUMN IF NOT EXISTS parent_id INT REFERENCES lifeos.items(id)',
      'CREATE INDEX IF NOT EXISTS items_parent ON lifeos.items (parent_id)',
    ],
  },
  {
    version: 13,
    name: 'debts_planned',
    statements: [
      // Qarzlar (kim, qancha, qancha qoldi) va rejalashtirilgan to'lovlar. Qarz harakati kirim/xarajat hisoblanmaydi.
      `CREATE TABLE IF NOT EXISTS lifeos.debts (
        id SERIAL PRIMARY KEY,
        space_id INT NOT NULL REFERENCES lifeos.spaces(id),
        person TEXT NOT NULL,
        direction TEXT NOT NULL CHECK (direction IN ('owe','lent')),
        start_orig NUMERIC NOT NULL DEFAULT 0 CHECK (start_orig >= 0),
        currency TEXT NOT NULL DEFAULT 'uzs' CHECK (currency IN ('usd','uzs')),
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        archived_at TIMESTAMPTZ
      )`,
      `CREATE TABLE IF NOT EXISTS lifeos.planned (
        id SERIAL PRIMARY KEY,
        space_id INT NOT NULL REFERENCES lifeos.spaces(id),
        title TEXT NOT NULL,
        amount_orig NUMERIC CHECK (amount_orig IS NULL OR amount_orig > 0),
        currency TEXT NOT NULL DEFAULT 'uzs' CHECK (currency IN ('usd','uzs')),
        category TEXT,
        due_day DATE,
        done_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        archived_at TIMESTAMPTZ
      )`,
      'ALTER TABLE lifeos.money_entries DROP CONSTRAINT IF EXISTS money_entries_kind_check',
      "ALTER TABLE lifeos.money_entries ADD CONSTRAINT money_entries_kind_check CHECK (kind IN ('income','expense','transfer_in','transfer_out','debt_in','debt_out'))",
      'ALTER TABLE lifeos.money_entries ADD COLUMN IF NOT EXISTS debt_id INT REFERENCES lifeos.debts(id)',
    ],
  },
  {
    version: 14,
    name: 'prayer',
    statements: [
      // Namoz: kunlik belgilar va o'qilgan qazolar. Qarz = boshlang'ich (sozlamadan) + o'qilmagan − o'qilgan qazo.
      'ALTER TABLE lifeos.spaces DROP CONSTRAINT IF EXISTS spaces_kind_check',
      "ALTER TABLE lifeos.spaces ADD CONSTRAINT spaces_kind_check CHECK (kind IN ('agency','product','content','launch','finance','habits','goals','family','tools','learning','basic','prayer'))",
      `INSERT INTO lifeos.spaces (key, name, grp, kind, color, icon, sort_order)
        SELECT 'namoz', 'Namoz', 'hayot', 'prayer', '#14B8A6', '☾', COALESCE((SELECT MAX(sort_order) FROM lifeos.spaces WHERE grp = 'hayot'), 0) + 1
        WHERE NOT EXISTS (SELECT 1 FROM lifeos.spaces WHERE kind = 'prayer')
        ON CONFLICT (key) DO NOTHING`,
      `CREATE TABLE IF NOT EXISTS lifeos.prayer_log (
        day DATE NOT NULL,
        prayer TEXT NOT NULL CHECK (prayer IN ('fajr','dhuhr','asr','maghrib','isha')),
        status TEXT NOT NULL CHECK (status IN ('prayed','missed')),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (day, prayer)
      )`,
      `CREATE TABLE IF NOT EXISTS lifeos.prayer_qaza (
        id SERIAL PRIMARY KEY,
        prayer TEXT NOT NULL CHECK (prayer IN ('fajr','dhuhr','asr','maghrib','isha')),
        n INT NOT NULL DEFAULT 1 CHECK (n BETWEEN 1 AND 1000),
        day DATE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`,
      'CREATE INDEX IF NOT EXISTS prayer_qaza_day ON lifeos.prayer_qaza (day)',
    ],
  },
  {
    version: 15,
    name: 'learning_tests',
    statements: [
      // Bilim: har bosqichning amaliy sinovi (body) va yopilgandagi isbot (proof). Tayyor bosqichlar yangi tartibga o'tadi,
      // faqat nomi o'zgartirilmagan bo'lsa; vazifalar va yopilgan holat saqlanadi.
      'ALTER TABLE lifeos.items ADD COLUMN IF NOT EXISTS proof TEXT',
      `UPDATE lifeos.items SET title = 'Mijoz va offer', position = 1, body = COALESCE(body, '5 ta mijoz bilan intervyu qiling va ularning o''z so''zlari bilan bitta offer yozing.'), updated_at = now() WHERE kind = 'stage' AND title = 'Offer va customer research' AND space_id IN (SELECT id FROM lifeos.spaces WHERE kind = 'learning')`,
      `UPDATE lifeos.items SET title = 'Voronka va unit-ekonomika', position = 2, body = COALESCE(body, 'Bitta mijoz uchun CAC, LTV va zararsiz CPL''ni hisoblang.'), updated_at = now() WHERE kind = 'stage' AND title = 'Asoslar: voronka, unit-ekonomika' AND space_id IN (SELECT id FROM lifeos.spaces WHERE kind = 'learning')`,
      `UPDATE lifeos.items SET title = 'Meta Ads tuzilmasi', position = 3, body = COALESCE(body, 'Yozma gipoteza va to''xtatish qoidasi bilan bitta kampaniya ishga tushiring.'), updated_at = now() WHERE kind = 'stage' AND title = 'Meta Ads: tuzilma va kampaniyalar' AND space_id IN (SELECT id FROM lifeos.spaces WHERE kind = 'learning')`,
      `UPDATE lifeos.items SET title = 'Kreativ strategiya va auksion', position = 4, body = COALESCE(body, '5 ta kreativni hook rate, hold rate va CPM bo''yicha sinang va xulosa yozing.'), updated_at = now() WHERE kind = 'stage' AND title = 'Auksion, CPM va kreativ strategiya' AND space_id IN (SELECT id FROM lifeos.spaces WHERE kind = 'learning')`,
      `UPDATE lifeos.items SET title = 'Analitika', position = 5, body = COALESCE(body, 'Bitta mijoz voronkasida pul qayerda yo''qolishini toping: CPL → CPQL → sotuv.'), updated_at = now() WHERE kind = 'stage' AND title = 'Analitika: CPQL, CAC, LTV' AND space_id IN (SELECT id FROM lifeos.spaces WHERE kind = 'learning')`,
      `UPDATE lifeos.items SET title = 'Strategiya', position = 6, body = COALESCE(body, '3 ta real mijoz uchun to''liq strategiya yozing va himoya qiling.'), updated_at = now() WHERE kind = 'stage' AND title = 'Strategiya yozish: 3 ta real mijoz' AND space_id IN (SELECT id FROM lifeos.spaces WHERE kind = 'learning')`,
    ],
  },
  {
    version: 16,
    name: 'learning_road',
    statements: [
      // Bilim xaritasi: har bosqichda darslar (lesson, parent_id = bosqich). Faqat darsi yo'q tayyor bosqichlarga qo'shiladi;
      // bosqich allaqachon yopilgan bo'lsa, darslari ham yopilgan bo'ladi.
      'ALTER TABLE lifeos.items DROP CONSTRAINT IF EXISTS items_kind_check',
      "ALTER TABLE lifeos.items ADD CONSTRAINT items_kind_check CHECK (kind IN ('topic','note','content','step','stage','course','tool','date','plan','episode','roadmap','question','lesson'))",
      `INSERT INTO lifeos.items (space_id, kind, title, position, parent_id, done_at)
        SELECT s.space_id, 'lesson', v.title, v.pos, s.id, s.done_at
        FROM lifeos.items s JOIN (VALUES ('Mijoz va offer', 'Mijoz muammosi', 1), ('Mijoz va offer', 'Custdev suhbati', 2), ('Mijoz va offer', 'Offer tuzilmasi', 3), ('Voronka va unit-ekonomika', 'Voronka bosqichlari', 1), ('Voronka va unit-ekonomika', 'CAC va LTV', 2), ('Voronka va unit-ekonomika', 'Zararsiz CPL', 3), ('Meta Ads tuzilmasi', 'Kampaniya maqsadi', 1), ('Meta Ads tuzilmasi', 'Auditoriya va byudjet', 2), ('Meta Ads tuzilmasi', 'Gipoteza va to''xtatish qoidasi', 3), ('Kreativ strategiya va auksion', 'Auksion va CPM', 1), ('Kreativ strategiya va auksion', 'Hook va hold rate', 2), ('Kreativ strategiya va auksion', 'Kreativ test tizimi', 3), ('Analitika', 'CPL''dan CPQL''gacha', 1), ('Analitika', 'Lid sifati va sotuv', 2), ('Analitika', 'Hisobot va xulosa', 3), ('Strategiya', 'Bozor va raqobat', 1), ('Strategiya', 'Media-plan', 2), ('Strategiya', 'Strategiyani himoya qilish', 3)) AS v(stage, title, pos) ON v.stage = s.title
        WHERE s.kind = 'stage' AND s.archived_at IS NULL
          AND s.space_id IN (SELECT id FROM lifeos.spaces WHERE kind = 'learning')
          AND NOT EXISTS (SELECT 1 FROM lifeos.items l WHERE l.parent_id = s.id AND l.kind = 'lesson')`,
    ],
  },
  {
    version: 17,
    name: 'remove_family',
    statements: [
      // Oila bo'limi olib tashlandi: vazifalari Umumiy vazifalarga o'tadi, bo'lim arxivlanadi (ma'lumot o'chirilmaydi).
      "UPDATE lifeos.tasks SET space_id = NULL, item_id = NULL WHERE space_id IN (SELECT id FROM lifeos.spaces WHERE kind = 'family')",
      "UPDATE lifeos.spaces SET archived_at = now() WHERE kind = 'family' AND archived_at IS NULL",
    ],
  },
  {
    version: 18,
    name: 'planned_direction',
    statements: [
      // Rejadagi pul ikki yo'nalishda: 'out' to'lanishi kerak, 'in' kutilayotgan kirim
      "ALTER TABLE lifeos.planned ADD COLUMN IF NOT EXISTS direction TEXT NOT NULL DEFAULT 'out' CHECK (direction IN ('in','out'))",
    ],
  },
  {
    version: 19,
    name: 'money_exchange',
    statements: [
      // O'z hisoblari orasida ayirboshlash: ikki yozuv (berildi, olindi), kirim/xarajatga kirmaydi
      'ALTER TABLE lifeos.money_entries DROP CONSTRAINT IF EXISTS money_entries_kind_check',
      "ALTER TABLE lifeos.money_entries ADD CONSTRAINT money_entries_kind_check CHECK (kind IN ('income','expense','transfer_in','transfer_out','debt_in','debt_out','exchange_in','exchange_out'))",
    ],
  },
  {
    version: 20,
    name: 'close_adpulce',
    statements: [
      // AdPulce Agency yopildi (2027-01-02). Mijoz, vazifa va pul yozuvlari o'z joyida qoladi, Sozlamalardan qayta ochiladi.
      "UPDATE lifeos.spaces SET archived_at = now() WHERE key = 'adpulce' AND archived_at IS NULL",
    ],
  },
  {
    version: 21,
    name: 'archive_masterclass',
    statements: [
      // Master-Class hozircha arxivda (2027-01-02). Epizodlar, vazifalar va pul yozuvlari o'z joyida qoladi, Sozlamalardan qayta ochiladi.
      "UPDATE lifeos.spaces SET archived_at = now() WHERE key = 'masterclass' AND archived_at IS NULL",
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
