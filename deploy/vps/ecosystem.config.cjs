// pm2 for the Quarn site on the VPS, run as the non-root user `quarn` (see deploy/remote-deploy.sh).
// Env is read from /opt/quarn/shared/site.env on start/reload; that file is made by provision.sh, never committed.
// cwd goes through the current-site symlink, so a reload always uses the release that is live.
const fs = require('node:fs');

const ROOT = process.env.QUARN_ROOT || '/opt/quarn';

// KEY=VALUE per line; comments and blank lines skipped; one pair of surrounding quotes dropped
function loadEnv(file) {
  const env = {};
  for (const line of fs.readFileSync(`${ROOT}/shared/${file}`, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

module.exports = {
  apps: [{
    name: 'quarn',
    cwd: `${ROOT}/current-site`,
    script: 'node_modules/next/dist/bin/next',
    // 127.0.0.1 only: Caddy is the way in from the internet
    args: 'start -p 3010 -H 127.0.0.1',
    exec_mode: 'fork',
    instances: 1,
    max_memory_restart: '1G',
    kill_timeout: 8000,
    min_uptime: '10s',
    max_restarts: 10,
    time: true,
    env: { ...loadEnv('site.env'), NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', PORT: '3010' },
  }],
};
