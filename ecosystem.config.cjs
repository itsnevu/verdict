module.exports = {
  apps: [{
    name: 'quarn',
    script: 'npx',
    args: 'next start -p 3010',
    autorestart: true,
    max_restarts: 20,
    restart_delay: 2000,
    env: { NODE_ENV: 'production' },
  }],
}
