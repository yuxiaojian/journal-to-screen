// LOGIN-1: the show/hide password toggle on the sign-in page, driven through the real front end in Chromium.
// Only the synthetic fixture password is ever typed or inspected.
import { test, expect, guardedBrowserContext, PASSWORD } from './harness/fixtures.mjs';

const isLogin = (req) => req.method() === 'POST' && new URL(req.url()).pathname === '/api/login';

async function loginPage(bb, browser, opts = {}) {
  const s = await bb.start({ ai: false });
  const u = await bb.seedFamily('a');
  const g = await guardedBrowserContext(browser, opts);
  const page = await g.context.newPage();
  const logins = [];
  page.on('request', (r) => { if (isLogin(r)) logins.push(r); });
  await page.goto(`${s.base}/login`);
  return { s, u, g, page, logins };
}
const pwField = (page) => page.getByLabel('Password', { exact: true });
const toggle = (page) => page.getByRole('button', { name: 'Show password' });

test.describe('login password toggle', () => {
  test('starts hidden; the toggle shows and hides it, keeping the typed value and one fixed name', async ({ bb, browser }) => {
    const { page, g } = await loginPage(bb, browser);
    await expect(pwField(page)).toHaveAttribute('type', 'password');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(toggle(page)).toHaveAttribute('type', 'button');
    for (const [attr, v] of [['autocomplete', 'current-password'], ['autocapitalize', 'none'], ['autocorrect', 'off'], ['spellcheck', 'false']]) {
      await expect(pwField(page)).toHaveAttribute(attr, v);
    }
    await pwField(page).fill(PASSWORD);
    await toggle(page).click();
    await expect(pwField(page)).toHaveAttribute('type', 'text');
    await expect(pwField(page)).toHaveValue(PASSWORD);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Hide password' })).toHaveCount(0); // the name never changes
    await toggle(page).click();
    await expect(pwField(page)).toHaveAttribute('type', 'password');
    await expect(pwField(page)).toHaveValue(PASSWORD);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => ({ svgHidden: document.querySelector('#pwt svg').getAttribute('aria-hidden'), focusable: document.querySelector('#pwt svg').getAttribute('focusable'), inLabel: document.querySelectorAll('label button').length }))).toEqual({ svgHidden: 'true', focusable: 'false', inLabel: 0 });
    expect(g.blocked).toEqual([]);
  });

  test('Space and Enter on the toggle only flip it: no sign-in request; Enter in the field still signs in', async ({ bb, browser }) => {
    const { page, u, logins } = await loginPage(bb, browser);
    await page.getByLabel('Username').fill(u.uploader);
    await pwField(page).fill(PASSWORD);
    await toggle(page).focus();
    await page.keyboard.press('Space');
    await expect(pwField(page)).toHaveAttribute('type', 'text');
    await page.keyboard.press('Enter');
    await expect(pwField(page)).toHaveAttribute('type', 'password');
    await page.keyboard.press('Enter');
    await expect(pwField(page)).toHaveAttribute('type', 'text');
    expect(logins).toHaveLength(0);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await pwField(page).press('Enter');
    await expect(page.getByRole('heading', { name: 'Upload' })).toBeVisible();
    expect(logins).toHaveLength(1);
  });

  test('submitting with the password shown sends the right password and hides the field before the request', async ({ bb, browser }) => {
    const { page, u, logins } = await loginPage(bb, browser);
    let typeAtRequest = null;
    await page.route('**/api/login', async (route) => {
      typeAtRequest = await page.evaluate(() => document.getElementById('pw').type); // request is held while we look
      await route.continue();
    });
    await page.getByLabel('Username').fill(u.uploader);
    await pwField(page).fill(PASSWORD);
    await toggle(page).click();
    await expect(pwField(page)).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Upload' })).toBeVisible();
    expect(logins).toHaveLength(1);
    expect(logins[0].postDataJSON()).toEqual({ username: u.uploader, password: PASSWORD });
    expect(typeAtRequest).toBe('password');
  });

  test('a failed sign-in re-renders the field hidden and explains', async ({ bb, browser }) => {
    const { page, u } = await loginPage(bb, browser);
    await page.getByLabel('Username').fill(u.uploader);
    await pwField(page).fill('not-the-password');
    await toggle(page).click();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Sign-in failed.' })).toBeVisible();
    await expect(pwField(page)).toHaveAttribute('type', 'password');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  });

  test('on a 320px phone the toggle fits beside the field, is 44px square, shows focus and nothing overflows', async ({ bb, browser }) => {
    const { page } = await loginPage(bb, browser, { viewport: { width: 320, height: 640 } });
    await toggle(page).focus();
    const m = await page.evaluate(() => {
      const b = document.getElementById('pwt').getBoundingClientRect();
      const i = document.getElementById('pw').getBoundingClientRect();
      const cs = getComputedStyle(document.getElementById('pwt'));
      return { w: b.width, h: b.height, inputRight: i.right, btnLeft: b.left, btnRight: b.right, inputW: i.width, outline: cs.outlineStyle, outlineW: parseFloat(cs.outlineWidth), scroll: document.documentElement.scrollWidth, inner: window.innerWidth, inlineStyles: document.querySelectorAll('[style]').length };
    });
    expect(m.w).toBeGreaterThanOrEqual(44);
    expect(m.h).toBeGreaterThanOrEqual(44);
    expect(m.inputRight).toBeLessThanOrEqual(m.btnLeft);
    expect(m.btnRight).toBeLessThanOrEqual(m.inner);
    expect(m.inputW).toBeGreaterThan(150);
    expect(m.outline).not.toBe('none');
    expect(m.outlineW).toBeGreaterThanOrEqual(2);
    expect(m.scroll).toBeLessThanOrEqual(m.inner);
    expect(m.inlineStyles).toBe(0);
  });
});
