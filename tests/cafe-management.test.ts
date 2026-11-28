import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { updateOwnedCafe, type cafeOnboardingOptions } from '../src/lib/cafe-management';
import { cafeById } from '../src/lib/commerce';
import { database, one, run } from '../src/lib/database';
import { adminApi } from '../src/lib/platform';
import type { User } from '../src/lib/types';

const dir = mkdtempSync(join(tmpdir(), 'vitco-cafe-management-'));
process.env.DATABASE_PATH = join(dir, 'test.sqlite');
process.env.PLATFORM_ADMIN_USER_ID = 'platform-admin';

const admin: User = {
  id: 'platform-admin',
  name: 'مدیر ویتکو',
  email: 'admin@example.test',
  phone: '',
  avatar: '',
  points: 0,
};
const owner: User = {
  ...admin,
  id: 'cafe-owner',
  name: 'مالک آزمون',
  email: 'owner@example.test',
  phone: '09123456781',
};
const other: User = { ...owner, id: 'other-owner', email: 'other@example.test', phone: '' };
const cafe = {
  name: 'کافه آزمون',
  description: 'معرفی کافه برای بررسی ثبت و ویرایش',
  city: 'تهران',
  address: 'تهران، خیابان آزمون',
  phone: '09123456789',
  opens: '08:00',
  closes: '22:00',
  capacity: 20,
  pickup: true,
  active: true,
  tables: [{ id: 'window', name: 'پنجره', seats: 2 }],
};
const path = ['admin', 'cafe-onboarding'];
const options = (filter: Record<string, string>) =>
  adminApi(admin, path, 'GET', {}, new URLSearchParams(filter)) as ReturnType<
    typeof cafeOnboardingOptions
  >;
const create = (input = {}) =>
  adminApi(admin, path, 'POST', { ...cafe, ...input }, new URLSearchParams()) as { id: string };

before(() => {
  const createdAt = new Date().toISOString();
  for (const { id, name, email, phone } of [admin, owner, other])
    run(
      'INSERT INTO users(id,name,email,phone,created_at) VALUES(?,?,?,?,?)',
      id,
      name,
      email,
      phone || null,
      createdAt,
    );
  for (const [id, email, kind, suspended] of [
    ['guest', 'guest@example.test', 'guest', 0],
    ['suspended', 'suspended@example.test', 'member', 1],
    ['demo-operator', null, 'member', 0],
  ] as const)
    run(
      'INSERT INTO users(id,name,email,account_kind,suspended,created_at) VALUES(?,?,?,?,?,?)',
      id,
      owner.name,
      email,
      kind,
      suspended,
      createdAt,
    );
});

after(() => {
  database().close();
  rmSync(dir, { recursive: true, force: true });
});

test('admin onboarding requires an active member and limits account search to eligible owners', () => {
  const lookup = new URLSearchParams({ q: owner.name });
  assert.throws(() => adminApi(owner, path, 'GET', {}, lookup), { status: 403 });
  assert.throws(() => adminApi(owner, path, 'POST', cafe, lookup), { status: 403 });
  assert.deepEqual(
    options({ q: owner.name }).owners.map(({ id }) => id),
    [owner.id, other.id],
  );
  assert.deepEqual(
    options({ q: '۰۹۱۲۳۴۵۶۷۸۱' }).owners.map(({ id }) => id),
    [owner.id],
  );
  assert.deepEqual(options({ q: '%%' }).owners, []);

  for (const owner_id of ['guest', 'suspended', 'demo-operator', 'missing'])
    assert.throws(() => create({ owner_id }), { status: 404 });
  assert.equal(
    one<{ total: number }>('SELECT COUNT(*) total FROM cafes WHERE name=?', cafe.name)?.total,
    0,
  );
});

test('branches attach to a same-owner main café and ownership stays fixed on owner edits', () => {
  const root = create({ owner_id: owner.id });
  const branch = create({ owner_id: owner.id, parent_id: root.id, name: 'شعبه آزمون' });
  assert.equal(cafeById(root.id).owner_id, owner.id);
  assert.equal(cafeById(branch.id).parent_id, root.id);
  assert.deepEqual(
    options({ owner_id: owner.id }).parents.map(({ id }) => id),
    [root.id],
  );
  assert.throws(() => create({ owner_id: other.id, parent_id: root.id }), { status: 400 });
  assert.throws(() => create({ owner_id: owner.id, parent_id: branch.id }), { status: 400 });
  assert.throws(() => updateOwnedCafe(other, { ...cafe, id: branch.id }), { status: 403 });

  assert.deepEqual(
    updateOwnedCafe(owner, {
      ...cafe,
      id: branch.id,
      name: 'نام جدید شعبه',
      owner_id: other.id,
      parent_id: '',
    }),
    branch,
  );
  const edited = cafeById(branch.id);
  assert.equal(edited.name, 'نام جدید شعبه');
  assert.equal(edited.owner_id, owner.id);
  assert.equal(edited.parent_id, root.id);
});
