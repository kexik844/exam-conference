import { expect, test } from '@playwright/test';

const demoUser = { username: 'demo_anna', password: 'ConferenceGuest!28' };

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
