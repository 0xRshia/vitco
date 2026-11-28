import { randomUUID } from 'node:crypto';
import { cafeHours } from './cafe-access';
import { cafeFeatures } from './cafe-features';
import { cafeById, ownerCafe } from './commerce';
import { all, one, run, transaction } from './database';
import { latin, today } from './format';
import { ensureTableCanDisable } from './table-states';
import type { Cafe, CafeTable, Reservation, User } from './types';
import * as v from './validation';

export type CafeOwnerAccount = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};
export type ParentCafeOption = Pick<Cafe, 'id' | 'name' | 'city' | 'address'>;

const activeMember =
  "account_kind='member' AND suspended=0 AND (COALESCE(email,'')<>'' OR COALESCE(phone,'')<>'')";

export function cafeOnboardingOptions(params: URLSearchParams) {
  const query = latin((params.get('q') || '').trim().slice(0, 254));
  const term = '%' + query.replace(/[\\%_]/g, '\\$&') + '%';
  const ownerId = v.text(params.get('owner_id') || '', 'حساب مالک', 0, 100);
  return {
    owners:
      query.length >= 2
        ? all<CafeOwnerAccount>(
            `SELECT id,name,email,phone FROM users WHERE ${activeMember}
             AND (name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')
             ORDER BY name,id LIMIT 25`,
            term,
            term,
            term,
          )
        : [],
    parents: ownerId
      ? all<ParentCafeOption>(
          `SELECT id,name,city,address FROM cafes WHERE owner_id=? AND parent_id IS NULL AND is_demo=0
           ORDER BY name,id`,
          ownerId,
        )
      : [],
  };
}

function cafeTables(value: unknown): CafeTable[] {
  const tables = v.list(value, 50).map((value) => {
    const table = v.object(value);
    return {
      id: v.text(table.id, 'شناسه میز', 1, 100),
      name: v.text(table.name, 'نام میز', 1, 80),
      seats: v.integer(table.seats, 'ظرفیت میز', 1, 20),
      vip: v.flag(table.vip),
      enabled: table.enabled !== false,
    };
  });
  v.ensure(
    new Set(tables.map((table) => table.id)).size === tables.length &&
      new Set(tables.map((table) => table.name)).size === tables.length,
    'نام و شناسه میزها نباید تکراری باشند.',
  );
  return tables;
}

function cafeFields(input: Record<string, unknown>, existing?: Cafe) {
  const tables = cafeTables(input.tables ?? existing?.tables ?? []);
  if (tables.some((table) => table.vip) && !(existing && cafeFeatures(existing.id).vip_tables))
    v.ensure(
      tables.every(
        (table) => !table.vip || existing?.tables.some((old) => old.id === table.id && old.vip),
      ),
      'امکان میز ویژه برای این شعبه فعال نیست.',
      409,
    );
  const images = v.galleryImages(input.images ?? existing?.images ?? []);
  const opens = v.time(input.opens);
  const closes = v.time(input.closes);
  v.ensure(opens < closes, 'ساعت پایان باید بعد از شروع باشد.');
  const amenities = v.list(input.amenities ?? [], 7).map((item) => v.text(item, 'امکانات', 1, 30));
  v.ensure(
    amenities.every((item) =>
      ['wifi', 'music', 'smoking', 'outdoor', 'parking', 'work', 'family'].includes(item),
    ),
    'امکانات معتبر نیست.',
  );
  const capacity = v.integer(input.capacity, 'ظرفیت', 1, 500);
  const active = v.flag(input.active);
  const values = [
    v.text(input.name, 'نام کافه', 2, 100),
    v.text(input.description, 'توضیحات', 5, 2000),
    v.text(input.city, 'شهر', 2, 60),
    v.text(input.address, 'آدرس', 5, 500),
    v.phone(input.phone),
    v.imagePath(input.image),
    JSON.stringify(amenities),
    v.coordinate(input.latitude, -90, 90),
    v.coordinate(input.longitude, -180, 180),
    opens,
    closes,
    capacity,
    0,
    Number(v.flag(input.pickup)),
    0,
    Number(active),
    images,
    JSON.stringify(tables),
    v.integer(
      input.invoice_discount_percent ?? existing?.invoice_discount_percent ?? 0,
      'درصد تخفیف حضوری',
      0,
      99,
    ),
    v.imagePath(input.logo ?? existing?.logo),
  ];
  return { values, tables, opens, closes, active, capacity };
}

