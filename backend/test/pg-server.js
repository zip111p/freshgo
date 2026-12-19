// Starts a throw-away real PostgreSQL server (npm "embedded-postgres", ESM-only, hence dynamic import here).
// Used by Jest global setup and by the PoC runner; no Docker is required.
const { rmSync } = require('fs');
const { tmpdir } = require('os');
const { join } = require('path');

async function startServer(port = 54000 + Math.floor(Math.random() * 900)) {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dir = join(tmpdir(), 'freshgo-pg-' + process.pid + '-' + port); // created by the library
  const pg = new EmbeddedPostgres({
    databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false,
    onLog: () => {}, onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('freshgo');
  return {
    url: `postgres://postgres:postgres@localhost:${port}/freshgo`,
    stop: async () => { await pg.stop(); rmSync(dir, { recursive: true, force: true }); },
  };
}
module.exports = { startServer };
