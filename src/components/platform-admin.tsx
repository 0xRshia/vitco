'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { adminAccountHref, adminCrmHref } from '@/lib/admin-links';
import { api, useApp, useResource } from '@/lib/client';
import { dateLabel, digits, money } from '@/lib/format';
import type { CafeFeatures, FeatureKey } from '@/lib/cafe-features';
import type {
  Article,
  ArticleBlock,
  ContactMessage,
  CustomerInsights,
  HomeCafePlacement,
  ManagedCafe,
  PlatformReview,
  PlatformUser,
  Testimonial,
} from '@/lib/platform';
import type { Order, Reservation, Ticket } from '@/lib/types';
import { ImageUpload } from './account';
import { AdminReport, ReportPeriodSelect } from './admin-report';
import type { AdminOverview } from '@/lib/admin-overview';
import { PartnerCrm } from './partner-crm';
import { paymentStatusLabels, paymentIsPending } from './payment-status';
import { PersianDateInput } from './persian-date';
import { PlatformCafeOnboarding } from './platform-cafe-onboarding';
import { Badge, Confirm, Empty, ErrorBox, Field, Form, Loading, LoginGate, PageTitle } from './ui';

const sections = [
  ['dashboard', 'خلاصه'],
  ['crm', 'مشتریان و همکاری کافه‌ها'],
  ['cafes', 'کافه‌ها و امکانات'],
  ['cafe-onboarding', 'ثبت کافه و شعبه'],
  ['placements', 'جایگاه‌های صفحه اول'],
  ['orders', 'سفارش‌ها'],
  ['payments', 'پرداخت'],
  ['articles', 'مجله'],
  ['testimonials', 'تجربه مشتریان'],
  ['reviews', 'دیدگاه‌ها'],
  ['messages', 'پیام‌ها'],
  ['tickets', 'پشتیبانی'],
] as const;
const featureLabels: Record<FeatureKey, string> = {
  vip_cafe: 'نشان کافه ویژه',
  vip_tables: 'میز ویژه',
  vip_menu: 'منوی ویژه',
  tour: 'تور مجازی',
  recommendations: 'پیشنهاد مکمل سفارش',
};

type PanelData = {
  overview?: AdminOverview;
  users?: PlatformUser[] | number;
  account?: PlatformUser;
  insights?: CustomerInsights;
  orders?:
    | number
    | Pick<
        Order,
        'id' | 'cafe_name' | 'kind' | 'status' | 'total' | 'payment_status' | 'created_at'
      >[];
  reservations?: Pick<Reservation, 'id' | 'cafe_name' | 'date' | 'time' | 'status' | 'guests'>[];
  cafes?: ManagedCafe[] | number;
  placements?: HomeCafePlacement[];
  articles?: Article[];
  categories?: string[];
  testimonials?: Testimonial[];
  reviews?: PlatformReview[];
  messages?: ContactMessage[];
  tickets?: (Ticket & { customer_name: string })[];
  unread?: number;
  sales?: Order[];
  order?: Order;
  gateway?: { enabled: boolean; configured: boolean; sandbox: boolean };
};

export function PlatformAdminView({
  section = 'dashboard',
  crmAccounts,
  userId,
}: {
  section?: string;
  crmAccounts: boolean;
  userId?: string;
}) {
  const { data } = useApp();
  if (!data?.user) return <LoginGate>{null}</LoginGate>;
  if (!data.platformAdmin) return <ErrorBox message="دسترسی میز مدیریت ویتکو مجاز نیست." />;
  const selected = sections.find(([path]) => path === section)?.[0] || 'dashboard';
  const isCrm = selected === 'crm';
  const isOnboarding = selected === 'cafe-onboarding';
  return (
    <>
      <PageTitle
        title={
          isCrm ? 'مدیریت ارتباط با مشتریان' : isOnboarding ? 'ثبت کافه و شعبه' : 'مدیریت ویتکو'
        }
      />
      <nav className="service-admin-nav" aria-label="بخش‌های میز مدیریت">
        {sections.map(([path, label]) => (
          <Link
            key={path}
            href={'/admin/' + path}
            aria-current={path === selected ? 'page' : undefined}
            className={'button ' + (path === selected ? 'primary' : 'secondary')}
          >
            {label}
          </Link>
        ))}
      </nav>
      {isCrm ? (
        <>
          <nav className="service-admin-nav" aria-label="بخش‌های مدیریت ارتباط با مشتریان">
            <Link
              href={adminAccountHref()}
              aria-current={crmAccounts ? 'page' : undefined}
              className={'button ' + (crmAccounts ? 'primary' : 'secondary')}
            >
              حساب‌های کاربری
            </Link>
            <Link
              href={adminCrmHref}
              aria-current={crmAccounts ? undefined : 'page'}
              className={'button ' + (crmAccounts ? 'secondary' : 'primary')}
            >
              همکاری کافه‌ها
            </Link>
          </nav>
          {crmAccounts ? (
            <PlatformPanel
              key={userId ? 'account-' + userId : 'accounts'}
              section="users"
              viewerId={data.user.id}
              userId={userId}
            />
          ) : (
            <PartnerCrm />
          )}
        </>
      ) : isOnboarding ? (
        <PlatformCafeOnboarding />
      ) : (
        <PlatformPanel key={selected} section={selected} viewerId={data.user.id} />
      )}
    </>
  );
}

