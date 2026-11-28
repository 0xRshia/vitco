'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, useApp, useResource } from '@/lib/client';
import { digits } from '@/lib/format';
import type { CafeOwnerAccount, ParentCafeOption } from '@/lib/cafe-management';
import { CafeEditor } from './cafe-editor';
import { ErrorBox, Field } from './ui';

const endpoint = 'admin/cafe-onboarding';

export function PlatformCafeOnboarding() {
  const { refresh } = useApp();
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null);
  if (created)
    return (
      <section className="panel stack" aria-label="نتیجه ثبت کافه">
        <p role="status">«{created.name}» به حساب مالک اضافه شد.</p>
        <div className="button-row">
          <Link className="button secondary" href={'/cafes/' + created.id}>
            مشاهده صفحه کافه
          </Link>
          <button className="button primary" onClick={() => setCreated(null)}>
            ثبت کافه یا شعبه دیگر
          </button>
        </div>
      </section>
    );

  return (
    <section className="panel" aria-label="فرم ثبت کافه و شعبه">
      <CafeEditor
        onSave={async (values) => {
          const { id } = await api<{ id: string }>(endpoint, 'POST', values);
          setCreated({ id, name: String(values.name).trim() });
          await refresh();
        }}
      >
        <CafeOwnerFields />
      </CafeEditor>
    </section>
  );
}

function CafeOwnerFields() {
  const [search, setSearch] = useState('');
  const query = search.trim();
  return (
    <div className="stack">
      <Field label="جست‌وجوی حساب مالک" hint="نام، ایمیل یا شماره همراه حساب ویتکو را وارد کنید.">
        <input
          type="search"
          value={search}
          maxLength={254}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
      </Field>
      {query.length >= 2 && <CafeOwnerResults key={query} query={query} />}
    </div>
  );
}

function CafeOwnerResults({ query }: { query: string }) {
  const resource = useResource<{ owners: CafeOwnerAccount[] }>(
    endpoint + '?q=' + encodeURIComponent(query),
  );
  const [ownerId, setOwnerId] = useState('');
  if (resource.error) return <ErrorBox message={resource.error} retry={resource.reload} />;
  if (resource.loading) return <p role="status">در حال جست‌وجوی حساب‌ها…</p>;
  if (!resource.data?.owners.length) return <p role="status">حساب فعالی پیدا نشد.</p>;
  return (
    <>
      <Field label="حساب مالک">
        <select
          name="owner_id"
          value={ownerId}
          onChange={(event) => setOwnerId(event.target.value)}
          required
        >
          <option value="">انتخاب حساب</option>
          {resource.data.owners.map((owner) => (
            <option key={owner.id} value={owner.id}>
              {[owner.name, owner.email, owner.phone && digits(owner.phone)]
                .filter(Boolean)
                .join(' · ')}
            </option>
          ))}
        </select>
      </Field>
      {ownerId && <ParentCafeSelect key={ownerId} ownerId={ownerId} />}
    </>
  );
}

function ParentCafeSelect({ ownerId }: { ownerId: string }) {
  const resource = useResource<{ parents: ParentCafeOption[] }>(
    endpoint + '?owner_id=' + encodeURIComponent(ownerId),
  );
  if (resource.error) return <ErrorBox message={resource.error} retry={resource.reload} />;
  if (resource.loading) return <p role="status">در حال دریافت کافه‌های مالک…</p>;
  return (
    <Field label="کافه اصلی" hint="برای ثبت شعبه، کافه اصلی آن را انتخاب کنید.">
      <select name="parent_id" defaultValue="">
        <option value="">ثبت کافه مستقل</option>
        {resource.data?.parents.map((cafe) => (
          <option key={cafe.id} value={cafe.id}>
            {cafe.name} · {cafe.city}، {cafe.address}
          </option>
        ))}
      </select>
    </Field>
  );
}
