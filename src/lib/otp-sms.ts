import { randomUUID } from 'node:crypto';
import { ensure } from './validation';

export function smsConfiguration() {
  const ideKey = process.env.IDEKAVAN_API_KEY?.trim();
  const sender = process.env.IDEKAVAN_SENDER?.trim();
  if (ideKey || sender) {
    return ideKey && sender && /^98\d{6,13}$/.test(sender)
      ? { provider: 'idekavan' as const, apiKey: ideKey, sender }
      : null;
  }
  const apiKey = process.env.KAVENEGAR_API_KEY?.trim();
  const template =
    process.env.KAVENEGAR_TEMPLATE?.trim() || process.env.KAVENEGAR_OTP_TEMPLATE?.trim();
  return apiKey && template ? { provider: 'kavenegar' as const, apiKey, template } : null;
}

export async function sendSmsCode(
  sms: NonNullable<ReturnType<typeof smsConfiguration>>,
  phone: string,
  code: string,
) {
  const rejected = 'ارسال پیامک انجام نشد. دوباره تلاش کنید.';
  const options = {
    method: 'POST',
    redirect: 'error' as const,
    signal: AbortSignal.timeout(15_000),
  };
  if (sms.provider === 'idekavan') {
    const res = await fetch('https://api.m.idekavan.com/api/message/send', {
      ...options,
      headers: { 'Content-Type': 'application/json', 'X-API-Key': sms.apiKey },
      body: JSON.stringify([
        {
          SourceAddress: sms.sender,
          DestinationAddress: '98' + phone.slice(1),
          MessageText: `کد ورود به ویتکو: ${code}\nاعتبار کد: ۵ دقیقه`,
          DataCoding: 8,
          udh: randomUUID(),
        },
      ]),
    });
    const result = (await res.json()) as {
      succeeded?: boolean;
      resultCode?: number;
      data?: unknown;
    };
    const id = Array.isArray(result.data) ? result.data[0] : undefined;
    const accepted =
      res.ok &&
      result.succeeded === true &&
      result.resultCode === 100 &&
      typeof id === 'string' &&
      id.trim() !== '' &&
      !/^(?:-\d+|\d{1,3})$/.test(id.trim());
    if (!accepted) {
      const recipientStatus = String(id ?? '');
      console.warn('Idekavan rejected an OTP send', {
        httpStatus: res.status,
        resultCode: Number.isInteger(result.resultCode) ? result.resultCode : undefined,
        recipientStatus: /^(?:0|-\d{1,3})$/.test(recipientStatus) ? recipientStatus : undefined,
      });
    }
    ensure(accepted, rejected, 502);
    return;
  }
  const res = await fetch(
    `https://api.kavenegar.com/v1/${encodeURIComponent(sms.apiKey)}/verify/lookup.json`,
    {
      ...options,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ receptor: phone, token: code, template: sms.template }),
    },
  );
  const result = await res.json();
  ensure(res.ok && result.return?.status === 200, rejected, 502);
}