function PlatformPanel({
  section,
  viewerId,
  userId,
}: {
  section: Exclude<(typeof sections)[number][0], 'crm' | 'cafe-onboarding'> | 'users';
  viewerId: string;
  userId?: string;
}) {
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState(''),
    [error, setError] = useState('');
  const [deletion, setDeletion] = useState<{ path: string; label: string } | null>(null);
  const { toast, refresh } = useApp();
  const router = useRouter();
  const searchParams = useSearchParams();
  const userQuery = searchParams.get('q') || '';
  const reportPeriod = searchParams.get('period') || 'week';
  const path = section === 'dashboard' ? 'admin' : 'admin/' + section;
  const searchQuery = section === 'users' ? userQuery : query;
  const recordId = userId || selected;
  const resource = useResource<PanelData>(
    path +
      (section === 'dashboard'
        ? '?period=' + encodeURIComponent(reportPeriod)
        : recordId
          ? '/' + encodeURIComponent(recordId)
          : searchQuery
            ? '?q=' + encodeURIComponent(searchQuery)
            : ''),
  );
  const data = resource.data;
  const save = async (path: string, method: string, input?: unknown) => {
    await api(path, method, input);
    toast('تغییر ثبت شد.');
    resource.reload();
  };
  const toggle = (path: string, input: unknown) => {
    setError('');
    void save(path, 'PATCH', input).catch((error) => setError(error.message));
  };
  if (resource.error) return <ErrorBox message={resource.error} retry={resource.reload} />;
  let panel: ReactNode;
  if (section === 'dashboard') {
    panel = (
      <>
        {data?.overview && <AdminReport report={data.overview} />}
        <h2 className="service-section">آمار کل ویتکو</h2>
        <div className="service-card-grid">
          {(
            [
              ['حساب‌های کاربری', data?.users, adminAccountHref()],
              ['کافه‌های عضو', data?.cafes, '/admin/cafes'],
              ['سفارش‌ها', data?.orders, '/admin/orders'],
              ['پیام‌های خوانده‌نشده', data?.unread, '/admin/messages'],
            ] as const
          ).map(([label, count, href]) => (
            <div className="panel" key={label}>
              <p>
                {href ? (
                  <Link className="text-link" href={href}>
                    {label}
                  </Link>
                ) : (
                  label
                )}
              </p>
              <h2>{digits(typeof count === 'number' ? count : 0)}</h2>
            </div>
          ))}
        </div>
      </>
    );
  } else if (section === 'users') {
    const account = data?.account;
    panel = userId ? (
      account?.id === userId && (
        <div className="panel">
          <Link className="button secondary" href={adminAccountHref(undefined, userQuery)}>
            بازگشت به حساب‌ها
          </Link>
          <h2>{account.name}</h2>
          <p>
            <bdi>{account.email || account.phone}</bdi>
          </p>
          <Form
            key={account.id}
            onSubmit={async (form) =>
              save(path + '/' + account.id, 'PATCH', { name: form.get('name') })
            }
          >
            <Field label="نام حساب">
              <input name="name" defaultValue={account.name} />
            </Field>
          </Form>
          {account.id !== viewerId && (
            <button
              className="button secondary"
              onClick={() => toggle(path + '/' + account.id, { suspended: !account.suspended })}
            >
              {account.suspended ? 'فعال‌سازی حساب' : 'تعلیق حساب'}
            </button>
          )}
          {data?.insights && <CustomerActivity insights={data.insights} />}
          <h3 className="service-section">سفارش‌های اخیر</h3>
          {Array.isArray(data?.orders) &&
            data.orders.map((order) => (
              <div className="list-row" key={order.id}>
                <span>
                  {order.cafe_name} · {dateLabel(order.created_at)}
                </span>
                <strong>{money(order.total)}</strong>
                <Badge status={order.status} />
              </div>
            ))}
          <h3 className="service-section">رزروهای اخیر</h3>
          {data?.reservations?.map((booking) => (
            <div className="list-row" key={booking.id}>
              <span>
                {booking.cafe_name} · {dateLabel(booking.date)} · {digits(booking.time)}
              </span>
              <Badge status={booking.status} />
            </div>
          ))}
        </div>
      )
    ) : (
      <>
        <div className="panel">
          <form
            key={userQuery}
            className="form"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const q = String(form.get('q') || '').trim();
              router.push(adminAccountHref(undefined, q));
            }}
          >
            <fieldset>
              <Field label="جستجو با نام، ایمیل یا شماره همراه">
                <input type="search" name="q" dir="auto" defaultValue={userQuery} />
              </Field>
              <button type="submit" className="button primary">
                جستجو
              </button>
            </fieldset>
          </form>
        </div>
        <div className="panel service-section">
          {Array.isArray(data?.users) &&
            data.users.map((account) => (
              <div className="list-row" key={account.id}>
                <span>
                  <strong>{account.name}</strong>
                  <br />
                  <bdi>{account.email || account.phone}</bdi>
                </span>
                <Link className="button secondary" href={adminAccountHref(account.id, userQuery)}>
                  مشاهده حساب
                </Link>
              </div>
            ))}
          {Array.isArray(data?.users) && !data.users.length && <p>حسابی پیدا نشد.</p>}
        </div>
      </>
    );
  } else if (section === 'cafes') {
    panel = (
      <div className="service-card-grid">
        {Array.isArray(data?.cafes) &&
          data.cafes.map((cafe) => (
            <section className="panel" key={cafe.id}>
              <h2>{cafe.name}</h2>
              <p className="muted">
                {cafe.city} · {cafe.owner_name}
              </p>
              <CafeEntitlements
                key={JSON.stringify(cafe.features)}
                features={cafe.features}
                save={(features) => save(path + '/' + cafe.id, 'PATCH', features)}
              />
            </section>
          ))}
        {Array.isArray(data?.cafes) && !data.cafes.length && (
          <Empty title="کافه‌ای برای مدیریت وجود ندارد." />
        )}
      </div>
    );
  } else if (section === 'placements') {
    panel = (
      <HomePlacements
        placements={data?.placements || []}
        save={save}
        remove={(path, label) => setDeletion({ path, label })}
      />
    );
  } else if (section === 'payments') {
    const gateway = data?.gateway;
    panel = gateway && (
      <section className="panel">
        <h2>پذیرش پرداخت آنلاین</h2>
        <p>
          {gateway.configured
            ? gateway.sandbox
              ? 'زرین‌پال در حالت آزمایشی پیکربندی شده است.'
              : 'زرین‌پال برای پرداخت واقعی پیکربندی شده است.'
            : 'برای فعال شدن درگاه، تنظیمات پذیرنده و دسترسی کافه‌ها باید روی سرور وارد شود.'}
        </p>
        <p className="muted">پرداخت‌های در حال بررسی همچنان از طریق درگاه پیگیری می‌شوند.</p>
        <Form
          onSubmit={async (form) => {
            await save(path, 'PATCH', { enabled: form.has('enabled') });
            await refresh();
          }}
        >
          <label className="check-row">
            <input name="enabled" type="checkbox" defaultChecked={gateway.enabled} /> پذیرش پرداخت
            آنلاین جدید
          </label>
        </Form>
      </section>
    );
  } else if (section === 'orders') {
    const order = data?.order;
    panel = selected ? (
      order?.id === selected && (
        <AdminOrder
          order={order}
          back={() => setSelected('')}
          save={(input) => save(path + '/' + order.id, 'PATCH', input)}
        />
      )
    ) : (
      <>
        <div className="panel">
          <Form onSubmit={async (form) => setQuery(String(form.get('q') || ''))}>
            <Field label="جستجو با شناسه، نام مشتری یا نام کافه">
              <input type="search" name="q" defaultValue={query} />
            </Field>
          </Form>
        </div>
        <div className="panel service-section">
          {data?.sales?.map((sale) => (
            <div className="list-row" key={sale.id}>
              <span>
                <strong>{sale.cafe_name}</strong>
                <br />
                {sale.customer_name} · {money(sale.total)}
              </span>
              <Badge status={sale.status} />
              <button className="button secondary" onClick={() => setSelected(sale.id)}>
                مشاهده سفارش
              </button>
            </div>
          ))}
          {!data?.sales?.length && <p>سفارشی پیدا نشد.</p>}
        </div>
      </>
    );
  } else if (section === 'articles') {
    panel = (
      <ContentEditor
        articles={data?.articles || []}
        categories={data?.categories || []}
        save={save}
        remove={(path, label) => setDeletion({ path, label })}
      />
    );
  } else if (section === 'testimonials') {
    panel = (
      <TestimonialsEditor
        items={data?.testimonials || []}
        save={save}
        remove={(path, label) => setDeletion({ path, label })}
      />
    );
  } else if (section === 'reviews') {
    panel = (
      <div className="service-card-grid">
        {data?.reviews?.map((review) => (
          <article key={review.id} className="panel">
            <h3>{review.cafe_name}</h3>
            <p>
              {review.name} · {digits(review.rating)} از ۵
            </p>
            <p className="service-body">{review.body}</p>
            <button
              className="button secondary"
              onClick={() => toggle(path + '/' + review.id, { visible: !review.visible })}
            >
              {review.visible ? 'پنهان کردن دیدگاه' : 'نمایش دیدگاه'}
            </button>
          </article>
        ))}
        {!data?.reviews?.length && <Empty title="دیدگاهی ثبت نشده است." />}
      </div>
    );
  } else if (section === 'messages') {
    panel = (
      <div className="service-card-grid">
        {data?.messages?.map((message) => (
          <section key={message.id} className="panel">
            <p className="muted">
              {message.kind === 'partnership' ? 'درخواست همکاری' : 'تماس'} ·{' '}
              {dateLabel(message.created_at)}
            </p>
            <h3>{message.subject}</h3>
            <p>
              {message.name} · <bdi>{message.contact}</bdi>
            </p>
            <p className="service-body">{message.body}</p>
            {message.kind === 'partnership' && (
              <p>
                <Link
                  className="text-link"
                  href={'/admin/crm?lead=' + encodeURIComponent(message.id)}
                >
                  پرونده همکاری کافه
                </Link>
              </p>
            )}
            <button
              className="button secondary"
              onClick={() => toggle(path + '/' + message.id, { read: !message.read })}
            >
              {message.read
                ? 'علامت‌گذاری به‌عنوان خوانده‌نشده'
                : 'علامت‌گذاری به‌عنوان خوانده‌شده'}
            </button>
          </section>
        ))}
        {!data?.messages?.length && <Empty title="پیامی ثبت نشده است." />}
      </div>
    );
  } else {
    panel = (
      <div className="panel">
        {data?.tickets?.map((ticket) => (
          <div key={ticket.id} className="list-row">
            <span>
              <strong>{ticket.subject}</strong>
              <br />
              {ticket.customer_name} · {dateLabel(ticket.created_at)}
            </span>
            <Badge status={ticket.status} />
            <Link className="button secondary" href={'/support/' + ticket.id}>
              گفت‌وگو
            </Link>
          </div>
        ))}
        {!data?.tickets?.length && <Empty title="درخواست پشتیبانی ثبت نشده است." />}
      </div>
    );
  }
  return (
    <>
      {error && <ErrorBox message={error} />}
      {section === 'dashboard' && (
        <ReportPeriodSelect
          value={reportPeriod}
          onChange={(period) => router.push('/admin/dashboard?period=' + period, { scroll: false })}
        />
      )}
      {resource.loading || !data ? <Loading /> : panel}
      <Confirm
        open={Boolean(deletion)}
        title="حذف مورد"
        description={deletion?.label || ''}
        onClose={() => setDeletion(null)}
        onConfirm={() => {
          if (!deletion) return;
          setDeletion(null);
          setError('');
          void save(deletion.path, 'DELETE').catch((error) => setError(error.message));
        }}
      />
    </>
  );
}

