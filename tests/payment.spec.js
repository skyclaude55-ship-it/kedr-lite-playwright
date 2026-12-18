const { test, expect } = require('@playwright/test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

test.beforeEach(async ({ page }) => {
  // В демосборке 2.1 это исключает случайные сбои и потерю ответа.
  // Валидация, обработчики кликов и расчёт списаний остаются исходными.
  await page.addInitScript(() => { Math.random = () => 0.75; });
  await page.clock.install();
  await page.goto(pathToFileURL(path.resolve(__dirname, '../kedr_lite.html')).href);
});

async function pay(page, amount, id, twice = false) {
  await page.getByLabel('Сумма платежа').fill(amount);
  const button = page.getByRole('button', { name: 'Оплатить' });
  if (twice) await button.dblclick({ delay: 50 });
  else await button.click();

  // Первый ответ может появиться раньше второго. При фиксированном значении
  // 0.75 обе операции завершаются за один шаг по 1025 мс.
  // Даём завершиться и второму таймеру перед проверкой итоговой суммы.
  await page.clock.runFor(1500);
  const status = page.locator('#status');
  await expect(status).not.toHaveText('Обработка…', { timeout: 6000 });
  await page.locator('.wrap').screenshot({ path: 'evidence/' + id + '.png' });
  const result = {
    total: (await page.locator('#total').innerText()).replace(/\s/g, ''),
    charges: await page.locator('#log tbody tr').filter({ hasText: 'списано успешно' }).count(),
    status: await status.innerText()
  };
  if (amount === '0' || amount === 'abc') {
    result.providerCalls = await page.locator('#log tbody tr td:nth-child(2)')
      .filter({ hasText: /Основной|Резервный/ }).count();
  }
  console.log(id, JSON.stringify(result));
  return result;
}

const singlePayment = { total: '500', charges: 1, status: '✅ Оплата прошла: 500 ₽' };

test('TC-01 Оплата 500 ₽', async ({ page }) => {
  expect(await pay(page, '500', 'TC-01')).toEqual(singlePayment);
});

for (const [id, input] of [['TC-02', '0'], ['TC-03', 'abc']]) {
  test(id + ' Отклонить сумму «' + input + '»', async ({ page }) => {
    expect(await pay(page, input, id)).toEqual({
      total: '0', charges: 0, providerCalls: 0,
      status: expect.stringMatching(/ошиб|невер|некоррект|введите|больше нуля|положитель|формат|числ|недопустим|невалид/i)
    });
  });
}

test('TC-04 Двойной клик списывает 500 ₽ один раз', async ({ page }) => {
  expect(await pay(page, '500', 'TC-04', true)).toEqual(singlePayment);
});
