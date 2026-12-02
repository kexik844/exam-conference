import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const demoUser = { username: 'demo_anna', password: 'ConferenceGuest!28' };

function newAccount() {
  const username = `visitor${Date.now()}`;
  return {
    username,
    password: 'NewConference!42',
    full_name: 'Иванов Иван Иванович',
    phone: '8(900)123-45-67',
    email: `${username}@example.test`,
  };
}

async function fillRegistration(page, account) {
  await page.getByLabel('ФИО').fill(account.full_name);
  await page.getByLabel('Телефон').fill(account.phone);
  await page.getByLabel('Электронная почта').fill(account.email);
  await page.getByLabel('Логин').fill(account.username);
  await page.getByLabel('Пароль').fill(account.password);
}

async function signIn(page, username = demoUser.username, password = demoUser.password) {
  await page.goto('/login');
  await page.getByLabel('Логин').fill(username);
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
}

test('незарегистрированный посетитель перенаправляется на вход и не читает API профиля', async ({ page }) => {
  await page.goto('/profile');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Войти в кабинет' })).toBeVisible();
  expect((await page.request.get('/api/me/')).status()).toBe(401);
});

test('пустая регистрация отображает пять ошибок у полей', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  for (const label of ['ФИО', 'Телефон', 'Электронная почта', 'Логин', 'Пароль']) {
    await expect(page.getByLabel(label)).toHaveAttribute('aria-invalid', 'true');
  }
  await expect(page.getByText('Введите ФИО.', { exact: true })).toBeVisible();
});

test('форма показывает серверные ошибки формата рядом с полями', async ({ page }) => {
  await page.goto('/register');
  await fillRegistration(page, {
    full_name: 'Ivan Petrov', phone: '8900123', email: 'bad',
    username: 'логин123', password: 'Ab1234!',
  });
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  for (const label of ['ФИО', 'Телефон', 'Электронная почта', 'Логин', 'Пароль']) {
    await expect(page.getByLabel(label)).toHaveAttribute('aria-invalid', 'true');
  }
  await expect(page.getByText('Используйте только латинские буквы и цифры.')).toBeVisible();
  await expect(page.getByText('Пароль должен содержать не менее 8 символов.')).toBeVisible();
});

test('маска телефона расставляет знаки и поддерживает редактирование и вставку', async ({ page }) => {
  await page.goto('/register');
  const phone = page.getByLabel('Телефон');
  await phone.pressSequentially('89001234567');
  await expect(phone).toHaveValue('8(900)123-45-67');
  await phone.press('Backspace');
  await expect(phone).toHaveValue('8(900)123-45-6');
  await phone.pressSequentially('7');
  await expect(phone).toHaveValue('8(900)123-45-67');

  await phone.evaluate((input) => input.setSelectionRange(7, 8));
  await phone.pressSequentially('4');
  await expect(phone).toHaveValue('8(900)143-45-67');
  await phone.selectText();
  await phone.press('Backspace');
  await expect(phone).toHaveValue('');

  await phone.fill('+7 (900) 123-45-67');
  await expect(phone).toHaveValue('8(900)123-45-67');
  await phone.fill('9001234567');
  await expect(phone).toHaveValue('8(900)123-45-67');
});

test('повторный логин отмечен у поля', async ({ page }) => {
  const account = newAccount();
  expect((await page.request.post('/api/register/', { data: account })).status()).toBe(201);
  await page.goto('/register');
  await fillRegistration(page, account);
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page.getByLabel('Логин')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Этот логин уже занят.')).toBeVisible();
});

test('регистрация, вход и восстановление сессии после перезагрузки', async ({ page, context }) => {
  const account = newAccount();
  await page.goto('/register');
  await fillRegistration(page, { ...account, phone: '+7 (900) 123-45-67' });
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page.getByRole('status')).toHaveText('Аккаунт создан. Теперь можно войти.');
  await expect(page.getByLabel('Логин')).toHaveValue(account.username);
  await page.getByLabel('Пароль').fill(account.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole('heading', { name: account.full_name })).toBeVisible();
  const refreshCookie = (await context.cookies()).find(({ name }) => name === 'conference_refresh');
  expect(refreshCookie?.httpOnly).toBe(true);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await page.reload();
  await expect(page.getByText(account.email)).toBeVisible();
  await expect(page.getByText(account.phone)).toBeVisible();
});

