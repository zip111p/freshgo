const { startServer } = require('./pg-server');
module.exports = async () => {
  const srv = await startServer();
  globalThis.__FRESHGO_PG__ = srv;
  process.env.TEST_DATABASE_URL = srv.url;
};
