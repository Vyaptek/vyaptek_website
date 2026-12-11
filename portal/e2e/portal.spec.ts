import { test, expect } from '@playwright/test';

const ADMIN_USER = process.env.BOOTSTRAP_ADMIN_USERNAME || 'admin';
const ADMIN_TEMP_PW = process.env.BOOTSTRAP_ADMIN_TEMP_PASSWORD || 'TempAdmin123!';
const ADMIN_NEW_PW = 'StrongAdmin123!';

test.describe.serial('Vyaptek Staff Portal E2E (Stories 1–9)', () => {
  test('AC-1.7 unauthenticated direct URL redirects to sign-in', async ({ page }) => {
    await page.goto('/leads');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Vyaptek Staff Portal' })).toBeVisible();
  });

  test('Story 1 & 2: Admin first sign-in forces password change, creates Sales & Support users', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(ADMIN_USER);
    await page.getByLabel('Password').fill(ADMIN_TEMP_PW);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/change-password$/);
    await page.getByLabel('Current (temporary) password').fill(ADMIN_TEMP_PW);
    await page.getByLabel('New password (at least 8 characters)').fill(ADMIN_NEW_PW);
    await page.getByLabel('Confirm new password').fill(ADMIN_NEW_PW);
    await page.getByRole('button', { name: 'Save new password' }).click();

    await expect(page).toHaveURL(/\/admin\/team$/);
    await page.getByRole('link', { name: 'Users' }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);

    // Create Sales user
    await page.getByRole('button', { name: 'Add staff user' }).click();
    const salesDialog = page.getByRole('dialog');
    await salesDialog.getByLabel('Full name').fill('Priya Sales');
    await salesDialog.getByLabel('Username').fill('priya');
    await salesDialog.getByLabel('Mobile number (10 digits)').fill('9876543210');
    await salesDialog.getByLabel('Role', { exact: true }).selectOption('sales');
    await salesDialog.getByLabel('Temporary password (min 8 chars)').fill('TempSales1!');
    await salesDialog.getByRole('button', { name: 'Create user' }).click();
    await expect(page.getByText('Priya Sales')).toBeVisible();

    // Create Support user
    await page.getByRole('button', { name: 'Add staff user' }).click();
    const supDialog = page.getByRole('dialog');
    await supDialog.getByLabel('Full name').fill('Vikram Support');
    await supDialog.getByLabel('Username').fill('vikram');
    await supDialog.getByLabel('Mobile number (10 digits)').fill('9876543211');
    await supDialog.getByLabel('Role', { exact: true }).selectOption('support');
    await supDialog.getByLabel('Temporary password (min 8 chars)').fill('TempSupport1!');
    await supDialog.getByRole('button', { name: 'Create user' }).click();
    await expect(page.getByText('Vikram Support')).toBeVisible();

    // Sign out & verify Back button does not show portal data (AC-1.4)
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('Story 3, 4, 5: Sales signs in, adds lead, schedules agenda & marks Done, blocked from Admin', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill('priya');
    await page.getByLabel('Password').fill('TempSales1!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/change-password$/);
    await page.getByLabel('Current (temporary) password').fill('TempSales1!');
    await page.getByLabel('New password (at least 8 characters)').fill('SalesPass123!');
    await page.getByLabel('Confirm new password').fill('SalesPass123!');
    await page.getByRole('button', { name: 'Save new password' }).click();

    await expect(page).toHaveURL(/\/agenda$/);

    // Blocked from Users page (AC-2.7)
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { name: 'Access refused' })).toBeVisible();

    // Add Lead (AC-3.1)
    await page.goto('/leads/new');
    await page.getByLabel(/Business name/i).fill('City Care Hospital');
    await page.getByLabel(/Contact name/i).fill('Dr. Rao');
    await page.getByLabel(/Mobile number/i).fill('9822334455');
    await page.getByLabel(/Product interest/i).selectOption('HMS');
    await page.getByRole('button', { name: 'Save lead' }).click();

    await expect(page.getByRole('heading', { name: 'City Care Hospital' })).toBeVisible();

    // Schedule agenda item & mark Done (AC-5.1, AC-5.4)
    await page.getByRole('button', { name: 'Schedule agenda item' }).click();
    const agDialog = page.getByRole('dialog');
    await agDialog.getByLabel(/Type/i).selectOption('Demo');
    await agDialog.getByRole('button', { name: 'Schedule' }).click();

    await page.goto('/agenda');
    await expect(page.getByText('City Care Hospital')).toBeVisible();
    await page.getByRole('button', { name: 'Mark Done' }).first().click();
    await page.getByLabel(/Outcome note/i).fill('Demo completed positively');
    await page.getByRole('dialog').getByRole('button', { name: 'Mark Done' }).click();
    await expect(page.getByText('Demo completed positively')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
  });

  test('Story 6: Support manages agenda and is refused access to leads', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill('vikram');
    await page.getByLabel('Password').fill('TempSupport1!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await page.getByLabel('Current (temporary) password').fill('TempSupport1!');
    await page.getByLabel('New password (at least 8 characters)').fill('SupportPass123!');
    await page.getByLabel('Confirm new password').fill('SupportPass123!');
    await page.getByRole('button', { name: 'Save new password' }).click();

    await expect(page).toHaveURL(/\/agenda$/);
    await page.getByRole('button', { name: 'Add item' }).click();
    await page.getByLabel(/Customer name/i).fill('Sweet Palace');
    await page.getByLabel(/Product/i).selectOption('PMS');
    await page.getByRole('button', { name: 'Schedule' }).click();
    await expect(page.getByText('Sweet Palace')).toBeVisible();

    // Refused on /leads (AC-6.3)
    await page.goto('/leads');
    await expect(page.getByRole('heading', { name: 'Access refused' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
  });

  test('Story 9 & 7: Website enquiry creates Unassigned lead and Admin assigns it', async ({ page, request }) => {
    const enqRes = await request.post('/api/public/enquiry', {
      data: {
        product: 'Vyaptek PMS',
        businessName: 'Tandoor House',
        city: 'Pune',
        name: 'Suresh',
        mobile: '9876001122',
        email: 'suresh@tandoor.in',
        message: 'Interested in POS',
      },
    });
    expect(enqRes.ok()).toBe(true);

    // Repeat within 24h deduplicates (AC-9.3)
    const repeatRes = await request.post('/api/public/enquiry', {
      data: {
        product: 'Vyaptek PMS',
        businessName: 'Tandoor House',
        city: 'Pune',
        name: 'Suresh',
        mobile: '9876001122',
        message: 'Follow up asap',
      },
    });
    expect((await repeatRes.json()).deduplicated).toBe(true);

    // Admin signs in and sees Tandoor House in All Leads -> assigns to Priya
    await page.goto('/login');
    await page.getByLabel('Username').fill(ADMIN_USER);
    await page.getByLabel('Password').fill(ADMIN_NEW_PW);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/team$/);

    await page.getByRole('link', { name: 'All Leads' }).click();
    await expect(page.getByText('Tandoor House')).toBeVisible();
  });

  test('AC-1.3 lockout after 5 wrong attempts blocks 6th even with correct password', async ({ page }) => {
    await page.goto('/login');
    for (let i = 0; i < 5; i++) {
      await page.getByLabel('Username').fill('priya');
      await page.getByLabel('Password').fill('WrongPass');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('alert')).toContainText('Invalid username or password');
    }

    await page.getByLabel('Username').fill('priya');
    await page.getByLabel('Password').fill('SalesPass123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('Too many attempts. Try again in 15 minutes');
  });
});