function CustomerActivity({ insights }: { insights: CustomerInsights }) {
  const { favoriteCafe, products, reviews } = insights;
  return (
    <>
      <h3 className="service-section">الگوی خرید مشتری</h3>
      {favoriteCafe ? (
        <p>
          بیشترین سفارش تکمیل‌شده در {favoriteCafe.name} · {digits(favoriteCafe.orders)} سفارش
        </p>
      ) : (
        <p className="muted">این مشتری هنوز سفارش تکمیل‌شده‌ای ندارد.</p>
      )}
      {products.length > 0 && (
        <>
          <h4>پرسفارش‌ترین اقلام منو</h4>
          {products.map((item) => (
            <div className="list-row" key={JSON.stringify([item.cafe_id, item.name])}>
              <span>
                {item.name} · {item.cafe_name}
              </span>
              <strong>{digits(item.quantity)} عدد</strong>
            </div>
          ))}
        </>
      )}
      <h3 className="service-section">دیدگاه‌های اخیر</h3>
      {reviews.length ? (
        reviews.map((review) => (
          <article key={review.id}>
            <strong>
              {review.cafe_name} · {digits(review.rating)} از ۵
            </strong>
            <small className="muted"> · {dateLabel(review.created_at)}</small>
            <p className="service-body">{review.body}</p>
          </article>
        ))
      ) : (
        <p className="muted">این مشتری هنوز دیدگاهی ثبت نکرده است.</p>
      )}
    </>
  );
}

