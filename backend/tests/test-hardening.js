/* Security & Hardening verification suite (in-process) */
const { createApp } = require('../src/app');
const { rateLimit } = require('../src/middleware/rateLimit');

let passed = 0;
let failed = 0;

function ok(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name} ${detail}`);
  }
}

async function runHardeningTests() {
  console.log('\n--- Running Phase 7 Hardening & Security Tests ---');

  try {
    // 1. App initialization and security configuration
    const app = createApp();
    ok('createApp() initializes successfully without errors', typeof app === 'function');
    ok('x-powered-by is disabled on express app', app.get('x-powered-by') === false);
    ok('trust proxy is configured for reverse proxy / cloud load balancer', app.get('trust proxy') === 1);

    // 2. Unit testing the rateLimit middleware directly in-process
    const testLimiter = rateLimit({
      windowMs: 1000,
      max: 3,
      message: 'Rate limit test reached.',
      errorCode: 'TEST_RATE_LIMIT',
    });

    const mockIp = '192.168.1.100';
    let lastError = null;

    function runReq() {
      return new Promise((resolve) => {
        const req = {
          headers: {},
          socket: { remoteAddress: mockIp },
        };
        const res = {
          headers: {},
          setHeader(name, val) {
            this.headers[name] = val;
          },
        };
        lastError = null;
        testLimiter(req, res, (err) => {
          if (err) lastError = err;
          resolve({ req, res, err });
        });
      });
    }

    // Call 1
    const r1 = await runReq();
    ok('Request 1 succeeds under limit', !r1.err);
    ok('RateLimit-Limit header set to 3', r1.res.headers['RateLimit-Limit'] === 3);
    ok('RateLimit-Remaining decrements to 2', r1.res.headers['RateLimit-Remaining'] === 2);

    // Call 2
    const r2 = await runReq();
    ok('Request 2 succeeds under limit', !r2.err);
    ok('RateLimit-Remaining decrements to 1', r2.res.headers['RateLimit-Remaining'] === 1);

    // Call 3
    const r3 = await runReq();
    ok('Request 3 succeeds at threshold', !r3.err);
    ok('RateLimit-Remaining decrements to 0', r3.res.headers['RateLimit-Remaining'] === 0);

    // Call 4 (Should trigger rate limiter!)
    const r4 = await runReq();
    ok('Request 4 triggers rate limiter with AppError', !!r4.err);
    ok('Error status is 429 Too Many Requests', r4.err?.statusCode === 429);
    ok('Error code is TEST_RATE_LIMIT', r4.err?.code === 'TEST_RATE_LIMIT');
    ok('Retry-After header injected', typeof r4.res.headers['Retry-After'] === 'number');

    console.log(`\nPhase 7 Hardening: ${passed} passed, ${failed} failed.\n`);
  } catch (err) {
    console.error('Test run error:', err);
    process.exit(1);
  }
}

runHardeningTests();
