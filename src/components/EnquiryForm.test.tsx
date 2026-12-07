import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EnquiryForm from './EnquiryForm';

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => vi.unstubAllGlobals());

async function fill(user: ReturnType<typeof userEvent.setup>, mobile = '9876543210') {
  await user.type(screen.getByLabelText('Business name'), 'Spice Route');
  await user.type(screen.getByLabelText('City'), 'Kanpur');
  await user.type(screen.getByLabelText('Your name'), 'Asha');
  if (mobile) await user.type(screen.getByLabelText('Mobile number'), mobile);
}
const send = () => screen.getByRole('button', { name: 'Send enquiry' });

describe('EnquiryForm', () => {
  it('AC-4.1 preselects the product it was opened from', () => {
    render(<EnquiryForm initialProduct="pms" onDone={vi.fn()} />);
    expect(screen.getByLabelText('Vyaptek PMS')).toBeChecked();
  });

  it('AC-4.2 requires a product when none is preselected', async () => {
    const user = userEvent.setup();
    render(<EnquiryForm initialProduct={null} onDone={vi.fn()} />);
    for (const l of ['Vyaptek HMS', 'Vyaptek PMS', 'Both']) expect(screen.getByLabelText(l)).not.toBeChecked();
    await fill(user);
    await user.click(send());
    expect(screen.getByText('Choose a product')).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AC-4.4 rejects a mobile number that is not 10 digits', async () => {
    const user = userEvent.setup();
    render(<EnquiryForm initialProduct="hms" onDone={vi.fn()} />);
    await fill(user, '12345');
    await user.click(send());
    expect(screen.getByText('Enter a 10-digit mobile number')).toBeVisible();
    expect(screen.getByLabelText('Mobile number')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AC-4.3 shows an in-page success message and sends the product', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: 'true' }), { status: 200 }));
    const onDone = vi.fn();
    const user = userEvent.setup();
    render(<EnquiryForm initialProduct="pms" onDone={onDone} />);
    await fill(user);
    await user.click(send());
    expect(await screen.findByRole('status')).toHaveTextContent('Thank you');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).product).toBe('Vyaptek PMS');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('keeps the input and shows the contact email when sending fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const user = userEvent.setup();
    render(<EnquiryForm initialProduct="pms" onDone={vi.fn()} />);
    await fill(user);
    await user.click(send());
    expect(await screen.findByRole('alert')).toHaveTextContent('info@vyaptek.com');
    expect(screen.getByLabelText('Business name')).toHaveValue('Spice Route');
    expect(send()).toBeEnabled();
  });

  it('sends only once on a double click', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<EnquiryForm initialProduct="pms" onDone={vi.fn()} />);
    await fill(user);
    await user.dblClick(send());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
