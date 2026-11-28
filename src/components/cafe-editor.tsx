'use client';
import { useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { LocateFixed, Plus, Trash2 } from 'lucide-react';
import { useApp } from '@/lib/client';
import { amenities, digits } from '@/lib/format';
import type { Cafe } from '@/lib/types';
import { ImageUpload } from './account';
import { LocationPicker } from './location-map';
import { PersianTimeInput } from './persian-date';
import { Field, Form } from './ui';

type GalleryImage = { id: string; url: string };
export const loadGallery = (urls: string[] = []): GalleryImage[] =>
  urls.map((url, index) => ({ id: String(index), url }));

export function CafeEditor({
  cafe,
  vipTables = false,
  onSave,
  children,
}: {
  cafe?: Cafe;
  vipTables?: boolean;
  onSave: (values: Record<string, unknown>) => Promise<void>;
  children?: ReactNode;
}) {
  const [image, setImage] = useState(cafe?.image || ''),
    [logo, setLogo] = useState(cafe?.logo || ''),
    [latitude, setLatitude] = useState(cafe?.latitude?.toString() || ''),
    [longitude, setLongitude] = useState(cafe?.longitude?.toString() || ''),
    [images, setImages] = useState(() => loadGallery(cafe?.images)),
    [tables, setTables] = useState<Cafe['tables']>(cafe?.tables || []);
  const { toast } = useApp();
  return (
    <Form
      onSubmit={async (form) => {
        await onSave({
          ...Object.fromEntries(form),
          image,
          logo,
          images: images.map((item) => item.url).filter(Boolean),
          tables,
          latitude,
          longitude,
          amenities: form.getAll('amenities'),
          pickup: form.get('pickup') === 'on',
          active: form.get('active') === 'on',
        });
      }}
    >
      {children}
      <ImageUpload value={image} onChange={setImage} label="کافه" />
      <ImageUpload value={logo} onChange={setLogo} label="نشان کافه" />
      <GalleryEditor
        label="کافه"
        cover={image}
        setCover={setImage}
        images={images}
        setImages={setImages}
      />
      <Field label="نام کافه">
        <input name="name" defaultValue={cafe?.name} />
      </Field>
      <Field label="معرفی کافه">
        <textarea name="description" defaultValue={cafe?.description} maxLength={2000} />
      </Field>
      <div className="form-grid">
        <Field label="شهر">
          <input name="city" defaultValue={cafe?.city} />
        </Field>
        <Field label="شماره همراه کافه">
          <input name="phone" defaultValue={cafe?.phone} inputMode="tel" />
        </Field>
      </div>
      <Field label="نشانی کامل">
        <textarea name="address" defaultValue={cafe?.address} />
      </Field>
      <LocationPicker
        value={
          latitude !== '' &&
          longitude !== '' &&
          Number.isFinite(Number(latitude)) &&
          Number.isFinite(Number(longitude))
            ? { latitude: Number(latitude), longitude: Number(longitude) }
            : null
        }
        onChange={(point) => {
          setLatitude(point ? String(point.latitude) : '');
          setLongitude(point ? String(point.longitude) : '');
        }}
      />
      <div className="form-grid">
        <Field label="عرض جغرافیایی (اختیاری)">
          <input
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            inputMode="decimal"
          />
        </Field>
        <Field label="طول جغرافیایی (اختیاری)">
          <input
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            inputMode="decimal"
          />
        </Field>
      </div>
      <button
        type="button"
        className="text-link"
        onClick={() =>
          navigator.geolocation?.getCurrentPosition(
            (p) => {
              setLatitude(String(p.coords.latitude));
              setLongitude(String(p.coords.longitude));
            },
            () => toast('دسترسی به موقعیت ممکن نشد.'),
          )
        }
      >
        <LocateFixed size={17} />
        استفاده از موقعیت فعلی کافه
      </button>
      <div className="form-grid">
        <Field label="ساعت شروع">
          <PersianTimeInput name="opens" defaultValue={cafe?.opens || '08:00'} />
        </Field>
        <Field label="ساعت پایان">
          <PersianTimeInput name="closes" defaultValue={cafe?.closes || '22:00'} />
        </Field>
      </div>
      <Field label="ظرفیت هر بازه یک‌ساعته" hint="تعداد نفرات قابل پذیرش را وارد کنید.">
        <input
          name="capacity"
          type="number"
          min={1}
          max={500}
          defaultValue={cafe?.capacity || 20}
        />
      </Field>
      <fieldset className="option-group">
        <legend>میزهای قابل رزرو</legend>
        <p className="muted">
          نام و ظرفیت هر میز را ثبت کنید تا مشتری بتواند میز دلخواهش را انتخاب کند. ظرفیت کلی کافه
          همچنان بررسی می‌شود.
        </p>
        {tables.map((table, index) => (
          <div className="owner-table-editor" key={table.id}>
            <Field label={'نام میز ' + digits(index + 1)}>
              <input
                value={table.name}
                maxLength={80}
                onChange={(e) =>
                  setTables(
                    tables.map((item, i) =>
                      i === index ? { ...item, name: e.target.value } : item,
                    ),
                  )
                }
              />
            </Field>
            <Field label={'ظرفیت میز ' + digits(index + 1)}>
              <input
                type="number"
                min={1}
                max={20}
                value={table.seats}
                onChange={(e) =>
                  setTables(
                    tables.map((item, i) =>
                      i === index ? { ...item, seats: Number(e.target.value) } : item,
                    ),
                  )
                }
              />
            </Field>
            <button
              type="button"
              className="icon-button"
              aria-label={'حذف میز ' + (table.name || digits(index + 1))}
              onClick={() => setTables(tables.filter((_, i) => i !== index))}
            >
              <Trash2 size={17} />
            </button>
            <div className="service-inline service-table-options">
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={table.enabled !== false}
                  onChange={(event) =>
                    setTables(
                      tables.map((item) =>
                        item.id === table.id ? { ...item, enabled: event.target.checked } : item,
                      ),
                    )
                  }
                />{' '}
                میز فعال
              </label>
              {(vipTables || table.vip) && (
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(table.vip)}
                    onChange={(event) =>
                      setTables(
                        tables.map((item) =>
                          item.id === table.id ? { ...item, vip: event.target.checked } : item,
                        ),
                      )
                    }
                  />{' '}
                  میز ویژه
                </label>
              )}
            </div>
          </div>
        ))}
        <button
          type="button"
          className="text-link"
          disabled={tables.length >= 50}
          onClick={() => setTables([...tables, { id: crypto.randomUUID(), name: '', seats: 2 }])}
        >
          <Plus size={16} />
          افزودن میز
        </button>
      </fieldset>
      <fieldset className="option-group">
        <legend>امکانات کافه</legend>
        <div className="amenities-checkboxes">
          {Object.entries(amenities).map(([id, label]) => (
            <label className="check-row" key={id}>
              <input
                type="checkbox"
                name="amenities"
                value={id}
                defaultChecked={cafe?.amenities.includes(id)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="stack">
        <label className="check-row">
          <input type="checkbox" name="pickup" defaultChecked={cafe?.pickup ?? true} />
          تحویل سفارش از کافه
        </label>
        <Field
          label="درصد تخفیف فاکتور حضوری"
          hint="از صفر تا ۹۹ درصد؛ صفر یعنی بدون تخفیف خودکار. اگر مشتری کد تخفیف داشته باشد، تخفیف بزرگ‌تر اعمال می‌شود و درصدها جمع نمی‌شوند."
        >
          <input
            name="invoice_discount_percent"
            type="number"
            min={0}
            max={99}
            step={1}
            defaultValue={cafe?.invoice_discount_percent || 0}
          />
        </Field>
        <label className="check-row">
          <input type="checkbox" name="active" defaultChecked={cafe?.active ?? true} />
          پذیرش سفارش و رزرو فعال باشد
        </label>
      </div>
    </Form>
  );
}
export function GalleryEditor({
  label,
  cover,
  setCover,
  images,
  setImages,
}: {
  label: string;
  cover: string;
  setCover: (value: string) => void;
  images: GalleryImage[];
  setImages: Dispatch<SetStateAction<GalleryImage[]>>;
}) {
  function move(index: number) {
    setImages((before) => {
      const next = [...before];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });
  }
  return (
    <fieldset className="option-group">
      <legend>عکس‌های بیشتر {label}</legend>
      <div className="owner-gallery-editor">
        {images.map(({ id, url }, index) => (
          <div key={id}>
            <ImageUpload
              value={url}
              onChange={(value) =>
                setImages((before) =>
                  before.map((item) => (item.id === id ? { ...item, url: value } : item)),
                )
              }
              label={label + '، عکس ' + digits(index + 1)}
            />
            <div className="service-inline">
              {url && index > 0 && (
                <button type="button" className="text-link" onClick={() => move(index)}>
                  جابه‌جایی به قبل
                </button>
              )}
              {url && url !== cover && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    setCover(url);
                    setImages((before) =>
                      before.flatMap((item) =>
                        item.id === id
                          ? cover && !before.some((entry) => entry.url === cover)
                            ? [{ id, url: cover }]
                            : []
                          : [item],
                      ),
                    );
                  }}
                >
                  انتخاب به‌عنوان تصویر اصلی
                </button>
              )}
              <button
                type="button"
                className="text-link"
                onClick={() => setImages((before) => before.filter((item) => item.id !== id))}
              >
                حذف از گالری
              </button>
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="text-link"
        disabled={images.length >= 10}
        onClick={() => {
          const id = crypto.randomUUID();
          setImages((before) => [...before, { id, url: '' }]);
        }}
      >
        <Plus size={16} /> افزودن عکس
      </button>
    </fieldset>
  );
}
