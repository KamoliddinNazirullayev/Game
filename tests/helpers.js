// Testlar lokal Postgres'da ishlaydi: TEST_DATABASE_URL=postgres://... npm test
export const TEST_DB = process.env.TEST_DATABASE_URL;
if (TEST_DB) {
  process.env.DATABASE_URL = TEST_DB;
  process.env.DB_DRIVER = 'pg';
}
process.env.BOT_TOKEN = 'test-bot-token';
process.env.OWNER_ID = '42';
process.env.CRON_SECRET = 'cronsecret123';
process.env.APP_PASSWORD = 'correct horse battery';

export function fakeRes() {
  const res = {
    statusCode: 200, headers: {}, body: undefined, headersSent: false,
    status(c) { this.statusCode = c; return this; },
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    json(b) { this.body = b; this.headersSent = true; return this; },
    send(b) { this.body = b; this.headersSent = true; return this; },
  };
  return res;
}

export function fakeReq(path, { method = 'GET', body, headers = {}, query = {} } = {}) {
  const qs = new URLSearchParams(query).toString();
  return { method, url: `/api/${path}${qs ? '?' + qs : ''}`, headers, body, query: { ...query } };
}
