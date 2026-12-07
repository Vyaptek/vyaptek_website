import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { CONTACT_EMAIL } from '../data/site';
import { EMPTY_ENQUIRY, ENQUIRY_PRODUCTS, submitEnquiry, validateEnquiry, type EnquiryData, type EnquiryErrors } from '../lib/enquiry';
import type { EnquiryProduct } from '../types';
import './EnquiryForm.css';

interface EnquiryFormProps {
  initialProduct: EnquiryProduct | null;
  onDone: () => void;
}

type Status = 'idle' | 'sending' | 'sent' | 'failed';
type TextField = 'businessName' | 'city' | 'name' | 'mobile' | 'email';

const TEXT_FIELDS: { name: TextField; label: string; type: string; autoComplete: string; inputMode?: 'tel' | 'email'; required: boolean }[] = [
  { name: 'businessName', label: 'Business name', type: 'text', autoComplete: 'organization', required: true },
  { name: 'city', label: 'City', type: 'text', autoComplete: 'address-level2', required: true },
  { name: 'name', label: 'Your name', type: 'text', autoComplete: 'name', required: true },
  { name: 'mobile', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national', inputMode: 'tel', required: true },
  { name: 'email', label: 'Email (optional)', type: 'email', autoComplete: 'email', inputMode: 'email', required: false },
];

export default function EnquiryForm({ initialProduct, onDone }: EnquiryFormProps) {
  const [data, setData] = useState<EnquiryData>({ ...EMPTY_ENQUIRY, product: initialProduct ?? '' });
  const [errors, setErrors] = useState<EnquiryErrors>({});
  const [status, setStatus] = useState<Status>('idle');
  const sending = useRef(false);

  const update = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setData((d) => ({ ...d, [name]: value }));
    setErrors((er) => ({ ...er, [name]: undefined }));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    const found = validateEnquiry(data);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(first === 'product' ? 'enquiry-product-hms' : `enquiry-${first}`)?.focus();
      return;
    }
    sending.current = true;
    setStatus('sending');
    try {
      await submitEnquiry(data);
      setStatus('sent');
    } catch {
      setStatus('failed');
    } finally {
      sending.current = false;
    }
  };

  if (status === 'sent') {
    return (
      <div className="enquiry-done" role="status">
        <CheckCircle2 size={44} aria-hidden="true" />
        <h2>Thank you!</h2>
        <p>Your enquiry has been sent. Our team will contact you soon.</p>
        <button type="button" className="btn btn-primary" onClick={onDone}>Close</button>
      </div>
    );
  }

  return (
    <div className="enquiry">
      <h2 id="enquiry-title">Request a demo</h2>
      <p className="enquiry-sub">Tell us about your business and we'll set up a demo.</p>
      <form noValidate onSubmit={onSubmit} aria-labelledby="enquiry-title" className="enquiry-form">
        <fieldset className="field full" aria-describedby={errors.product ? 'enquiry-product-error' : undefined}>
          <legend>Product</legend>
          <div className="choices">
            {ENQUIRY_PRODUCTS.map((p) => (
              <label key={p.id} className="choice">
                <input type="radio" id={`enquiry-product-${p.id}`} name="product" value={p.id} checked={data.product === p.id} onChange={update} />
                <span>{p.label}</span>
              </label>
            ))}
          </div>
          {errors.product && <p className="field-error" id="enquiry-product-error">{errors.product}</p>}
        </fieldset>

        {TEXT_FIELDS.map((f) => (
          <div key={f.name} className={`field${f.name === 'email' ? ' full' : ''}`}>
            <label htmlFor={`enquiry-${f.name}`}>{f.label}</label>
            <input
              id={`enquiry-${f.name}`}
              name={f.name}
              type={f.type}
              autoComplete={f.autoComplete}
              inputMode={f.inputMode}
              value={data[f.name]}
              onChange={update}
              aria-required={f.required}
              aria-invalid={errors[f.name] ? true : undefined}
              aria-describedby={errors[f.name] ? `enquiry-${f.name}-error` : undefined}
            />
            {errors[f.name] && <p className="field-error" id={`enquiry-${f.name}-error`}>{errors[f.name]}</p>}
          </div>
        ))}

        <div className="field full">
          <label htmlFor="enquiry-message">Message (optional)</label>
          <textarea id="enquiry-message" name="message" rows={3} value={data.message} onChange={update} />
        </div>

        {status === 'failed' && (
          <p className="form-alert full" role="alert">
            We couldn't send your enquiry. Please email us at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> or try again.
          </p>
        )}

        <div className="full">
          <button type="submit" className="btn btn-primary btn-block" disabled={status === 'sending'}>
            {status === 'sending' ? 'Sending…' : 'Send enquiry'}
          </button>
        </div>
      </form>
    </div>
  );
}
