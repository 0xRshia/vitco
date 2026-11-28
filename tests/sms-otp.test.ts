import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sendCode, smsAvailable, verifyCode } from '../src/lib/auth';
import { database, one } from '../src/lib/database';
import { AppError } from '../src/lib/validation';

test('Vitrin Café OTP template sends six digits, limits resends, and expires after five minutes', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'vitco-sms-'));
  process.env.DATABASE_PATH = join(dir, 'test.sqlite');
  process.env.KAVENEGAR_API_KEY = 'test-only-key';
  process.env.KAVENEGAR_TEMPLATE = '';
  process.env.KAVENEGAR_OTP_TEMPLATE = 'otp';
  t.after(() => {
    database().close();
    rmSync(dir, { recursive: true, force: true });
  });
  const endpoint = 'https://api.kavenegar.com/v1/test-only-key/verify/lookup.json';
  const phone = '09120000000';
  let code = '';
  const send = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, endpoint);
    assert.equal(init.method, 'POST');
    const fields = init.body as URLSearchParams;
    assert.equal(fields.get('template'), 'otp');
    assert.equal(fields.get('receptor'), phone);
    code = fields.get('token') || '';
    assert.match(code, /^\d{6}$/);
    return Response.json({ return: { status: 200 } });
  });

  assert.equal(smsAvailable(), true);
  const startedAt = Date.now();
  await sendCode(phone, 'phone');
  const row = one<{ expires: number }>(
    "SELECT expires FROM auth_codes WHERE target=? AND purpose='phone'",
    phone,
  );
  assert.ok(row && row.expires >= startedAt + 300_000 && row.expires <= Date.now() + 300_000);
  await assert.rejects(
    sendCode(phone, 'phone', 'profile-account'),
    (error) => error instanceof AppError && error.status === 429,
  );
  assert.equal(send.mock.callCount(), 1);
  verifyCode(phone, 'phone', code);
  assert.throws(() => verifyCode(phone, 'phone', code), AppError);
});
