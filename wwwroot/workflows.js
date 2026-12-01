const element = id => document.getElementById(id);
const isStaff = () => ['Admin', 'Kitchen'].includes(currentUser?.role);
const isCustomer = () => currentUser?.role === 'Customer';
const cents = value => Math.round((value + Number.EPSILON * Math.max(1, value)) * 100) / 100;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

async function callApi(path, method = 'GET', data, { allowUnauthorized = false } = {}) {
  const res = await fetch(path, { method, headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined, cache: 'no-store' });
  const payload = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (res.status === 401 && allowUnauthorized) return null;
  if (!res.ok) {
    const defaults = { 400: 'Проверьте поля формы.', 401: 'Войдите в аккаунт.', 403: 'Для этого действия нужны другие права.',
      404: 'Запись не найдена.', 409: 'Такая запись уже существует.', 429: 'Слишком много запросов. Подождите минуту.' };
    const error = new Error(payload?.error || defaults[res.status] || 'Сервис временно недоступен.');
    error.status = res.status;
    throw error;
  }
  return payload;
}

async function loadAllData() {
  const status = element('store-load-status');
  const message = element('store-load-message');
  const retry = element('store-load-retry');
  if (retry.getAttribute('aria-disabled') === 'true') return;
  const retrying = document.activeElement === retry;
  if (!menu.length || !status.hidden) {
    status.hidden = false;
    message.textContent = 'Загружаем меню…';
    retry.hidden = !retrying;
    retry.setAttribute('aria-disabled', 'true');
  }
  try {
    const [catalog, knownSizes, offers, toppings, user] = await Promise.all([
      callApi('/api/menu'), callApi('/api/sizes'), callApi('/api/promotions'), callApi('/api/ingredients'),
      callApi('/api/auth/me', 'GET', undefined, { allowUnauthorized: true })
    ]);
    menu = catalog;
    sizes = knownSizes;
    promotions = offers;
    ingredients = toppings;
    currentUser = user;
    if (currentUser?.role === 'Admin') allPizzasAdmin = await callApi('/api/menu/all');
    else allPizzasAdmin = [];
    if (isCustomer()) {
      await refreshUserProfile();
      for (const [id, value] of [['cust-name', currentUser.fullName], ['cust-phone', currentUser.phone],
        ['cust-email', currentUser.email], ['cust-address', currentUser.defaultAddress]]) {
        if (!element(id).value) element(id).value = value;
      }
    } else userProfileDetails = null;

    populateSelect('filter-size', sizes, s => s.diameterCm + ' см');
    populateSelect('filter-ingredient', ingredients, ingredient => ingredient.name);
    updateHeaderAuth();
    updateActiveBadge();
    renderPromotions();
    renderMenu();
    renderCart();
    renderProfileView();
    handleRouting();
    if (retrying && document.activeElement === retry) {
      const destination = element('view-product-detail').classList.contains('hidden')
        ? element('catalog') : element('detail-name');
      destination.focus({ preventScroll: true });
    }
    status.hidden = true;
  } catch {
    status.hidden = false;
    message.textContent = menu.length ? 'Не удалось обновить меню.' : 'Не удалось загрузить меню.';
    retry.hidden = false;
  } finally {
    retry.removeAttribute('aria-disabled');
  }
}

function populateSelect(id, options, label) {
  const select = element(id);
  const previous = select.value;
  select.options.length = 1;
  for (const option of options) select.add(new Option(label(option), option.id));
  select.value = Array.from(select.options).some(option => option.value === previous) ? previous : '';
}

function resetCatalogFilters() {
  for (const id of ['search-input', 'filter-size', 'filter-ingredient']) element(id).value = '';
  setCategory('Все');
}

