import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const widths = [
  { width: 390, height: 844 },
  { width: 1366, height: 900 },
];
const admin = { username: 'demo_admin', password: 'ConferenceAdmin!28' };

async function checkScreen(page, width, name) {
  await expect(page.locator('h1')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  await expect(page.locator('.loader')).toHaveCount(0);
  const target = process.env.CAPTURE_PRACTICE_DIR;
  if (target) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(target, `${width}-${name}.png`), fullPage: true, animations: 'disabled' });
  }
}

async function signIn(page, username, password) {
  await page.goto('/login');
  await page.getByLabel('Логин').fill(username);
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Мои заявки' })).toBeVisible();
}

function moscowInput(date) {
  return new Date(date.getTime() + 3 * 3600_000).toISOString().slice(0, 16);
}

for (const viewport of widths) {
  test(`полная цепочка регистрации, брони, статуса и отзыва — ${viewport.width}px`, async ({ page, browser, baseURL }) => {
    await page.setViewportSize(viewport);
    const username = `practice${viewport.width}${Date.now().toString(36)}`;
    const password = 'Examination!Portal10';
    const name = 'Александровский Александрович Константинопольский';
    await page.goto('/register');
    await checkScreen(page, viewport.width, 'register');
    await page.getByLabel('ФИО').focus();
    await page.keyboard.type(name);
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Телефон')).toBeFocused();
    await page.keyboard.type('89001234567');
    await expect(page.getByLabel('Телефон')).toHaveValue('8(900)123-45-67');
    await page.getByLabel('Электронная почта').fill(`${username}${'abc'.repeat(10)}@example.test`);
    await page.getByLabel('Логин').fill(username);
    await page.getByLabel('Пароль').fill(password);
    await page.keyboard.press('Enter');
    await expect(page.getByText('Аккаунт создан. Теперь можно войти.')).toBeVisible();
    await checkScreen(page, viewport.width, 'login');
    await page.getByLabel('Пароль').fill(password);
    await page.keyboard.press('Enter');
    await expect(page.getByText('У вас пока нет заявок.')).toBeVisible();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Новая заявка' }).click();
    await expect(page.locator('.room-card')).toHaveCount(6);
    await checkScreen(page, viewport.width, 'catalog');
    await page.getByRole('navigation', { name: 'Страницы каталога' }).getByRole('button', { name: 'Далее' }).click();
    await expect(page).toHaveURL(/\/rooms\?page=2$/);
    await expect(page.locator('.room-card')).toHaveCount(2);
    await page.goBack();
    await expect(page.locator('.room-card')).toHaveCount(6);
    await page.getByLabel('Тип помещения').selectOption('cinema');
    await expect(page.locator('.room-card')).toHaveCount(2);
    await page.getByLabel('Вместимость').selectOption('100');
    await expect(page.getByText('По вашим фильтрам помещения не найдены.')).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel('Вместимость')).toHaveValue('');
    await expect(page.getByLabel('Тип помещения')).toHaveValue('cinema');

    const room = page.getByRole('link', { name: /Премьера/ });
    await room.click();
    await expect(page.getByRole('heading', { name: 'Параметры брони' })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/rooms\?room_type=cinema$/);
    await expect(page.getByLabel('Тип помещения')).toHaveValue('cinema');
    await room.focus();
    await page.keyboard.press('Enter');
    const start = page.getByLabel('Дата и время');
    const payment = page.getByLabel('Способ оплаты');
    await expect(payment).toBeVisible();
    await start.fill(moscowInput(new Date(Date.now() - 86400_000)));
    expect(await start.evaluate((input) => input.validity.rangeUnderflow)).toBe(true);
    expect(await payment.evaluate((input) => input.validity.valueMissing)).toBe(true);
    const offset = 120 + Math.floor(Math.random() * 365);
    const future = new Date(Date.now() + offset * 86400_000);
    const startValue = moscowInput(future);
    await start.fill(startValue);
    await payment.selectOption('sbp');
    await checkScreen(page, viewport.width, 'booking-form');

    const submit = page.getByRole('button', { name: 'Отправить заявку' });
    await page.route('**/api/bookings/', (route) => route.abort(), { times: 1 });
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Сервер недоступен. Повторите попытку.');
    await expect(start).toHaveValue(startValue);
    await expect(payment).toHaveValue('sbp');
    await submit.click();
    const created = page.getByRole('link', { name: /Открыть заявку №/ });
    await expect(created).toBeVisible();
    await expect(page.locator('.booking-row')).toHaveCount(1);
    const detailsUrl = await created.getAttribute('href');
    const id = detailsUrl.split('/').at(-1);
    await checkScreen(page, viewport.width, 'profile');
    await created.click();
    await expect(page).toHaveURL(new RegExp(`/bookings/${id}$`));
    await expect(page.locator('.detail-status .status-tag')).toHaveText('Новая');
    await expect(page.getByRole('heading', { name: 'Оставить отзыв' })).toHaveCount(0);
    await checkScreen(page, viewport.width, 'booking-details');

    const adminContext = await browser.newContext({ baseURL, viewport, timezoneId: 'UTC' });
    try {
      const adminPage = await adminContext.newPage();
      await signIn(adminPage, admin.username, admin.password);
      await adminPage.getByRole('link', { name: 'Управление заявками' }).click();
      await expect(adminPage.locator('.admin-table tbody tr')).toHaveCount(6);
      await checkScreen(adminPage, viewport.width, 'admin');
      await adminPage.getByLabel('Логин клиента').fill(username);
      await adminPage.getByRole('button', { name: 'Применить' }).click();
      await expect(adminPage).toHaveURL(new RegExp(`search=${username}$`));
      const row = adminPage.getByRole('row').filter({ has: adminPage.getByRole('rowheader', { name: `№${id}`, exact: true }) });
      await expect(row).toContainText(username);
      await expect(row).toContainText('МСК');
      await expect(adminPage.locator('.admin-table tbody tr')).toHaveCount(1);
      expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      for (const action of ['Назначить', 'Завершить']) {
        await row.getByRole('button', { name: action }).click();
        const dialog = adminPage.getByRole('dialog');
        await expect(dialog.getByRole('button', { name: 'Отмена' })).toBeFocused();
        await adminPage.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(row.getByRole('button', { name: action })).toBeFocused();
        await adminPage.keyboard.press('Enter');
        await dialog.getByRole('button', { name: 'Подтвердить' }).click();
        await expect(adminPage.getByText(`Статус заявки №${id} изменён.`)).toBeVisible();
        await expect(row).toContainText(action === 'Назначить' ? 'Мероприятие назначено' : 'Завершено');
      }
      await row.getByRole('button', { name: 'История' }).click();
      await expect(adminPage.getByRole('dialog').getByRole('listitem')).toHaveCount(2);
      await adminPage.getByRole('button', { name: 'Закрыть' }).click();
      await adminPage.goBack();
      await expect(adminPage.getByLabel('Логин клиента')).toHaveValue('');
      await adminPage.goForward();
      await expect(adminPage.getByLabel('Логин клиента')).toHaveValue(username);
      await expect(row).toBeVisible();
    } finally {
      await adminContext.close();
    }

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Оставить отзыв' })).toBeVisible();
    const rating = page.getByRole('group', { name: 'Оценка' });
    const firstStar = rating.getByRole('radio', { name: '1 из 5' });
    expect(await firstStar.evaluate((input) => input.validity.valueMissing)).toBe(true);
    await rating.getByRole('radio', { name: '3 из 5' }).click();
    await expect(rating.getByRole('radio', { name: '3 из 5' })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(rating.getByRole('radio', { name: '4 из 5' })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(rating.getByRole('radio', { name: '5 из 5' })).toBeChecked();
    await checkScreen(page, viewport.width, 'review');
    await page.getByLabel('Комментарий').fill('Удобный зал, мероприятия прошли по расписанию.');
    await page.getByRole('button', { name: 'Отправить отзыв' }).click();
    await expect(page.getByText('Отзыв отправлен.')).toBeVisible();
    await expect(page.getByText('★ 5 из 5 · Отзыв оставлен')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Удобный зал, мероприятия прошли по расписанию.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Отправить отзыв' })).toHaveCount(0);
  });
}

test('каталог загружает одну страницу и предлагает повтор при потере связи', async ({ page }) => {
  const requests = [];
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  await page.route(/\/api\/rooms\/\?/, async (route) => {
    requests.push(new URL(route.request().url()).searchParams.get('page'));
    if (requests.length === 1) {
      await wait;
      await route.abort();
    } else await route.continue();
  });
  await signIn(page, 'demo_maria', 'ConferenceGuest!28');
  await page.getByRole('link', { name: 'Помещения', exact: true }).click();
  try {
    await expect(page.getByText('Загружаем помещения…')).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toHaveText('Сервер недоступен. Повторите попытку.');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.locator('.room-card')).toHaveCount(6);
  expect(requests).toEqual(['1', '1']);
});
