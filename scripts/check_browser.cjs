const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');

const origin = process.env.CROSTA_BASE_URL || 'http://localhost:5180';
const output = path.resolve('artifacts/browser');
const screenshots = process.env.CROSTA_SCREENSHOTS === '1';
const token = Date.now().toString(36);

async function open(context, problems) {
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(String(error)));
  page.on('response', response => {
    if (response.status() >= 500) problems.push(response.status() + ' ' + response.url());
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    problems.push('External request: ' + url.origin);
    return route.abort();
  });
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.locator('#menu-grid article').first().waitFor();
  return page;
}

async function signIn(page, login) {
  await page.locator('.header-user-area-slot button').filter({ hasText: 'Войти', visible: true }).first().click();
  await page.locator('#login-email').fill(login);
  await page.locator('#login-pwd').fill(login.startsWith('admin') ? 'Admin123!' : 'Kitchen123!');
  await page.locator('#login-form').getByRole('button', { name: 'Войти', exact: true }).click();
  await page.locator('#view-staff').waitFor();
}

async function shot(page, filename) {
  if (!screenshots) return;
  fs.mkdirSync(output, { recursive: true });
  await page.screenshot({ path: path.join(output, filename), animations: 'disabled' });
}

async function main() {
  const browser = await chromium.launch({ channel: process.env.CROSTA_BROWSER || 'msedge', headless: true });
  const errors = [];
  try {
    const recovering = await browser.newPage();
    await recovering.route('**/api/menu', route => route.fulfill({
      status: 503, json: { error: 'База данных временно недоступна.' }
    }), { times: 1 });
    await recovering.goto(origin + '/#/pizza/PZ-001', { waitUntil: 'networkidle' });
    const retry = recovering.getByRole('button', { name: 'Повторить', exact: true });
    await retry.waitFor();
    assert.equal(await recovering.locator('#store-load-message').innerText(), 'Не удалось загрузить меню.');
    await retry.press('Enter');
    await recovering.locator('#detail-toppings-disclosure summary').waitFor();
    await recovering.locator('#store-load-status').waitFor({ state: 'hidden' });
    assert.equal(await recovering.evaluate(() => document.activeElement.id), 'detail-name');
    await recovering.close();

    const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    const page = await open(desktop, errors);
    assert.equal(await page.locator('#menu-grid article').count() >= 9, true);
    const themeToggle = page.getByRole('button', { name: 'Переключить тему' });
    const readTheme = () => page.evaluate(() => ({
      name: document.documentElement.dataset.theme,
      background: getComputedStyle(document.body).backgroundColor
    }));
    assert.deepEqual(await readTheme(), { name: 'light', background: 'rgb(244, 244, 238)' });
    await themeToggle.click();
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(23, 24, 21)');
    assert.equal(await themeToggle.getAttribute('aria-pressed'), 'true');
    await page.reload({ waitUntil: 'networkidle' });
    assert.deepEqual(await readTheme(), { name: 'dark', background: 'rgb(23, 24, 21)' });
    await page.waitForFunction(() => {
      return [...document.querySelectorAll('.theme-icon-slot use')].some(icon =>
        icon.getAttribute('href').endsWith('#sun') && icon.getBBox().width > 0);
    });
    await shot(page, 'catalog-dark.png');
    await themeToggle.click();
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(244, 244, 238)');
    await page.locator('#menu-grid').scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, -500);
    await page.waitForFunction(() => [...document.querySelectorAll('#menu-grid img')].slice(0, 3).every(a => a.complete && a.naturalWidth > 0));
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, 'catalog-desktop.png');

    const toggle = page.getByRole('button', { name: 'Фильтры меню' });
    await toggle.focus();
    await toggle.press('Enter');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    await page.locator('#filter-size').selectOption('1');
    assert.equal(await page.locator('#menu-grid article').count() >= 7, true);
    assert.equal(await page.locator('#menu-grid article').filter({ hasText: 'Трюфельная с лесными грибами' }).count(), 0);
    await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
    await page.locator('#search-input').fill('МаРгАрИтА');
    assert.equal(await page.locator('#menu-grid article').count(), 1);
    await page.getByRole('button', { name: /О рецепте/ }).click();
    await page.locator('#view-product-detail').waitFor();
    const additionsToggle = page.locator('#detail-toppings-disclosure summary');
    const removalsToggle = page.locator('#detail-removal-disclosure summary');
    assert.equal(await page.locator('#detail-toppings-disclosure').getAttribute('open'), null);
    assert.equal(await page.locator('#detail-removal-disclosure').getAttribute('open'), null);
    await additionsToggle.press('Enter');
    await page.locator('#detail-toppings-options input').first().check();
    const extra = await page.locator('#detail-toppings-options input:checked').getAttribute('data-ingredient');
    await removalsToggle.click();
    const removal = page.locator('#detail-removal-options input').filter({ visible: true });
    const removals = await removal.all();
    for (const item of removals) {
      if (await item.getAttribute('data-ingredient') !== extra) { await item.check(); break; }
    }
    const customPrice = await page.locator('#detail-price-total').textContent();
    await additionsToggle.click();
    await removalsToggle.click();
    await page.locator('#detail-toppings-panel').waitFor({ state: 'hidden' });
    await page.locator('#detail-removal-panel').waitFor({ state: 'hidden' });
    assert.match(await additionsToggle.innerText(), /Выбрано: 1/);
    assert.match(await removalsToggle.innerText(), /Выбрано: 1/);
    assert.equal(await page.locator('#detail-price-total').textContent(), customPrice);
    await additionsToggle.click();
    await removalsToggle.click();
    await page.locator('[data-detail-size]').last().click();
    assert.equal(await page.locator('#detail-toppings-options input:checked').count(), 1);
    assert.equal(await page.locator('#detail-removal-options input:checked').count(), 1);
    await page.waitForFunction(() => {
      const icons = [...document.querySelectorAll('#view-product-detail svg.ui-icon')]
        .filter(icon => icon.getClientRects().length);
      return icons.length > 10 && icons.every(icon =>
        icon.querySelector('use').getAttribute('href').startsWith('/icons/neat-icons-free/') && icon.getBBox().width > 0);
    });
    await page.getByRole('button', { name: 'Оставить отзыв' }).click();
    const rating = page.locator('#detail-star-rating-slot');
    const threeStars = rating.getByRole('button', { name: '3 из 5 звёзд' });
    await threeStars.click();
    assert.equal(await threeStars.getAttribute('aria-pressed'), 'true');
    await page.waitForFunction(() => {
      const stars = [...document.querySelectorAll('#detail-star-rating-slot .rating-solid')];
      return stars.length === 5 && stars[2].style.opacity !== '' &&
        Number(stars[2].style.opacity) === 1 && Number(stars[3].style.opacity) === 0;
    });
    await shot(page, 'customization.png');
    await page.locator('#view-product-detail').getByRole('button', { name: /В корзину/ }).click();
    const cartStep = step => page.locator(`#cart-items [data-cart-step="${step}"]`);
    await cartStep(1).press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.cartStep), '1');
    await cartStep(-1).press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.cartStep), '-1');
    await page.locator('#delivery-method').selectOption('Pickup');
    assert.equal(await page.locator('#cust-address').isVisible(), false);
    await page.locator('#cust-payment').selectOption('WalletOnline');
    assert.equal(await page.locator('#payment-demo-info').isVisible(), true);
    await page.locator('#promo-code-input').fill('crosta10');
    await page.locator('#cart-promo-box').getByRole('button').first().click();
    const total = await page.locator('#summary-total').textContent();
    await page.locator('#cust-name').fill('Браузерный тест');
    await page.locator('#cust-phone').fill('+373 000 00099');
    await page.locator('#cust-email').fill('browser-' + token + '@example.test');
    await page.locator('#gdpr-consent').check();
    await shot(page, 'checkout.png');
    const orderResponse = page.waitForResponse(res => res.url().endsWith('/api/orders') && res.request().method() === 'POST');
    await page.locator('#btn-submit-order').click();
    const placed = await orderResponse;
    assert.equal(placed.status(), 201, await placed.text());
    const order = await placed.json();
    assert.equal(total, '€' + order.totalEur.toFixed(2));
    await page.locator('#tracked-order-card').getByText(order.orderNumber, { exact: true }).waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#tracked-order-card').getByText(order.orderNumber, { exact: true }).waitFor();
    await page.evaluate(() => { window.print = () => { window.printed = document.getElementById('print-receipt-sheet').textContent; }; });
    await page.getByRole('button', { name: 'Распечатать подтверждение' }).click();
    assert.match(await page.evaluate(() => window.printed), new RegExp(order.orderNumber));

    const kitchen = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const kitchenPage = await open(kitchen, errors);
    await signIn(kitchenPage, 'kitchen@crosta.eu');
    const kitchenRow = kitchenPage.getByRole('row').filter({ hasText: order.orderNumber });
    await kitchenRow.waitFor();
    assert.equal(await kitchenPage.locator('#admin-actions').isVisible(), false);
    for (const step of ['Принять на кухню', 'Отправить в печь', 'Готов к выдаче', 'Подтвердить выдачу']) {
      await kitchenRow.getByRole('button', { name: step, exact: true }).click();
    }
    await kitchenRow.getByText('Выполнен', { exact: true }).waitFor();
    await page.locator('#tracked-order-card').getByText('Выполнен', { exact: true }).first().waitFor({ timeout: 15_000 });

    const manager = await browser.newContext({ viewport: { width: 1440, height: 930 }, acceptDownloads: true });
    const adminPage = await open(manager, errors);
    await signIn(adminPage, 'admin@crosta.eu');
    await adminPage.locator('#admin-kpi-gross').waitFor();
    await adminPage.getByRole('button', { name: 'Ингредиенты', exact: true }).click();
    await adminPage.locator('#admin-registry').getByText('Цена добавки, €').waitFor();
    await adminPage.locator('#admin-registry').getByRole('button', { name: 'Свернуть' }).click();
    const downloading = adminPage.waitForEvent('download');
    await adminPage.getByRole('link', { name: 'Скачать Excel' }).click();
    assert.equal((await downloading).suggestedFilename(), 'crosta-report.xlsx');
    await adminPage.evaluate(() => { window.print = () => { window.printed = document.getElementById('print-receipt-sheet').textContent; }; });
    await adminPage.getByRole('button', { name: 'Печать / PDF' }).click();
    assert.match(await adminPage.evaluate(() => window.printed), /Среднее время выполнения/);
    const pdf = await adminPage.pdf({ format: 'A4' });
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
    if (screenshots) fs.writeFileSync(path.join(output, 'report.pdf'), pdf);
    await shot(adminPage, 'admin.png');

    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce'
    });
    const mobile = await open(phone, errors);
    await mobile.evaluate(() => scrollTo(0, 0));
    const fitsViewport = (page, width) => page.evaluate(max => document.documentElement.scrollWidth <= max, width);
    assert.equal(await fitsViewport(mobile, 390), true);
    await shot(mobile, 'catalog-mobile.png');
    await mobile.getByRole('button', { name: 'Фильтры меню' }).click();
    assert.equal(await mobile.locator('#filter-size').isVisible(), true);
    assert.equal(await mobile.locator('#catalog-filter-panel').evaluate(node => node.getAnimations().length), 0);
    assert.equal(await fitsViewport(mobile, 390), true);
    await mobile.evaluate(() => { location.hash = '#/pizza/PZ-002'; });
    await mobile.locator('#detail-toppings-disclosure summary').click();
    const mobileAdditions = mobile.locator('#detail-toppings-panel');
    assert.equal(await mobileAdditions.isVisible(), true);
    assert.equal(await mobileAdditions.evaluate(node => node.getAnimations().length), 0);
    await mobile.locator('#detail-removal-disclosure summary').click();
    assert.equal(await mobile.locator('#detail-removal-panel').isVisible(), true);
    assert.equal(await fitsViewport(mobile, 390), true);
    await shot(mobile, 'customization-mobile.png');
    await mobile.getByRole('button', { name: 'Оставить отзыв' }).click();
    await mobile.locator('#detail-star-rating-slot').getByRole('button', { name: '2 из 5 звёзд' }).press('Enter');
    assert.deepEqual(await mobile.locator('#detail-star-rating-slot .rating-solid').evaluateAll(stars =>
      stars.map(star => Number(star.style.opacity))), [1, 1, 0, 0, 0]);
    await mobile.locator('#tab-track').click();
    await mobile.locator('#track-search-input').fill(order.orderNumber);
    await mobile.getByRole('button', { name: 'Найти заказ' }).click();
    await mobile.locator('#tracked-order-card').getByText(order.orderNumber, { exact: true }).waitFor();
    assert.equal(await fitsViewport(mobile, 390), true);
    await shot(mobile, 'tracking-mobile.png');
    const narrowContext = await browser.newContext({
      viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true
    });
    const narrow = await open(narrowContext, errors);
    assert.equal(await fitsViewport(narrow, 320), true);
    const loginBox = await narrow.getByRole('button', { name: 'Войти', exact: true }).boundingBox();
    assert.ok(loginBox.x + loginBox.width <= 320);
    await narrow.evaluate(() => { location.hash = '#/pizza/PZ-001'; });
    const buy = narrow.locator('#btn-detail-add');
    await buy.waitFor();
    assert.equal(await fitsViewport(narrow, 320), true);
    const buyBox = await buy.boundingBox();
    assert.ok(buyBox.x + buyBox.width <= 320);
    assert.deepEqual(errors, []);
    console.log('PASS: desktop and 390px mobile, keyboard, catalogue, ingredient disclosures, checkout, tracking, kitchen, reports, local assets');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
