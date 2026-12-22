import { neon, types as neonTypes } from '@neondatabase/serverless';

// DATE -> 'YYYY-MM-DD' satr, NUMERIC/BIGINT -> son. Ikkala drayverda bir xil natija.
const PARSERS = {
  1082: (v) => v, // date
  1700: (v) => (v === null ? null : Number(v)), // numeric
  20: (v) => (v === null ? null : Number(v)), // int8
};

let driver;

async function getDriver() {
  if (driver) return driver;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL sozlanmagan');

  if (process.env.DB_DRIVER === 'pg') {
    // Lokal ishlab chiqish va testlar uchun oddiy Postgres
    const { default: pg } = await import('pg');
    for (const [oid, fn] of Object.entries(PARSERS)) pg.types.setTypeParser(Number(oid), fn);
    const pool = new pg.Pool({ connectionString: url, max: 4 });
    driver = {
      query: async (text, params = []) => (await pool.query(text, params)).rows,
      transaction: async (list) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const out = [];
          for (const [text, params] of list) out.push((await client.query(text, params || [])).rows);
          await client.query('COMMIT');
          return out;
        } catch (e) {
          await client.query('ROLLBACK');
          throw e;
        } finally {
          client.release();
        }
      },
      end: () => pool.end(),
    };
  } else {
    const typesConfig = {
      getTypeParser: (oid, format) => PARSERS[oid] || neonTypes.getTypeParser(oid, format),
    };
    // neon() umumiy `types` sozlamasini e'tiborsiz qoldiradi: u faqat har bir so'rovning o'z opsiyasidan o'qiladi.
    // Shuning uchun parserlar har bir so'rovga beriladi, aks holda DATE Date obyekti bo'lib keladi.
    const sql = neon(url);
    const opts = { types: typesConfig };
    driver = {
      query: (text, params = []) => sql.query(text, params, opts),
      transaction: (list) => sql.transaction(list.map(([text, params]) => sql.query(text, params || [], opts))),
      end: async () => {},
    };
  }
  return driver;
}

/** Bitta so'rov: qatorlar massivini qaytaradi. */
export async function query(text, params) {
  return (await getDriver()).query(text, params);
}

/** Bir nechta so'rov bitta tranzaksiyada: [[text, params], ...] -> har biri uchun qatorlar. */
export async function transaction(list) {
  return (await getDriver()).transaction(list);
}

export async function closeDb() {
  if (driver) await driver.end();
  driver = undefined;
}
