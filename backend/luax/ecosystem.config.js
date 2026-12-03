module.exports = {
  apps: [{
    name: 'openmun-backend',
    script: 'server.js',
    cwd: __dirname,
    // LUAX's system Node is 20 (end of life); releases run on the Node set here when starting PM2,
    // e.g. OPENMUN_NODE=/home/ubuntu/node/node-v24.14.0-linux-arm64/bin/node (see README).
    ...(process.env.OPENMUN_NODE && { interpreter: process.env.OPENMUN_NODE }),
    instances: 1,
    exec_mode: 'fork',
    max_memory_restart: '1G',
    restart_delay: 2000,
    max_restarts: 10,
    kill_timeout: 20_000,
    env: { NODE_ENV: 'production', HOST: '127.0.0.1', PORT: 3005 }
  }]
};
