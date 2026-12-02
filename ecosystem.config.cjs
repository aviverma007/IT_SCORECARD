/* PM2: keeps the scorecard running and restarts it after crashes / reboots.
   npm i -g pm2   (Windows: also  npm i -g pm2-windows-startup && pm2-startup install)
   pm2 start ecosystem.config.cjs && pm2 save */
module.exports = {
  apps: [{
    name: "it-scorecard",
    cwd: "./backend",
    script: "src/server.js",
    env: { NODE_ENV: "production" },
    max_memory_restart: "400M",
    out_file: "../logs/out.log",
    error_file: "../logs/error.log",
    time: true,
  }],
};
