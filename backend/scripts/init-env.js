/**
 * One-time local environment initializer.
 * Copies .env.example to .env and replaces the two secret placeholders with
 * cryptographically random values. Values are never printed.
 *
 *   node scripts/init-env.js
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const envPath = path.resolve(__dirname, '../.env');
const examplePath = path.resolve(__dirname, '../.env.example');

if (fs.existsSync(envPath)) {
  console.log('backend/.env already exists; leaving it unchanged.');
  process.exit(0);
}

let content = fs.readFileSync(examplePath, 'utf8');
const jwt = crypto.randomBytes(48).toString('base64url');
const admin = crypto.randomBytes(18).toString('base64url');

content = content.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${jwt}`);
content = content.replace(/^ADMIN_PASSWORD=.*$/m, `ADMIN_PASSWORD=${admin}`);

fs.writeFileSync(envPath, content, { mode: 0o600 });
console.log('Created backend/.env with generated JWT_SECRET and ADMIN_PASSWORD.');
console.log('Open backend/.env locally to read the admin password; it is not printed here.');
