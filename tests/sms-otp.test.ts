import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { sendCode, smsAvailable, verifyCode } from '../src/lib/auth';
import { database, one } from '../src/lib/database';
import { AppError } from '../src/lib/validation';

const dir = mkdtempSync(join(tmpdir(), 'vitco-sms-'));
process.env.DATABASE_PATH = join(dir, 'test.sqlite');
after(() => {
  database().close();
  rmSync(dir, { recursive: true, force: true });
});

test('Vitrin Café OTP template sends six digits, limits resends, and expires after five minutes', async (t) => {
  process.env.IDEKAVAN_API_KEY = '';
  process.env.IDEKAVAN_SENDER = '';
  process.env.KAVENEGAR_API_KEY = 'test-only-key';
  process.env.KAVENEGAR_TEMPLATE = '';
  process.env.KAVENEGAR_OTP_TEMPLATE = 'otp';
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

test('Idekavan delivers Vitco’s access code using the registered sender and rejects per-message failures', async (t) => {
  process.env.IDEKAVAN_API_KEY = 'test-only-idekavan-key';
  process.env.IDEKAVAN_SENDER = '';
  assert.equal(smsAvailable(), false);
  process.env.IDEKAVAN_SENDER = '9890000000';
  assert.equal(smsAvailable(), true);
  const acceptedPhone = '09120000001';
  const rejectedPhone = '09120000002';
  let sentCode = '';
  const send = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.m.idekavan.com/api/message/send');
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.equal(new Headers(init.headers).get('x-api-key'), 'test-only-idekavan-key');
    const [message] = JSON.parse(String(init.body));
    assert.equal(message.SourceAddress, '9890000000');
    assert.equal(message.DataCoding, 8);
    assert.match(message.udh, /^[\da-f-]{36}$/i);
    const code = message.MessageText.match(/^کد ورود به ویتکو: (\d{6})\n/);
    assert.ok(code);
    const accepted = message.DestinationAddress === '98' + acceptedPhone.slice(1);
    if (accepted) sentCode = code[1];
    else assert.equal(message.DestinationAddress, '98' + rejectedPhone.slice(1));
    return Response.json({
      succeeded: true,
      resultCode: 100,
      data: [accepted ? '665dfab24e97da32b2a8f970' : '-18'],
    });
  });
  await sendCode(acceptedPhone, 'phone');
  verifyCode(acceptedPhone, 'phone', sentCode);
  await assert.rejects(
    sendCode(rejectedPhone, 'phone'),
    (error) => error instanceof AppError && error.status === 502,
  );
  assert.equal(one('SELECT 1 FROM auth_codes WHERE target=?', rejectedPhone), undefined);
  assert.equal(send.mock.callCount(), 2);
});
