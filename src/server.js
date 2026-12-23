import { loadConfig } from './config.js';
import { createApp } from './app.js';

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
createApp(config).app.listen(config.port, (err) => {
  if (err) throw err;
  console.log(`Sito attivo su http://localhost:${config.port} (admin: /admin)`);
});