test('вход с неверным паролем показывает ошибку', async ({ page }) => {
  await signIn(page, demoUser.username, 'incorrect-password');
  await expect(page.getByRole('alert')).toHaveText('Неверный логин или пароль.');
  await expect(page).toHaveURL(/\/login$/);
});

test('индикатор и блокировка повторной отправки работают', async ({ page }) => {
  let release;
  let entered;
  const waitForRelease = new Promise((resolve) => { release = resolve; });
  const waitForRequest = new Promise((resolve) => { entered = resolve; });
  let calls = 0;

  await page.route('**/api/login/', async (route) => {
    calls += 1;
    entered();
    await waitForRelease;
    await route.continue();
  });
  await signIn(page);
  await waitForRequest;
  try {
    await expect(page.getByRole('button', { name: 'Выполняем вход…' })).toBeDisabled();
    await page.locator('form').dispatchEvent('submit');
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/profile$/);
  expect(calls).toBe(1);
});

test('после выхода кабинет закрывается и refresh становится недоступным', async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/profile$/);
  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/profile');
  await expect(page).toHaveURL(/\/login$/);
  const csrf = await page.request.get('/api/csrf/');
  const { csrfToken } = await csrf.json();
  const refresh = await page.request.post('/api/token/refresh/', { headers: { 'X-CSRFToken': csrfToken } });
  expect(refresh.status()).toBe(401);
});

async function openBookingForm(page, start = new Date(Date.now() + 30 * 86400_000)) {
  await page.getByRole('link', { name: 'Новая заявка' }).click();
  await page.getByRole('button', { name: /Премьера/ }).click();
  const localStart = new Date(start.getTime() + 3 * 3600_000).toISOString().slice(0, 16);
  await page.getByLabel('Дата и время').fill(localStart);
  await page.getByLabel('Способ оплаты').selectOption('sbp');
  return localStart;
}

test('бронирование, конфликт времени и отмена заявки без перезагрузки', async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/profile$/);
  const start = new Date(Date.now() + 30 * 86400_000);
  await openBookingForm(page, start);
  const documentId = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('button', { name: 'Отправить заявку' }).click();
  const created = page.getByRole('link', { name: /Открыть заявку №/ });
  await expect(created).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentId);
  const detailsUrl = await created.getAttribute('href');
  await expect(page.getByRole('listitem').filter({ hasText: /Премьера/ }).first()).toContainText('СБП');

  const overlap = new Date(start.getTime() + 30 * 60_000);
  const localStart = await openBookingForm(page, overlap);
  await page.route('**/api/bookings/', (route) => route.abort(), { times: 1 });
  await page.getByRole('button', { name: 'Отправить заявку' }).click();
  await expect(page.getByRole('alert')).toHaveText('Сервер недоступен. Повторите попытку.');
  await page.getByRole('button', { name: 'Отправить заявку' }).click();
  await expect(page.getByRole('alert')).toContainText('Помещение уже забронировано на это время.');
  await expect(page.getByLabel('Дата и время')).toHaveValue(localStart);
  await expect(page.getByLabel('Способ оплаты')).toHaveValue('sbp');

  await page.goto(detailsUrl);
  await page.getByRole('button', { name: 'Отменить заявку' }).click();
  await page.getByRole('button', { name: 'Да, отменить' }).click();
  await expect(page.getByRole('status')).toHaveText('Заявка отменена.');
  await expect(page.getByText('Отменена', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Отменить заявку' })).toHaveCount(0);
});

