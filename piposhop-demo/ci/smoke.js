const { spawn } = require('child_process');
const http = require('http');

const PORT = process.env.PORT || 3000;
const env = Object.assign({}, process.env, {
  SECRET: 'ci-secret',
  BASE_URL: `http://localhost:${PORT}`,
  CLIENT_ID: 'ci-client',
  CLIENT_SECRET: 'ci-secret',
  ISSUER_BASE_URL: 'http://example.com',
  PORT: String(PORT),
});

const child = spawn(process.execPath, ['server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.pipe(process.stdout);
child.stderr.pipe(process.stderr);

let attempts = 0;
const maxAttempts = 20;

function check() {
  attempts++;
  const req = http.get({ hostname: '127.0.0.1', port: PORT, path: '/', timeout: 2000 }, (res) => {
    if (res.statusCode && res.statusCode >= 200 && res.statusCode < 400) {
      console.log('Smoke check OK', res.statusCode);
      child.kill('SIGTERM');
      process.exit(0);
    } else {
      if (attempts >= maxAttempts) {
        console.error('Smoke check failed: status', res.statusCode);
        child.kill('SIGTERM');
        process.exit(2);
      } else {
        setTimeout(check, 500);
      }
    }
  });
  req.on('error', (err) => {
    if (attempts >= maxAttempts) {
      console.error('Smoke check failed:', err.message);
      child.kill('SIGTERM');
      process.exit(3);
    } else {
      setTimeout(check, 500);
    }
  });
}

setTimeout(check, 500);

process.on('exit', () => {
  try { child.kill('SIGTERM'); } catch (e) {}
});