function AdminOrder({
  order,
  back,
  save,
}: {
  order: Order;
  back: () => void;
  save: (input: unknown) => Promise<void>;
}) {
  const transitions: Record<string, [string, string][]> = {
    pending: [
      ['approved', 'تأیید'],
      ['preparing', 'شروع آماده‌سازی'],
      ['rejected', 'رد'],
      ['cancelled', 'لغو'],
    ],
    approved: [
      ['preparing', 'شروع آماده‌سازی'],
      ['rejected', 'رد'],
      ['cancelled', 'لغو'],
    ],
    preparing: [
      [
        order.mode === 'delivery' ? 'delivering' : 'ready',
        order.mode === 'delivery' ? 'ارسال' : 'آماده تحویل',
      ],
      ['cancelled', 'لغو'],
    ],
    ready: [['completed', 'تکمیل']],
    delivering: [['completed', 'تکمیل']],
  };
  const options =
    paymentIsPending(order) || order.kind === 'event'
      ? []
      : (transitions[order.status] || []).filter(
          ([status]) =>
            status === 'cancelled' ||
            (order.kind === 'menu' &&
              (order.payment_method === 'offline' || order.payment_status === 'paid')),
        );
  const [status, setStatus] = useState('');
  return (
    <section className="panel stack">
      <div>
        <button className="button secondary" onClick={back}>
          بازگشت به سفارش‌ها
        </button>
      </div>
      <div className="card-heading">
        <h2>
          {order.cafe_name} · {order.customer_name}
        </h2>
        <Badge status={order.status} />
      </div>
      <p>
        {dateLabel(order.created_at, true)} · <bdi>{order.id}</bdi>
      </p>
      {order.table_name && <p>{order.table_name}</p>}
      {order.items.map((item) => (
        <div className="list-row" key={item.key}>
          <span>
            {digits(item.quantity)} × {item.name}
          </span>
          <strong>{money(item.price * item.quantity)}</strong>
        </div>
      ))}
      {order.note && <p className="service-body">{order.note}</p>}
      <p>
        {money(order.total)} ·{' '}
        {order.payment_method === 'offline'
          ? 'پرداخت در کافه'
          : paymentStatusLabels[order.payment_status]}
      </p>
      {order.payment_ref && (
        <p>
          شماره پیگیری <bdi>{order.payment_ref}</bdi>
        </p>
      )}
      {!!options.length && (
        <Form
          onSubmit={async (form) => {
            await save({ status, preparation_minutes: form.get('minutes') || undefined });
            setStatus('');
          }}
        >
          <Field label="تغییر وضعیت">
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">وضعیت جدید</option>
              {options.map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {status === 'preparing' && (
            <Field label="زمان آماده‌سازی به دقیقه">
              <input name="minutes" type="number" min={1} max={240} />
            </Field>
          )}
        </Form>
      )}
    </section>
  );
}

function CafeEntitlements({
  features,
  save,
}: {
  features: CafeFeatures;
  save: (value: unknown) => Promise<void>;
}) {
  const [plan, setPlan] = useState(features.package);
  return (
    <Form
      onSubmit={async (form) =>
        save({
          package: plan,
          ...Object.fromEntries(
            Object.keys(featureLabels).map((key) => [key, plan === 'premium' && form.has(key)]),
          ),
        })
      }
    >
      <Field label="بسته امکانات">
        <select
          value={plan}
          onChange={(event) => setPlan(event.target.value as CafeFeatures['package'])}
        >
          <option value="basic">پایه</option>
          <option value="premium">پیشرفته</option>
        </select>
      </Field>
      {plan === 'premium' &&
        (Object.entries(featureLabels) as [FeatureKey, string][]).map(([key, label]) => (
          <label key={key} className="service-inline">
            <input name={key} type="checkbox" defaultChecked={features[key]} /> {label}
          </label>
        ))}
    </Form>
  );
}

type Save = (path: string, method: string, input: unknown) => Promise<void>;
type Remove = (path: string, label: string) => void;

function HomePlacements({
  placements,
  save,
  remove,
}: {
  placements: HomeCafePlacement[];
  save: Save;
  remove: Remove;
}) {
  const { data } = useApp();
  const [cafeId, setCafeId] = useState('');
  const current = placements.find((placement) => placement.cafe_id === cafeId);
  return (
    <div className="service-card-grid">
      <section className="panel">
        <h2>ثبت جایگاه تبلیغاتی</h2>
        <p>پس از تأیید پرداخت، کافه را برای نمایش در «برترین کافه‌های ویتکو» انتخاب کنید.</p>
        <Form
          onSubmit={async (form) => {
            if (!cafeId) throw new Error('کافه را انتخاب کنید.');
            await save('admin/placements/' + encodeURIComponent(cafeId), 'PUT', {
              position: form.get('position'),
            });
          }}
        >
          <Field label="کافه">
            <select value={cafeId} onChange={(event) => setCafeId(event.target.value)}>
              <option value="">انتخاب کافه</option>
              {data?.cafes
                .filter((cafe) => !cafe.is_demo)
                .map((cafe) => (
                  <option key={cafe.id} value={cafe.id}>
                    {cafe.name}
                    {cafe.city && ' · ' + cafe.city}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="اولویت نمایش" hint="عدد کوچک‌تر زودتر نمایش داده می‌شود.">
            <input
              key={cafeId}
              name="position"
              type="number"
              min={1}
              step={1}
              defaultValue={current?.position ?? (placements.at(-1)?.position ?? 0) + 1}
            />
          </Field>
        </Form>
      </section>
      <section className="panel">
        <h2>کافه‌های دارای جایگاه</h2>
        {placements.map((placement) => (
          <div key={placement.cafe_id} className="list-row">
            <strong>
              {digits(placement.position)} · {placement.name}
              {placement.city && ' · ' + placement.city}
            </strong>
            <div className="service-inline">
              <button className="text-link" onClick={() => setCafeId(placement.cafe_id)}>
                ویرایش
              </button>
              <button
                className="text-link"
                onClick={() =>
                  remove(
                    'admin/placements/' + encodeURIComponent(placement.cafe_id),
                    'کافه «' + placement.name + '» از جایگاه صفحه اول حذف شود؟',
                  )
                }
              >
                حذف جایگاه
              </button>
            </div>
          </div>
        ))}
        {!placements.length && <p>هنوز جایگاهی ثبت نشده است.</p>}
      </section>
    </div>
  );
}

function ContentEditor({
  articles,
  categories,
  save,
  remove,
}: {
  articles: Article[];
  categories: string[];
  save: Save;
  remove: Remove;
}) {
  const [editing, setEditing] = useState<string | null>(null),
    [category, setCategory] = useState('');
  const article = articles.find((item) => item.slug === editing);
  const encoded = category ? '/' + encodeURIComponent(category) : '';
  return (
    <div className="service-card-grid">
      <section className="panel">
        <h2>دسته‌بندی نوشته‌ها</h2>
        <Form
          key={category}
          onSubmit={async (form) => {
            await save('admin/categories' + encoded, category ? 'PUT' : 'POST', {
              name: form.get('name'),
            });
            setCategory('');
          }}
        >
          <Field label={category ? 'نام تازه' : 'نام دسته‌بندی جدید'}>
            <input name="name" defaultValue={category} />
          </Field>
        </Form>
        {categories.map((name) => (
          <div className="list-row" key={name}>
            <span>{name}</span>
            <div className="service-inline">
              <button className="button secondary" onClick={() => setCategory(name)}>
                ویرایش
              </button>
              <button
                className="text-link"
                onClick={() =>
                  remove(
                    'admin/categories/' + encodeURIComponent(name),
                    'دسته‌بندی «' + name + '» حذف شود؟',
                  )
                }
              >
                حذف
              </button>
            </div>
          </div>
        ))}
        <h2 className="service-section">نوشته‌ها</h2>
        <button className="button secondary" onClick={() => setEditing('')}>
          نوشته جدید
        </button>
        {articles.map((item) => (
          <div key={item.slug} className="list-row">
            <span>
              {item.title}
              <br />
              <small>
                {!item.published
                  ? 'پیش‌نویس'
                  : item.publish_at > new Date().toISOString()
                    ? 'زمان‌بندی شده برای ' + dateLabel(item.publish_at, true)
                    : 'منتشرشده'}
              </small>
            </span>
            <div className="service-inline">
              <button className="button secondary" onClick={() => setEditing(item.slug)}>
                ویرایش
              </button>
              <button
                className="text-link"
                onClick={() =>
                  remove(
                    'admin/articles/' + encodeURIComponent(item.slug),
                    'نوشته «' + item.title + '» حذف شود؟',
                  )
                }
              >
                حذف
              </button>
            </div>
          </div>
        ))}
      </section>
      {editing !== null && (
        <section className="panel">
          <h2>{article ? 'ویرایش نوشته' : 'نوشته جدید'}</h2>
          {categories.length ? (
            <ArticleForm
              key={editing}
              article={article}
              categories={categories}
              save={async (form) => {
                await save(
                  'admin/articles' + (article ? '/' + encodeURIComponent(article.slug) : ''),
                  article ? 'PUT' : 'POST',
                  form,
                );
                setEditing(null);
              }}
            />
          ) : (
            <p>برای ثبت نوشته دست‌کم یک دسته‌بندی بسازید.</p>
          )}
        </section>
      )}
    </div>
  );
}

function ArticleForm({
  article,
  categories,
  save,
}: {
  article?: Article;
  categories: string[];
  save: (value: unknown) => Promise<void>;
}) {
  const [image, setImage] = useState(article?.image || '');
  const [scheduled, setScheduled] = useState(Boolean(article?.publish_at));
  const [blocks, setBlocks] = useState(() =>
    (article?.body_blocks.length
      ? article.body_blocks
      : ([{ kind: 'paragraph', text: article?.body || '' }] as ArticleBlock[])
    ).map((block, index) => ({ id: String(index), block })),
  );
  const [newBlockKind, setNewBlockKind] = useState<ArticleBlock['kind']>('paragraph');
  const publication = article?.publish_at ? new Date(article.publish_at) : null;
  function replaceBlock(id: string, next: ArticleBlock) {
    setBlocks((current) => current.map((item) => (item.id === id ? { id, block: next } : item)));
  }
  function moveBlock(index: number, direction: -1 | 1) {
    setBlocks((current) => {
      const next = [...current];
      [next[index], next[index + direction]] = [next[index + direction], next[index]];
      return next;
    });
  }
  return (
    <Form
      onSubmit={async (form) => {
        const publishDate = scheduled ? form.get('publish_date') : '';
        if (scheduled && !publishDate) throw new Error('تاریخ انتشار را انتخاب کنید.');
        await save({
          ...Object.fromEntries(form),
          image,
          body_blocks: blocks.map((item) => item.block),
          publish_date: publishDate,
          published: form.has('published'),
        });
      }}
    >
      <Field label="عنوان">
        <input name="title" defaultValue={article?.title} />
      </Field>
      {!article && (
        <Field label="نشانی نوشته" hint="از خط تیره به جای فاصله استفاده کنید.">
          <input name="slug" dir="ltr" />
        </Field>
      )}
      <Field label="دسته‌بندی">
        <select name="category" defaultValue={article?.category}>
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </Field>
      <Field label="خلاصه">
        <textarea name="summary" rows={2} defaultValue={article?.summary} />
      </Field>
      <fieldset className="option-group">
        <legend>محتوای مقاله</legend>
        {blocks.map(({ id, block }, index) => (
          <div className="panel stack" key={id}>
            {block.kind === 'image' ? (
              <>
                <ImageUpload
                  value={block.src}
                  onChange={(src) =>
                    setBlocks((current) =>
                      current.map((item) =>
                        item.id === id && item.block.kind === 'image'
                          ? { id, block: { ...item.block, src } }
                          : item,
                      ),
                    )
                  }
                  label="تصویر داخل متن"
                />
                <Field label="متن جایگزین تصویر">
                  <input
                    value={block.alt}
                    maxLength={160}
                    onChange={(event) => replaceBlock(id, { ...block, alt: event.target.value })}
                  />
                </Field>
              </>
            ) : (
              <Field
                label={articleBlockLabels[block.kind]}
                hint={block.kind === 'list' ? 'هر مورد را در یک سطر جداگانه بنویسید.' : undefined}
              >
                <textarea
                  rows={block.kind === 'heading' ? 2 : 6}
                  value={block.text}
                  onChange={(event) => replaceBlock(id, { ...block, text: event.target.value })}
                />
              </Field>
            )}
            <div className="service-inline">
              {index > 0 && (
                <button className="text-link" type="button" onClick={() => moveBlock(index, -1)}>
                  انتقال به بالا
                </button>
              )}
              {index + 1 < blocks.length && (
                <button className="text-link" type="button" onClick={() => moveBlock(index, 1)}>
                  انتقال به پایین
                </button>
              )}
              <button
                className="text-link"
                type="button"
                onClick={() => setBlocks((current) => current.filter((item) => item.id !== id))}
              >
                حذف بخش
              </button>
            </div>
          </div>
        ))}
        <Field label="نوع بخش تازه">
          <select
            value={newBlockKind}
            onChange={(event) => setNewBlockKind(event.target.value as ArticleBlock['kind'])}
          >
            {Object.entries(articleBlockLabels).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <button
          className="button secondary"
          type="button"
          disabled={blocks.length >= 60}
          onClick={() => {
            const block: ArticleBlock =
              newBlockKind === 'image'
                ? { kind: 'image', src: '', alt: '' }
                : { kind: newBlockKind, text: '' };
            const id = crypto.randomUUID();
            setBlocks((current) => [...current, { id, block }]);
          }}
        >
          افزودن بخش
        </button>
      </fieldset>
      <ImageUpload value={image} onChange={setImage} label="تصویر نوشته" />
      <label className="service-inline">
        <input type="checkbox" name="published" defaultChecked={Boolean(article?.published)} />{' '}
        منتشر شود
      </label>
      <label className="check-row">
        <input
          type="checkbox"
          checked={scheduled}
          onChange={(event) => setScheduled(event.target.checked)}
        />{' '}
        زمان‌بندی انتشار
      </label>
      {scheduled && (
        <div className="form-grid">
          <Field label="تاریخ انتشار">
            <PersianDateInput
              name="publish_date"
              defaultValue={
                publication
                  ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(
                      publication,
                    )
                  : undefined
              }
            />
          </Field>
          <Field label="ساعت انتشار به وقت تهران">
            <input
              name="publish_time"
              dir="ltr"
              placeholder="09:00"
              defaultValue={
                publication
                  ? new Intl.DateTimeFormat('en-GB', {
                      timeZone: 'Asia/Tehran',
                      hour: '2-digit',
                      minute: '2-digit',
                      hourCycle: 'h23',
                    }).format(publication)
                  : '09:00'
              }
            />
          </Field>
        </div>
      )}
    </Form>
  );
}

const articleBlockLabels: Record<ArticleBlock['kind'], string> = {
  paragraph: 'متن نوشته',
  heading: 'تیتر بخش',
  quote: 'نقل قول',
  list: 'فهرست',
  image: 'تصویر داخل متن',
};

function TestimonialsEditor({
  items,
  save,
  remove,
}: {
  items: Testimonial[];
  save: Save;
  remove: Remove;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const item = items.find((item) => item.id === editing);
  return (
    <div className="service-card-grid">
      <section className="panel">
        <button className="button secondary" onClick={() => setEditing('')}>
          تجربه جدید
        </button>
        {items.map((item) => (
          <div key={item.id} className="list-row">
            <span>
              {item.name}
              <br />
              <small>{item.visible ? 'منتشرشده' : 'پنهان'}</small>
            </span>
            <div className="service-inline">
              <button className="button secondary" onClick={() => setEditing(item.id)}>
                ویرایش
              </button>
              <button
                className="text-link"
                onClick={() =>
                  remove('admin/testimonials/' + item.id, 'تجربه «' + item.name + '» حذف شود؟')
                }
              >
                حذف
              </button>
            </div>
          </div>
        ))}
      </section>
      {editing !== null && (
        <section className="panel">
          <h2>{item ? 'ویرایش تجربه مشتری' : 'تجربه جدید'}</h2>
          <TestimonialForm
            key={editing}
            item={item}
            save={async (form) => {
              await save(
                'admin/testimonials' + (item ? '/' + item.id : ''),
                item ? 'PUT' : 'POST',
                form,
              );
              setEditing(null);
            }}
          />
        </section>
      )}
    </div>
  );
}

function TestimonialForm({
  item,
  save,
}: {
  item?: Testimonial;
  save: (value: unknown) => Promise<void>;
}) {
  const [image, setImage] = useState(item?.image || '');
  return (
    <Form
      onSubmit={async (form) =>
        save({ ...Object.fromEntries(form), image, visible: form.has('visible') })
      }
    >
      <Field label="نام مشتری">
        <input name="name" defaultValue={item?.name} />
      </Field>
      <Field label="عنوان">
        <input name="byline" defaultValue={item?.byline} />
      </Field>
      <Field label="نقل قول">
        <textarea name="body" rows={5} defaultValue={item?.body} />
      </Field>
      <ImageUpload value={image} onChange={setImage} />
      <label className="service-inline">
        <input name="visible" type="checkbox" defaultChecked={Boolean(item?.visible)} /> در صفحه
        درباره ما نمایش داده شود
      </label>
    </Form>
  );
}