test('фильтры, сортировка, пагинация и отзыв в мобильном кабинете', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Мои заявки' })).toBeVisible();
  await page.getByRole('button', { name: 'Далее' }).click();
  await expect(page.getByText('Страница 2')).toBeVisible();
  await page.getByLabel('Статус', { exact: true }).selectOption('completed');
  await page.getByLabel('Сортировка по дате').selectOption('start_at');
  await expect(page.locator('.booking-row')).toHaveCount(2);
  await expect(page.locator('.booking-row').first()).toContainText('★ 5 из 5');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.getByRole('link', { name: 'Новая заявка' }).click();
  await page.getByRole('button', { name: /Премьера/ }).click();
  await expect(page.getByRole('link', { name: 'К параметрам брони' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const future = new Date(Date.now() + 45 * 86400_000 + Math.floor(Math.random() * 1440) * 60_000);
  await page.getByLabel('Дата и время').fill(new Date(future.getTime() + 3 * 3600_000).toISOString().slice(0, 16));
  await page.getByLabel('Способ оплаты').selectOption('on_site');
  await page.getByRole('button', { name: 'Отправить заявку' }).click();
  await page.getByRole('link', { name: /Открыть заявку №/ }).click();
  const id = /\/bookings\/(\d+)$/.exec(new URL(page.url()).pathname)[1];
  await expect(page.getByRole('heading', { name: 'Оставить отзыв' })).toHaveCount(0);

  const adminContext = await browser.newContext();
  try {
    const admin = await adminContext.newPage();
    await admin.goto(new URL(`/admin/bookings/booking/${id}/change/`, page.url()).href);
    await admin.locator('#id_username').fill('demo_admin');
    await admin.locator('#id_password').fill('ConferenceAdmin!28');
    await admin.locator('input[type=submit]').click();
    await admin.locator('#id_status').selectOption('completed');
    await admin.locator('input[name=_save]').click();
    await expect(admin).toHaveURL(/\/admin\/bookings\/booking\/$/);
  } finally {
    await adminContext.close();
  }

  await page.reload();
  await page.getByLabel('Оценка').selectOption('4');
  await page.getByLabel('Комментарий').fill('Удобный зал для конференции.');
  await page.getByRole('button', { name: 'Отправить отзыв' }).click();
  await expect(page.getByRole('status')).toHaveText('Отзыв отправлен.');
  await expect(page.getByText('★ 4 из 5 · Отзыв оставлен')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Удобный зал для конференции.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Отправить отзыв' })).toHaveCount(0);
});

test('навигация между формами и обе формы доступны на небольшом экране', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Войти в кабинет' })).toBeVisible();
  const capture = process.env.CAPTURE_FORMS_DIR;
  if (capture) await page.screenshot({ path: join(capture, 'login.png'), fullPage: true });

  await page.getByRole('link', { name: 'Зарегистрироваться' }).click();
  await expect(page.getByRole('heading', { name: 'Создать аккаунт' })).toBeVisible();
  if (capture) await page.screenshot({ path: join(capture, 'register.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Зарегистрироваться' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('link', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Войти в кабинет' })).toBeVisible();
});

test('после пяти неудачных входов сервер блокирует форму и показывает отсчёт', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Логин').fill(demoUser.username);
  await page.getByLabel('Пароль').fill('wrong-password');
  const submit = page.getByRole('button', { name: 'Войти', exact: true });
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = page.waitForResponse('**/api/login/');
    await submit.click();
    expect((await response).status()).toBe(attempt === 5 ? 429 : 401);
  }
  await expect(page.getByRole('alert')).toHaveText('Слишком много попыток. Попробуйте позже.');
  const timer = page.getByRole('timer');
  await expect(timer).toHaveText('До следующей попытки: 60 сек.');
  await expect(timer).toHaveText('До следующей попытки: 59 сек.');
  await page.getByLabel('Пароль').fill(demoUser.password);
  await expect(submit).toBeDisabled();
});

test('после пяти неудачных регистраций появляется отдельный отсчёт', async ({ page }) => {
  await page.clock.install();
  await page.goto('/register');
  const submit = page.getByRole('button', { name: 'Зарегистрироваться', exact: true });
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = page.waitForResponse('**/api/register/');
    await submit.click();
    expect((await response).status()).toBe(attempt === 5 ? 429 : 400);
  }
  await expect(page.getByRole('timer')).toBeVisible();
  await expect(submit).toBeDisabled();
  await page.clock.fastForward(61_000);
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect(submit).toBeEnabled();
});