function scrollToStoreSection(id) {
  const section = element(id);
  section.focus({ preventScroll: true });
  section.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

function initializeDisclosure(toggle) {
  const panel = element(toggle.getAttribute('aria-controls'));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let animation;
  toggle.addEventListener('click', () => {
    const opening = toggle.getAttribute('aria-expanded') !== 'true';
    const from = panel.hidden ? 0 : panel.getBoundingClientRect().height;
    animation?.cancel();
    toggle.setAttribute('aria-expanded', String(opening));
    panel.hidden = false;
    panel.inert = !opening;
    if (reduce.matches) {
      panel.hidden = !opening;
      return;
    }
    const to = opening ? panel.scrollHeight : 0;
    animation = panel.animate([{ height: from + 'px' }, { height: to + 'px' }], {
      duration: opening ? 210 : 150, easing: 'cubic-bezier(.22,.68,.2,1)'
    });
    animation.onfinish = () => { panel.hidden = !opening; };
  });
}

function preferredSize(pizza) {
  const defaultSize = sizes.find(size => size.code === 'M' && pizza.sizeIds.includes(size.id));
  return defaultSize?.id ?? pizza.sizeIds[0];
}

function pizzaPhoto(pizza, compact) {
  if (!pizza.photoUrl) return renderPizzaIllustrationSvg(pizza.sku, compact ? 150 : 240);
  return `<img class="pizza-photo ${compact ? 'pizza-photo-card' : 'pizza-photo-detail'}" src="${esc(pizza.photoUrl)}"
    alt="${esc(pizza.name)}" width="640" height="426" ${compact && pizza.id > 3 ? 'loading="lazy"' : ''} decoding="async">`;
}

function clickPromotionById(id) {
  const promotion = promotions.find(p => p.id === id);
  if (promotion) clickPromotionCard(promotion.promoCode, promotion.targetCategory);
}

function populateCustomization(pizza) {
  const extras = ingredients.filter(ingredient => ingredient.isExtra);
  const customary = ingredients.filter(ingredient => pizza.ingredientIds.includes(ingredient.id));
  function updateCounts() {
    for (const [id, selected] of [
      ['detail-toppings-count', selectedDetailToppings],
      ['detail-removal-count', selectedDetailRemovals]
    ]) {
      const count = Object.keys(selected).length;
      const summary = element(id);
      summary.textContent = count > 0 ? 'Выбрано: ' + count : '';
      summary.hidden = count === 0;
    }
  }
  function draw(target, options, selected, opposite, removing) {
    const container = element(target);
    container.replaceChildren();
    for (const item of options) {
      const label = document.createElement('label');
      label.className = 'option-choice';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.dataset.ingredient = item.id;
      check.addEventListener('change', () => {
        if (check.checked) {
          selected[item.id] = true;
          delete opposite[item.id];
          const twin = element(removing ? 'detail-toppings-options' : 'detail-removal-options')
            .querySelector('[data-ingredient="' + item.id + '"]');
          if (twin) twin.checked = false;
        } else delete selected[item.id];
        updateCounts();
        updateDetailPriceCalculation();
      });
      const text = document.createElement('span');
      text.textContent = item.name;
      label.append(check, text);
      if (!removing) {
        const cost = document.createElement('small');
        cost.textContent = '+€' + item.priceEur.toFixed(2);
        label.append(cost);
      }
      container.append(label);
    }
    if (!options.length) container.textContent = 'Список пуст.';
  }
  draw('detail-toppings-options', extras, selectedDetailToppings, selectedDetailRemovals, false);
  draw('detail-removal-options', customary, selectedDetailRemovals, selectedDetailToppings, true);
  updateCounts();
}

function cartUnit(pizza, sizeId, add = []) {
  const multiplier = sizes.find(size => size.id === sizeId)?.priceMultiplier ?? 1;
  const extras = add.reduce((total, id) => total + (ingredients.find(ingredient => ingredient.id === id)?.priceEur ?? 0), 0);
  return cents(pizza.basePriceEur * multiplier + extras);
}

function lineKey({ pizzaId, sizeId, extraIngredientIds = [], removedIngredientIds = [] }) {
  return JSON.stringify([pizzaId, sizeId, [...extraIngredientIds].sort(), [...removedIngredientIds].sort()]);
}

function addCartLine(line) {
  const key = lineKey(line);
  const existing = cart.find(item => lineKey(item) === key);
  if ((existing?.quantity ?? 0) + line.quantity > 20 || (!existing && cart.length >= 30)) {
    showToast('До 20 пицц на позицию и до 30 позиций в корзине.', 'error');
    return false;
  }
  if (existing) existing.quantity += line.quantity;
  else cart.push(line);
  renderCart();
  return true;
}

function customizationText(item) {
  const added = (item.extraIngredientIds ?? []).map(id => ingredients.find(ingredient => ingredient.id === id)?.name).filter(Boolean);
  const removed = (item.removedIngredientIds ?? []).map(id => ingredients.find(ingredient => ingredient.id === id)?.name).filter(Boolean);
  return esc([added.length ? '+ ' + added.join(', ') : '', removed.length ? 'Без ' + removed.join(', ') : ''].filter(Boolean).join(' · '));
}

function orderCustomizationText(item) {
  return item.ingredients?.map(ingredient => (ingredient.isRemoved ? 'без ' : '+ ') + esc(ingredient.name)).join(', ') || '';
}

function repeatProfileOrder(id) {
  const order = userProfileDetails?.orders.find(item => item.id === id);
  if (!order) return;
  let copied = 0;
  for (const item of order.items) {
    const pizza = menu.find(p => p.id === item.pizzaId);
    const size = sizes.find(s => s.code === item.sizeCode);
    if (!pizza || !pizza.sizeIds.includes(size?.id)) continue;
    if (addCartLine({ pizzaId: pizza.id, sizeId: size.id, quantity: item.quantity,
      extraIngredientIds: item.ingredients.filter(i => !i.isRemoved && ingredients.some(ingredient => ingredient.id === i.id && ingredient.isExtra)).map(i => i.id),
      removedIngredientIds: item.ingredients.filter(i => i.isRemoved && pizza.ingredientIds.includes(i.id)).map(i => i.id)
    })) copied++;
  }
  openCartDrawer();
  showToast(copied === order.items.length ? 'Заказ добавлен в корзину по текущим ценам.' : 'Проверьте корзину: часть позиций недоступна.');
}

function handlePaymentMethodChange(method) {
  element('payment-demo-info').hidden = !['CardOnline', 'WalletOnline'].includes(method);
}

function updateFulfillment() {
  const pickup = element('delivery-method').value === 'Pickup';
  element('address-field').hidden = pickup;
  element('cust-address').required = !pickup;
  element('pickup-info').hidden = !pickup;
  renderCart();
}

let pendingCheckout;
async function submitOrder(event) {
  event.preventDefault();
  const button = element('btn-submit-order');
  if (button.disabled) return;
  if (!cart.length) { showToast('Добавьте пиццу в корзину.', 'error'); return; }
  button.disabled = true;
  element('btn-submit-text').textContent = 'Оформляем…';

  try {
    const draft = {
      customerName: element('cust-name').value, customerPhone: element('cust-phone').value,
      customerEmail: element('cust-email').value, deliveryAddress: element('cust-address').value,
      deliveryMethod: element('delivery-method').value, paymentMethod: element('cust-payment').value,
      gdprConsentAccepted: element('gdpr-consent').checked, marketingOptIn: element('marketing-consent').checked,
      customerComment: element('cust-comment').value, items: cart, bonusToSpend: isCustomer() ? bonusToSpend : 0,
      promoCode: activePromo?.promoCode ?? null
    };
    const signature = JSON.stringify(draft);
    if (pendingCheckout?.signature !== signature) pendingCheckout = { signature, key: crypto.randomUUID() };
    const order = await callApi('/api/orders', 'POST', { ...draft, checkoutKey: pendingCheckout.key });
    pendingCheckout = null;
    cart = [];
    bonusToSpend = 0;
    activePromo = null;
    event.target.reset();
    element('promo-code-input').value = '';
    applyPromoFromInput();
    updateFulfillment();
    handlePaymentMethodChange(element('cust-payment').value);
    storeTrackedOrder(order);
    closeCartDrawer();
    switchView('track');
    if (isCustomer()) await refreshUserProfile();
    showToast('Заказ принят. Примерно ' + order.etaMinutes + ' мин.');
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    button.disabled = false;
    element('btn-submit-text').textContent = 'Оформить заказ';
  }
}

function storeTrackedOrder(order) {
  trackedOrder = order;
  trackedOrderNumber = order.orderNumber;
  element('track-search-input').value = order.orderNumber;
  sessionStorage.setItem('crosta_tracking', order.orderNumber);
}

function searchTrackedOrder() {
  findTrackedOrder(element('track-search-input').value, false);
}

async function findTrackedOrder(value, fromLink) {
  if (fromLink) {
    history.replaceState(null, '', '#/track');
    switchView('track', false);
  }
  const number = value.trim().toUpperCase();
  if (!/^ORD-\d{4}-[A-Z0-9]{3,22}$/.test(number)) {
    trackedOrder = null;
    trackedOrderNumber = '';
    sessionStorage.removeItem('crosta_tracking');
    renderTracking('Введите номер из письма. Он начинается с ORD-.');
    return;
  }
  trackedOrderNumber = number;
  trackedOrder = null;
  sessionStorage.removeItem('crosta_tracking');
  element('track-search-input').value = number;
  renderTracking('Ищем заказ…');
  await refreshTracking(true);
}

async function refreshTracking(force = false) {
  const number = trackedOrderNumber;
  if (!number || element('view-track').classList.contains('hidden')) return;
  try {
    const order = await callApi('/api/orders/' + encodeURIComponent(number));
    if (number !== trackedOrderNumber) return;
    if (force || !trackedOrder || order.status !== trackedOrder.status || order.history.length !== trackedOrder.history.length) {
      const changed = trackedOrder && trackedOrder.status !== order.status;
      storeTrackedOrder(order);
      renderTracking();
      if (changed) showToast('Статус заказа · ' + STATUS_META[order.status].label);
    }
  } catch (error) {
    if (number === trackedOrderNumber && (force || !trackedOrder)) renderTracking(error.message);
  }
}

function openCustomerCancellation() {
  const email = element('cancel-email');
  const owner = Boolean(currentUser && trackedOrder?.userId === currentUser.id);
  email.hidden = owner;
  email.required = !owner;
  email.value = '';
  email.labels[0].hidden = owner;
  element('cancel-feedback').textContent = '';
  element('customer-cancel').showModal();
}

async function submitCustomerCancellation(event) {
  event.preventDefault();
  try {
    await callApi('/api/orders/' + encodeURIComponent(trackedOrderNumber) + '/cancel', 'POST', { email: element('cancel-email').value });
    element('customer-cancel').close();
    await refreshTracking(true);
    if (isCustomer()) await refreshUserProfile();
    showToast('Заказ отменён.');
  } catch (error) {
    element('cancel-feedback').textContent = error.message;
  }
}

let resetToken = '';
function openReset(token = '') {
  if (element('reset-dialog').open) return;
  if (token) history.replaceState(null, '', '#/');
  closeAuthModal();
  resetToken = token;
  const input = element('reset-input');
  input.type = token ? 'password' : 'email';
  input.autocomplete = token ? 'new-password' : 'email';
  input.minLength = token ? 8 : 0;
  input.maxLength = token ? 128 : 254;
  input.value = '';
  element('reset-label').textContent = token ? 'Новый пароль' : 'Email аккаунта';
  element('reset-submit').textContent = token ? 'Сохранить пароль' : 'Отправить ссылку';
  element('reset-submit').disabled = false;
  element('reset-feedback').textContent = '';
  element('reset-dialog').showModal();
}

function closeReset() {
  element('reset-dialog').close();
  openAuthModal('login');
}

async function submitReset(event) {
  event.preventDefault();
  const value = element('reset-input').value;
  const button = element('reset-submit');
  button.disabled = true;
  try {
    await (resetToken ? callApi('/api/auth/reset', 'POST', { token: resetToken, password: value })
      : callApi('/api/auth/forgot', 'POST', { email: value }));
    if (resetToken) { closeReset(); showToast('Пароль обновлён. Войдите с новым паролем.'); }
    else element('reset-feedback').textContent = 'Если этот email есть в системе, придёт письмо со ссылкой.';
  } catch (error) {
    element('reset-feedback').textContent = error.message;
    button.disabled = false;
  }
}

let staffBusy = false;
let staffSnapshot = null;
let staffKnown = new Set();
let latestStats;
async function refreshStaff() {
  if (!isStaff() || staffBusy || element('view-staff').classList.contains('hidden')) return;
  staffBusy = true;
  const staffId = currentUser.id;
  try {
    const rows = await callApi('/api/orders');
    if (currentUser?.id !== staffId) return;
    const key = rows.map(order => order.id + ':' + order.status).join(',');
    if (staffSnapshot !== null && rows.some(order => order.status === 'New' && !staffKnown.has(order.id))) showToast('На кухню поступил новый заказ.');
    staffKnown = new Set(rows.map(order => order.id));
    orders = rows;
    if (staffSnapshot !== key) {
      renderStaffDashboard();
      updateActiveBadge();
    }
    if (currentUser.role === 'Admin' && staffSnapshot !== key) {
      const stats = await callApi('/api/admin/stats');
      if (currentUser?.id !== staffId) return;
      latestStats = stats;
      renderAdminStatsCards(stats);
      renderTopPizzas(stats.topPizzas);
      renderStatusDistribution(stats.ordersByStatus);
      element('admin-duration').textContent = 'Среднее время выполнения · ' + stats.averageCompletionMinutes + ' мин';
    }
    staffSnapshot = key;
  } catch (error) {
    if (error.status === 401) {
      currentUser = null;
      updateHeaderAuth();
      navigateToCatalog();
    } else showToast(error.message, 'error');
  } finally {
    staffBusy = false;
  }
}

function toggleNewPizzaModal(show, id = null) {
  element('new-pizza-modal').classList.toggle('hidden', !show);
  if (!show) return;
  editingPizzaId = id;
  const pizza = allPizzasAdmin.find(item => item.id === id);
  const fields = { 'np-name': pizza?.name, 'np-desc': pizza?.description, 'np-ing': pizza?.ingredients,
    'np-cat': pizza?.category || 'Классика', 'np-tag': pizza?.dietaryTag, 'np-price': pizza?.basePriceEur,
    'np-prep': pizza?.prepMinutes || 15, 'np-kcal': pizza?.caloriesKcal || 850 };
  for (const [key, value] of Object.entries(fields)) element(key).value = value ?? '';
  element('pizza-editor-title').textContent = pizza ? 'Редактировать пиццу' : 'Новая пицца';
  element('new-pizza-modal').querySelector('[type=submit]').textContent = pizza ? 'Сохранить' : 'Добавить';
  element('np-name').focus();
}

async function submitNewPizza(event) {
  event.preventDefault();
  const payload = {
    name: element('np-name').value, description: element('np-desc').value, ingredients: element('np-ing').value,
    category: element('np-cat').value, dietaryTag: element('np-tag').value, basePriceEur: Number(element('np-price').value),
    prepMinutes: Number(element('np-prep').value), caloriesKcal: Number(element('np-kcal').value)
  };
  try {
    await callApi('/api/menu' + (editingPizzaId ? '/' + editingPizzaId : ''), editingPizzaId ? 'PUT' : 'POST', payload);
    toggleNewPizzaModal(false);
    await loadAllData();
    renderStopList();
    showToast('Позиция сохранена.');
  } catch (error) {
    showToast(error.message, 'error');
  }
}

const registryDefinitions = {
  ingredients: { title: 'Ингредиенты', fields: [
    ['name', 'Название', 'text', true], ['priceEur', 'Цена добавки, €', 'number', true],
    ['isExtra', 'Доступен как добавка', 'checkbox'], ['isActive', 'Активен', 'checkbox']] },
  promotions: { title: 'Акции и промокоды', fields: [
    ['badge', 'Метка', 'text', true], ['title', 'Заголовок', 'text', true], ['subtitle', 'Описание', 'text', true],
    ['promoCode', 'Промокод', 'text'], ['discountPercent', 'Скидка, %', 'number', true],
    ['validUntil', 'Действует по', 'date', true], ['targetCategory', 'Категория (пусто для всех)', 'text'],
    ['isActive', 'Активна', 'checkbox']] },
  staff: { title: 'Сотрудники', fields: [
    ['fullName', 'Имя', 'text', true], ['email', 'Email', 'email', true],
    ['password', 'Пароль (от 8 символов)', 'password'], ['isActive', 'Активен', 'checkbox']] }
};

async function showAdminRegistry(kind, editId) {
  const section = element('admin-registry');
  const definition = registryDefinitions[kind];
  try {
    const rows = await callApi('/api/admin/' + kind);
    const selected = rows.find(row => row.id === editId);
    section.hidden = false;
    section.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = definition.title;
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Свернуть';
    close.onclick = () => { section.hidden = true; };

    const list = document.createElement('div');
    list.className = 'registry-list';
    for (const row of rows) {
      const name = document.createElement('button');
      name.type = 'button';
      name.textContent = (row.name || row.title || row.fullName) + (row.isActive ? '' : ' · архив');
      name.disabled = row.role === 'Admin';
      name.onclick = () => showAdminRegistry(kind, row.id);
      list.append(name);
    }

    const form = document.createElement('form');
    form.className = 'registry-form';
    for (const [key, text, type, required] of definition.fields) {
      const label = document.createElement('label');
      label.textContent = text;
      const input = document.createElement('input');
      input.type = type;
      input.name = key;
      input.required = Boolean(required || (type === 'password' && !selected));
      if (type === 'number') { input.step = '0.01'; input.min = '0'; input.max = '100'; }
      if (type === 'checkbox') input.checked = selected?.[key] ?? true;
      else input.value = selected?.[key] ?? (type === 'number' ? '0' : '');
      label.append(input);
      form.append(label);
    }
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = selected ? 'Сохранить изменения' : 'Добавить';
    const add = document.createElement('button');
    add.type = 'button';
    add.textContent = 'Новая запись';
    add.hidden = !selected;
    add.onclick = () => showAdminRegistry(kind);
    const error = document.createElement('p');
    error.setAttribute('role', 'status');
    form.append(submit, add, error);
    form.onsubmit = async event => {
      event.preventDefault();
      const payload = Object.fromEntries(definition.fields.map(([key, , type]) => {
        const field = form.elements.namedItem(key);
        return [key, type === 'checkbox' ? field.checked : type === 'number' ? Number(field.value) : field.value];
      }));
      submit.disabled = true;
      try {
        await callApi('/api/admin/' + kind + (selected ? '/' + selected.id : ''), selected ? 'PUT' : 'POST', payload);
        await loadAllData();
        await showAdminRegistry(kind);
        showToast('Изменения сохранены.');
      } catch (failure) {
        error.textContent = failure.message;
      } finally {
        submit.disabled = false;
      }
    };
    section.append(heading, close, list, form);
    if (selected) form.querySelector('input').focus();
    if (kind === 'promotions' && selected?.isActive) {
      const send = document.createElement('button');
      send.type = 'button';
      send.textContent = 'Уведомить подписчиков';
      send.onclick = async () => {
        if (!window.confirm('Отправить письмо об акции подписчикам?')) return;
        send.disabled = true;
        try {
          const result = await callApi('/api/admin/promotions/' + selected.id + '/notify', 'POST');
          error.textContent = 'Писем в очереди: ' + result.queued;
        } catch (failure) { error.textContent = failure.message; }
        finally { send.disabled = false; }
      };
      section.append(send);
    }
  } catch (error) { showToast(error.message, 'error'); }
}

function printAdminReport() {
  if (!latestStats || currentUser?.role !== 'Admin') return;
  const stats = latestStats;
  const sheet = element('print-receipt-sheet');
  sheet.innerHTML = `<h1>Отчёт CROSTA</h1><p>Сводка за всё время · ${new Date().toLocaleDateString('ru-RU')}</p>
    <p>Заказы: ${stats.totalOrders} · В работе: ${stats.activeOrders}</p>
    <p>Выручка выполненных заказов: €${stats.grossRevenueEur.toFixed(2)}</p>
    <p>Средний чек: €${stats.averageOrderValueEur.toFixed(2)}</p>
    <p>Среднее время выполнения: ${stats.averageCompletionMinutes} мин</p>
    <h2>Распределение по статусам</h2>
    <ul>${stats.ordersByStatus.map(s => `<li>${esc(STATUS_META[s.status]?.label || s.status)} · ${s.count}</li>`).join('')}</ul>
    <h2>Популярные пиццы</h2>
    <ul>${stats.topPizzas.map(p => `<li>${esc(p.pizzaName)} · ${p.unitsSold} шт.</li>`).join('')}</ul>`;
  sheet.classList.remove('hidden');
  window.print();
  sheet.classList.add('hidden');
}

setInterval(() => { if (!document.hidden) { refreshTracking(); refreshStaff(); } }, 5000);
localStorage.removeItem('crosta_user');
document.querySelectorAll('[data-disclosure-toggle]').forEach(initializeDisclosure);
initTheme();
initWordRolls();
loadAllData();
