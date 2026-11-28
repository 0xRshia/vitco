import { randomUUID } from 'node:crypto';
import { expect, test } from './fixtures';

test('platform CRM links partnership leads and account profiles in one workspace', async ({
  adminRequest,
  page,
  request: customer,
}) => {
  const email = `crm-${randomUUID()}@example.test`;
  const cafeName = 'کافه متقاضی همکاری ' + email.slice(4, 12);
  const registration = await customer.post('/api/auth/register', {
    data: { name: 'مشتری آزمایشی', email, password: 'Test-password-123' },
  });
  expect(registration.status(), await registration.text()).toBe(201);
  const { user } = await (await customer.get('/api/bootstrap')).json();
  const application = await customer.post('/api/contact-messages/partnership', {
    data: {
      name: 'مدیر کافه',
      contact: email,
      subject: cafeName,
      body: 'درخواست همکاری برای ثبت کافه داریم.',
    },
  });
  expect(application.status(), await application.text()).toBe(201);
  const { id: leadId } = await application.json();

  expect((await customer.get('/api/admin/crm/' + leadId)).status()).toBe(403);
  expect((await customer.get('/api/admin/users/' + user.id)).status()).toBe(403);
  await page.context().addCookies((await adminRequest.storageState()).cookies);
  await page.goto('/admin');
  const management = page.getByRole('navigation', { name: 'بخش‌های میز مدیریت' });
  await management.getByRole('link', { name: 'مشتریان و همکاری کافه‌ها' }).click();
  await expect(page.getByRole('heading', { name: 'مدیریت ارتباط با مشتریان' })).toBeVisible();

  const crm = page.getByRole('navigation', { name: 'بخش‌های مدیریت ارتباط با مشتریان' });
  const partnerships = crm.getByRole('link', { name: 'همکاری کافه‌ها' });
  const accounts = crm.getByRole('link', { name: 'حساب‌های کاربری' });
  await expect(partnerships).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: cafeName, exact: true }).click();
  await expect(page).toHaveURL('/admin/crm?lead=' + leadId);
  await expect(page.getByText('درخواست همکاری برای ثبت کافه داریم.')).toBeVisible();
  await page.getByLabel('مرحله همکاری').selectOption('won');
  await page.getByLabel('یادداشت پیگیری').fill('تماس با متقاضی انجام شد.');
  await page.getByRole('button', { name: 'ذخیره و ادامه' }).click();
  await expect(page.getByText('تماس با متقاضی انجام شد.', { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'پرونده همکاری', exact: true })
      .getByRole('link', { name: 'ثبت کافه و شعبه', exact: true }),
  ).toHaveAttribute('href', '/admin/cafe-onboarding');

  await accounts.click();
  await expect(accounts).toHaveAttribute('aria-current', 'page');
  const search = page.getByRole('searchbox', { name: 'جستجو با نام، ایمیل یا شماره همراه' });
  await search.fill(email);
  await search.press('Enter');
  const userSearch = '?q=' + encodeURIComponent(email);
  const canonical = '/admin/crm/users';
  await expect(page).toHaveURL(canonical + userSearch);
  const result = page.getByRole('link', { name: 'مشاهده حساب', exact: true });
  await expect(result).toHaveCount(1);
  await result.click();
  await expect(page).toHaveURL(canonical + '/' + user.id + userSearch);
  await expect(page.getByRole('heading', { name: 'مشتری آزمایشی', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'الگوی خرید مشتری' })).toBeVisible();
  await page.getByLabel('نام حساب').fill('مشتری ویرایش‌شده');
  await page.getByRole('button', { name: 'ذخیره و ادامه' }).click();
  await expect(page.getByRole('heading', { name: 'مشتری ویرایش‌شده', exact: true })).toBeVisible();

  await page.goto('/dashboard/admin/users/' + user.id + userSearch);
  await expect(page).toHaveURL(canonical + '/' + user.id + userSearch);
  await page.getByRole('link', { name: 'بازگشت به حساب‌ها' }).click();
  await expect(search).toHaveValue(email);
  await page.goto('/admin/users' + userSearch);
  await expect(page).toHaveURL(canonical + userSearch);
  await expect(search).toHaveValue(email);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
});