export function createManagedCafe(input: Record<string, unknown>) {
  const ownerId = v.text(input.owner_id, 'حساب مالک', 1, 100);
  const parentId = v.text(input.parent_id ?? '', 'کافه اصلی', 0, 100);
  const { values } = cafeFields(input);
  const id = randomUUID();
  return transaction(() => {
    v.ensure(
      one(`SELECT 1 FROM users WHERE id=? AND ${activeMember}`, ownerId),
      'یک حساب فعال ویتکو را برای مالک کافه انتخاب کنید.',
      404,
    );
    if (parentId) {
      const parent = cafeById(parentId);
      v.ensure(
        parent.owner_id === ownerId && !parent.parent_id && !parent.is_demo,
        'برای شعبه، یکی از کافه‌های اصلی همین مالک را انتخاب کنید.',
      );
    }
    run(
      `INSERT INTO cafes (name,description,city,address,phone,image,amenities,latitude,longitude,
         opens,closes,capacity,delivery,pickup,delivery_fee,active,images,tables,invoice_discount_percent,
         logo,id,owner_id,parent_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ...values,
      id,
      ownerId,
      parentId || null,
    );
    return { id };
  });
}

export function updateOwnedCafe(user: User, input: Record<string, unknown>) {
  const id = v.text(input.id, 'کافه', 1, 100);
  return transaction(() => {
    const existing = ownerCafe(user, id);
    if (existing.parent_id) {
      const parent = ownerCafe(user, existing.parent_id);
      v.ensure(!parent.parent_id && !parent.is_demo, 'برای شعبه یک کافه اصلی انتخاب کنید.');
    }
    const { values, tables, opens, closes, active, capacity } = cafeFields(input, existing);
    const bookings = all<Reservation>(
      "SELECT * FROM reservations WHERE cafe_id=? AND status IN ('pending','confirmed') AND date>=?",
      id,
      today(),
    ).filter(
      (booking) =>
        Date.parse(booking.date + 'T' + booking.time + ':00+03:30') + 3600000 > Date.now(),
    );
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    for (const booking of bookings) {
      if (booking.table_id)
        v.ensure(
          tables.some(
            (table) =>
              table.id === booking.table_id &&
              table.seats >= booking.guests &&
              table.enabled !== false,
          ),
          'میز دارای رزرو فعال را نمی‌توان حذف کرد یا ظرفیت آن را کاهش داد.',
          409,
        );
      const hours = cafeHours({ ...existing, opens, closes }, booking.date);
      v.ensure(
        minutes(booking.time) >= minutes(hours.opens) &&
          minutes(booking.time) + 60 <= minutes(hours.closes),
        'ساعت کاری جدید نباید رزروهای فعال را خارج از ساعت پذیرش قرار دهد.',
        409,
      );
      const occupancy = bookings
        .filter(
          (record) =>
            record.date === booking.date &&
            Math.abs(minutes(record.time) - minutes(booking.time)) < 60,
        )
        .reduce((sum, record) => sum + record.guests, 0);
      v.ensure(
        capacity >= occupancy,
        'ظرفیت کافه نمی‌تواند کمتر از مهمانان رزروهای فعال باشد.',
        409,
      );
    }
    run(
      `UPDATE cafes SET name=?,description=?,city=?,address=?,phone=?,image=?,amenities=?,latitude=?,
         longitude=?,opens=?,closes=?,capacity=?,delivery=?,pickup=?,delivery_fee=?,active=?,images=?,
         tables=?,invoice_discount_percent=?,logo=? WHERE id=? AND owner_id=?`,
      ...values,
      id,
      user.id,
    );
    for (const previous of existing.tables) {
      const enabled = tables.some((table) => table.id === previous.id && table.enabled !== false);
      if (active && enabled) continue;
      if (!enabled && previous.enabled !== false) ensureTableCanDisable(id, previous);
      const now = new Date().toISOString();
      run(
        "UPDATE table_codes SET revoked_at=? WHERE cafe_id=? AND table_id=? AND revoked_at=''",
        now,
        id,
        previous.id,
      );
      run(
        "UPDATE cashier_calls SET status='cancelled',updated_at=? WHERE cafe_id=? AND table_id=? AND status IN ('pending','accepted')",
        now,
        id,
        previous.id,
      );
    }
    return { id };
  });
}
