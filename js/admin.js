(function () {
  const SESSION_KEY = 'rest_admin_unlocked_v1';
  let activeTab = 'dishes';

  function isUnlocked() {
    return sessionStorage.getItem(SESSION_KEY) === '1';
  }

  function resizeImageToDataUrl(file, maxW, maxH) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function (ev) {
        const img = new Image();
        img.onload = function () {
          let w = img.width;
          let h = img.height;
          const ratio = Math.min(maxW / w, maxH / h, 1);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function renderAuthState() {
    const unlocked = isUnlocked();
    document.getElementById('authGate').classList.toggle('hidden', unlocked);
    document.getElementById('adminWorkspace').classList.toggle('hidden', !unlocked);
    document.getElementById('logoutBtn').classList.toggle('hidden', !unlocked);
    if (unlocked) renderWorkspace();
  }

  function renderHeader() {
    const db = Store.getDb();
    UI.applyThemeAndBrand(db.settings);
    document.getElementById('adminHeaderTitle').textContent = I18n.t('adminTitle');
    document.getElementById('lockTitle').textContent = I18n.t('adminLockTitle');
    document.getElementById('lockSub').textContent = I18n.t('adminLockSub');
    document.getElementById('lblLoginPass').textContent = I18n.t('passwordLabel');
    document.getElementById('loginBtn').textContent = I18n.t('loginBtn');
    document.getElementById('logoutBtn').textContent = I18n.t('logoutBtn');
  }

  function renderSyncBanner() {
    const el = document.getElementById('syncStatusBanner');
    const info = Store.getSyncInfo();
    if (info.error) {
      el.innerHTML =
        '<span class="pill pill-danger">⚠ Ошибка синхронизации: ' + UI.escapeHtml(info.error) + '</span>' +
        '<button type="button" class="btn btn-secondary btn-sm" id="jumpSyncBtn">Проверить настройки</button>';
      const btn = document.getElementById('jumpSyncBtn');
      if (btn) {
        btn.onclick = function () {
          activeTab = 'security';
          renderWorkspace();
        };
      }
    } else if (info.syncProvider && info.syncProvider !== 'none' && info.syncUrl) {
      const liveLabel = info.live ? ' · LIVE' : '';
      el.innerHTML =
        '<span class="pill pill-success">✓ ' + UI.escapeHtml(I18n.t('syncCloudActive', { provider: info.syncProvider }) + liveLabel) + '</span>' +
        '<span class="muted" style="font-size:0.85rem;word-break:break-all;">' + UI.escapeHtml(info.syncUrl) + '</span>';
    } else {
      el.innerHTML =
        '<span class="pill pill-warning">ℹ ' + UI.escapeHtml(I18n.t('syncLocalNote')) + '</span>' +
        '<button type="button" class="btn btn-secondary btn-sm" id="jumpSyncBtn">Настроить синхронизацию</button>';
      const btn = document.getElementById('jumpSyncBtn');
      if (btn) {
        btn.onclick = function () {
          activeTab = 'security';
          renderWorkspace();
        };
      }
    }
  }

  function renderTabs() {
    const tabs = [
      { id: 'dishes', label: I18n.t('tabDishes') },
      { id: 'categories', label: I18n.t('tabCategories') },
      { id: 'appearance', label: I18n.t('tabAppearance') },
      { id: 'cashier', label: I18n.t('tabCashier') },
      { id: 'shifts', label: 'Смены кассиров' },
      { id: 'telegram', label: I18n.t('tabTelegram') },
      { id: 'links', label: I18n.t('tabLinks') },
      { id: 'security', label: I18n.t('tabSecurityAndData') }
    ];
    const el = document.getElementById('adminTabs');
    el.innerHTML = tabs.map(function (tab) {
      return (
        '<button type="button" class="cat-chip ' + (activeTab === tab.id ? 'active' : '') + '" data-atab="' + tab.id + '">' +
        UI.escapeHtml(tab.label) +
        '</button>'
      );
    }).join('');
    el.querySelectorAll('[data-atab]').forEach(function (b) {
      b.addEventListener('click', function () {
        activeTab = b.getAttribute('data-atab');
        renderWorkspace();
      });
    });
  }

  function isDishUnlimited(dish) {
    return Boolean(dish && (dish.unlimited === true || dish.stock === null));
  }

  function syncDishStockModalInput() {
    const cb = document.getElementById('dishUnlimited');
    const inp = document.getElementById('dishStock');
    if (!cb || !inp) return;
    inp.disabled = cb.checked;
    inp.required = !cb.checked;
    if (cb.checked) {
      inp.dataset.prevStock = inp.value || '20';
      inp.value = '';
      inp.placeholder = '∞ Бесконечно';
    } else {
      inp.placeholder = '';
      if (!inp.value) inp.value = inp.dataset.prevStock || '20';
    }
  }

  function openDishModal(dish) {
    const db = Store.getDb();
    const sel = document.getElementById('dishCategory');
    sel.innerHTML = db.categories.map(function (c) {
      return '<option value="' + UI.escapeHtml(c.id) + '">' + UI.escapeHtml(I18n.loc(c.name)) + '</option>';
    }).join('');

    const unlimited = isDishUnlimited(dish);
    document.getElementById('dishModalTitle').textContent = dish ? I18n.t('editDish') : I18n.t('addDish');
    document.getElementById('dishId').value = dish ? dish.id : '';
    document.getElementById('dishNameRu').value = dish ? (dish.name.ru || '') : '';
    document.getElementById('dishNameUz').value = dish ? (dish.name.uz || '') : '';
    document.getElementById('dishDescRu').value = dish ? (dish.description.ru || '') : '';
    document.getElementById('dishDescUz').value = dish ? (dish.description.uz || '') : '';
    if (dish && dish.categoryId) sel.value = dish.categoryId;
    document.getElementById('dishPrice').value = dish ? dish.price : 25000;
    document.getElementById('dishUnlimited').checked = unlimited;
    document.getElementById('dishStock').value = unlimited ? '' : (dish && typeof dish.stock === 'number' ? dish.stock : 20);
    syncDishStockModalInput();
    document.getElementById('dishAvailable').value = dish && dish.available === false ? 'false' : 'true';
    document.getElementById('dishImageUrl').value = dish ? (dish.image || '') : 'assets/dishes/plov.svg';
    document.getElementById('dishModal').classList.remove('hidden');
  }

  function renderDishesTab(db, root) {
    const catMap = {};
    db.categories.forEach(function (c) { catMap[c.id] = I18n.loc(c.name); });
    const currency = db.settings.currency || 'сум';

    root.innerHTML =
      '<div class="panel-card">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">' +
      '<h3 style="margin:0;">' + UI.escapeHtml(I18n.t('tabDishes')) + ' (' + db.dishes.length + ')</h3>' +
      '<button type="button" id="addDishBtn" class="btn btn-primary">+ ' + UI.escapeHtml(I18n.t('addDish')) + '</button>' +
      '</div>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th>Фото</th><th>Название</th><th>Класс</th><th>Цена</th><th>Кол-во</th><th>Доступно</th><th></th>' +
      '</tr></thead><tbody>' +
      db.dishes.map(function (d) {
        const unlim = isDishUnlimited(d);
        const stockCell =
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:nowrap;">' +
          (unlim
            ? '<span class="pill pill-accent" style="padding:5px 12px;font-size:0.9rem;">∞ Безлимит</span>'
            : '<div class="qty-control">' +
              '<button type="button" class="btn btn-secondary btn-icon" data-sdec="' + UI.escapeHtml(d.id) + '">−</button>' +
              '<input type="number" min="0" step="1" class="input" data-sinput="' + UI.escapeHtml(d.id) + '" value="' + (typeof d.stock === 'number' ? d.stock : 0) + '" style="width:62px;padding:4px 6px;text-align:center;font-weight:700;" />' +
              '<button type="button" class="btn btn-secondary btn-icon" data-sinc="' + UI.escapeHtml(d.id) + '">+</button>' +
              '</div>') +
          '<button type="button" class="btn btn-sm ' + (unlim ? 'btn-primary' : 'btn-secondary') + '" data-sunlim="' + UI.escapeHtml(d.id) + '" title="Бесконечное количество">∞</button>' +
          '</div>';

        return (
          '<tr>' +
          '<td><img src="' + UI.escapeHtml(d.image || 'assets/brand-logo.png') + '" style="width:54px;height:40px;object-fit:cover;border-radius:8px;" /></td>' +
          '<td><strong>' + UI.escapeHtml(I18n.loc(d.name)) + '</strong><div class="muted" style="font-size:0.78rem;">' + UI.escapeHtml(I18n.loc(d.description)) + '</div></td>' +
          '<td>' + UI.escapeHtml(catMap[d.categoryId] || d.categoryId) + '</td>' +
          '<td>' + UI.escapeHtml(I18n.formatPrice(d.price, currency)) + '</td>' +
          '<td>' + stockCell + '</td>' +
          '<td><button type="button" class="btn btn-sm ' + (d.available !== false ? 'btn-success' : 'btn-secondary') + '" data-stoggle="' + UI.escapeHtml(d.id) + '">' +
          (d.available !== false ? 'Вкл' : 'Выкл') + '</button></td>' +
          '<td style="white-space:nowrap;">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-dedit="' + UI.escapeHtml(d.id) + '">✎</button> ' +
          '<button type="button" class="btn btn-danger btn-sm" data-ddel="' + UI.escapeHtml(d.id) + '">🗑</button>' +
          '</td></tr>'
        );
      }).join('') +
      '</tbody></table></div></div>';

    document.getElementById('addDishBtn').onclick = function () { openDishModal(null); };
    root.querySelectorAll('[data-dedit]').forEach(function (b) {
      b.onclick = function () {
        const dish = db.dishes.find(function (x) { return x.id === b.getAttribute('data-dedit'); });
        if (dish) openDishModal(dish);
      };
    });
    root.querySelectorAll('[data-ddel]').forEach(function (b) {
      b.onclick = async function () {
        const id = b.getAttribute('data-ddel');
        const next = Store.getDb().dishes.filter(function (x) { return x.id !== id; });
        await Store.saveSection('dishes', next);
        UI.showToast(I18n.t('savedToast'), 'success');
      };
    });
    root.querySelectorAll('[data-sdec], [data-sinc]').forEach(function (b) {
      b.onclick = async function () {
        const id = b.getAttribute('data-sdec') || b.getAttribute('data-sinc');
        const delta = b.hasAttribute('data-sinc') ? 1 : -1;
        const next = Store.getDb().dishes.map(function (x) {
          if (x.id !== id) return x;
          const s = Math.max(0, (Number(x.stock) || 0) + delta);
          return Object.assign({}, x, { unlimited: false, stock: s, available: s > 0 });
        });
        await Store.saveSection('dishes', next);
      };
    });
    root.querySelectorAll('[data-sinput]').forEach(function (inp) {
      async function commitStockInput() {
        const id = inp.getAttribute('data-sinput');
        const val = Math.max(0, Math.floor(Number(inp.value) || 0));
        const next = Store.getDb().dishes.map(function (x) {
          if (x.id !== id) return x;
          return Object.assign({}, x, { unlimited: false, stock: val, available: val > 0 });
        });
        await Store.saveSection('dishes', next);
        UI.showToast(I18n.t('savedToast'), 'success');
      }
      inp.onchange = commitStockInput;
      inp.onkeydown = function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          inp.blur();
        }
      };
    });
    root.querySelectorAll('[data-sunlim]').forEach(function (b) {
      b.onclick = async function () {
        const id = b.getAttribute('data-sunlim');
        const next = Store.getDb().dishes.map(function (x) {
          if (x.id !== id) return x;
          const willBeUnlim = !isDishUnlimited(x);
          if (willBeUnlim) {
            return Object.assign({}, x, {
              unlimited: true,
              lastStock: typeof x.stock === 'number' ? x.stock : 20,
              stock: null,
              available: true
            });
          }
          const restored = typeof x.lastStock === 'number' && x.lastStock > 0 ? x.lastStock : 20;
          return Object.assign({}, x, {
            unlimited: false,
            stock: restored,
            available: restored > 0
          });
        });
        await Store.saveSection('dishes', next);
        UI.showToast(I18n.t('savedToast'), 'success');
      };
    });
    root.querySelectorAll('[data-stoggle]').forEach(function (b) {
      b.onclick = async function () {
        const id = b.getAttribute('data-stoggle');
        const next = Store.getDb().dishes.map(function (x) {
          if (x.id !== id) return x;
          return Object.assign({}, x, { available: x.available === false });
        });
        await Store.saveSection('dishes', next);
      };
    });
  }

  function renderCategoriesTab(db, root) {
    const cats = db.categories.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    root.innerHTML =
      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">' + UI.escapeHtml(I18n.t('tabCategories')) + '</h3>' +
      '<form id="addCatForm" class="form-row-2" style="margin-bottom:16px;">' +
      '<input id="catRu" class="input" placeholder="Название (RU), например: Шашлыки" required />' +
      '<div style="display:flex;gap:8px;">' +
      '<input id="catUz" class="input" placeholder="Nomi (UZ), masalan: Kaboblar" required />' +
      '<button type="submit" class="btn btn-primary" style="white-space:nowrap;">+ Добавить</button>' +
      '</div></form>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>RU</th><th>UZ</th><th></th></tr></thead><tbody>' +
      cats.map(function (c, idx) {
        return (
          '<tr>' +
          '<td>' + (idx + 1) + '</td>' +
          '<td><input class="input" data-cru="' + UI.escapeHtml(c.id) + '" value="' + UI.escapeHtml(c.name.ru || '') + '" /></td>' +
          '<td><input class="input" data-cuz="' + UI.escapeHtml(c.id) + '" value="' + UI.escapeHtml(c.name.uz || '') + '" /></td>' +
          '<td style="white-space:nowrap;">' +
          '<button type="button" class="btn btn-primary btn-sm" data-csave="' + UI.escapeHtml(c.id) + '">Сохранить</button> ' +
          '<button type="button" class="btn btn-danger btn-sm" data-cdel="' + UI.escapeHtml(c.id) + '">🗑</button>' +
          '</td></tr>'
        );
      }).join('') +
      '</tbody></table></div></div>';

    document.getElementById('addCatForm').onsubmit = async function (e) {
      e.preventDefault();
      const ru = document.getElementById('catRu').value.trim();
      const uz = document.getElementById('catUz').value.trim();
      const next = Store.getDb().categories.slice();
      next.push({ id: 'cat_' + Date.now(), name: { ru: ru, uz: uz }, order: next.length + 1 });
      await Store.saveSection('categories', next);
      UI.showToast(I18n.t('savedToast'), 'success');
      renderWorkspace();
    };
    root.querySelectorAll('[data-csave]').forEach(function (b) {
      b.onclick = async function () {
        const id = b.getAttribute('data-csave');
        const ru = root.querySelector('[data-cru="' + id + '"]').value.trim();
        const uz = root.querySelector('[data-cuz="' + id + '"]').value.trim();
        const next = Store.getDb().categories.map(function (c) {
          return c.id === id ? Object.assign({}, c, { name: { ru: ru, uz: uz } }) : c;
        });
        await Store.saveSection('categories', next);
        UI.showToast(I18n.t('savedToast'), 'success');
        renderWorkspace();
      };
    });
    root.querySelectorAll('[data-cdel]').forEach(function (b) {
      b.onclick = async function () {
        const id = b.getAttribute('data-cdel');
        const next = Store.getDb().categories.filter(function (c) { return c.id !== id; });
        await Store.saveSection('categories', next);
        UI.showToast(I18n.t('savedToast'), 'success');
        renderWorkspace();
      };
    });
  }

  function renderAppearanceTab(db, root) {
    const s = db.settings;
    root.innerHTML =
      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">' + UI.escapeHtml(I18n.t('tabAppearance')) + '</h3>' +
      '<form id="appForm" class="form-grid">' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Название ресторана (RU)</label><input id="appNameRu" class="input" value="' + UI.escapeHtml((s.restaurantName && s.restaurantName.ru) || '') + '" /></div>' +
      '<div class="field"><label>Restoran nomi (UZ)</label><input id="appNameUz" class="input" value="' + UI.escapeHtml((s.restaurantName && s.restaurantName.uz) || '') + '" /></div>' +
      '</div>' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Слоган (RU)</label><input id="appTagRu" class="input" value="' + UI.escapeHtml((s.tagline && s.tagline.ru) || '') + '" /></div>' +
      '<div class="field"><label>Shior (UZ)</label><input id="appTagUz" class="input" value="' + UI.escapeHtml((s.tagline && s.tagline.uz) || '') + '" /></div>' +
      '</div>' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Тема оформления сайта</label><select id="appTheme" class="select">' +
      '<option value="warm" ' + (s.theme === 'warm' ? 'selected' : '') + '>Тёплое бистро (Warm)</option>' +
      '<option value="fresh" ' + (s.theme === 'fresh' ? 'selected' : '') + '>Светлый минимал (Fresh)</option>' +
      '<option value="dark" ' + (s.theme === 'dark' ? 'selected' : '') + '>Тёмный лаунж (Dark)</option>' +
      '</select></div>' +
      '<div class="field"><label>Акцентный цвет (кнопки, бейджи)</label><input id="appAccent" class="input" type="color" style="height:44px;padding:4px;" value="' + UI.escapeHtml(s.accentColor || '#C85A32') + '" /></div>' +
      '</div>' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Валюта (напр. сум, ₽, $)</label><input id="appCurrency" class="input" value="' + UI.escapeHtml(s.currency || 'сум') + '" /></div>' +
      '<div class="field"><label>Стоимость доставки / Бесплатно от</label><div style="display:flex;gap:8px;">' +
      '<input id="appDelFee" class="input" type="number" min="0" value="' + Number(s.deliveryFee || 0) + '" placeholder="Цена доставки" />' +
      '<input id="appFreeFrom" class="input" type="number" min="0" value="' + Number(s.freeDeliveryFrom || 0) + '" placeholder="Бесплатно от" />' +
      '</div></div></div>' +
      '<div class="field"><label>Логотип (ссылка или файл)</label>' +
      '<div style="display:flex;gap:10px;align-items:center;">' +
      '<img id="appLogoPreview" src="' + UI.escapeHtml(s.logo || 'assets/logo.svg') + '" style="width:48px;height:48px;border-radius:12px;object-fit:cover;border:1px solid var(--border);" />' +
      '<input id="appLogoUrl" class="input" value="' + UI.escapeHtml(s.logo || 'assets/logo.svg') + '" />' +
      '<label class="btn btn-secondary btn-sm" style="margin:0;white-space:nowrap;cursor:pointer;">📁 Загрузить<input id="appLogoFile" type="file" accept="image/*" class="hidden" /></label>' +
      '</div></div>' +
      '<button type="submit" class="btn btn-primary" style="justify-self:start;">Сохранить оформление</button>' +
      '</form></div>';

    document.getElementById('appLogoFile').onchange = async function (e) {
      const f = e.target.files[0];
      if (!f) return;
      const dataUrl = await resizeImageToDataUrl(f, 240, 240);
      document.getElementById('appLogoUrl').value = dataUrl;
      document.getElementById('appLogoPreview').src = dataUrl;
    };

    document.getElementById('appForm').onsubmit = async function (e) {
      e.preventDefault();
      const next = Object.assign({}, Store.getDb().settings, {
        restaurantName: { ru: document.getElementById('appNameRu').value.trim(), uz: document.getElementById('appNameUz').value.trim() },
        tagline: { ru: document.getElementById('appTagRu').value.trim(), uz: document.getElementById('appTagUz').value.trim() },
        theme: document.getElementById('appTheme').value,
        accentColor: document.getElementById('appAccent').value,
        currency: document.getElementById('appCurrency').value.trim() || 'сум',
        deliveryFee: Number(document.getElementById('appDelFee').value || 0),
        freeDeliveryFrom: Number(document.getElementById('appFreeFrom').value || 0),
        logo: document.getElementById('appLogoUrl').value.trim() || 'assets/logo.svg'
      });
      await Store.saveSection('settings', next);
      UI.showToast(I18n.t('savedToast'), 'success');
      renderHeader();
    };
  }

  function renderCashierSettingsTab(db, root) {
    const c = db.settings.cashier || {};
    root.innerHTML =
      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">' + UI.escapeHtml(I18n.t('tabCashier')) + '</h3>' +
      '<form id="cashierForm" class="form-grid">' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Заголовок страницы кассира (RU)</label><input id="cTitleRu" class="input" value="' + UI.escapeHtml((c.title && c.title.ru) || 'Касса ресторана') + '" /></div>' +
      '<div class="field"><label>Kassa sarlavhasi (UZ)</label><input id="cTitleUz" class="input" value="' + UI.escapeHtml((c.title && c.title.uz) || 'Restoran kassasi') + '" /></div>' +
      '</div>' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Количество столиков в зале</label><input id="cTables" class="input" type="number" min="1" max="100" value="' + Number(c.tableCount || 12) + '" /></div>' +
      '<div class="field"><label>Вид карточек заказов</label><select id="cCompact" class="select">' +
      '<option value="false" ' + (!c.compactMode ? 'selected' : '') + '>Стандартный (крупный)</option>' +
      '<option value="true" ' + (c.compactMode ? 'selected' : '') + '>Компактный (больше на экране)</option>' +
      '</select></div></div>' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Звуковой сигнал новых заказов</label><select id="cSound" class="select">' +
      '<option value="true" ' + (c.soundEnabled !== false ? 'selected' : '') + '>Включён по умолчанию</option>' +
      '<option value="false" ' + (c.soundEnabled === false ? 'selected' : '') + '>Выключен по умолчанию</option>' +
      '</select></div>' +
      '<div class="field"><label>Показывать вкладку «Выданные»</label><select id="cCompleted" class="select">' +
      '<option value="true" ' + (c.showCompleted !== false ? 'selected' : '') + '>Да</option>' +
      '<option value="false" ' + (c.showCompleted === false ? 'selected' : '') + '>Нет (только активные)</option>' +
      '</select></div></div>' +
      '<button type="submit" class="btn btn-primary" style="justify-self:start;">Сохранить настройки кассы</button>' +
      '</form></div>';

    document.getElementById('cashierForm').onsubmit = async function (e) {
      e.preventDefault();
      const next = Object.assign({}, Store.getDb().settings);
      next.cashier = {
        title: { ru: document.getElementById('cTitleRu').value.trim(), uz: document.getElementById('cTitleUz').value.trim() },
        tableCount: Math.max(1, Number(document.getElementById('cTables').value || 12)),
        compactMode: document.getElementById('cCompact').value === 'true',
        soundEnabled: document.getElementById('cSound').value === 'true',
        showCompleted: document.getElementById('cCompleted').value === 'true'
      };
      await Store.saveSection('settings', next);
      UI.showToast(I18n.t('savedToast'), 'success');
      renderHeader();
    };
  }

  function renderLinksTab(db, root) {
    const base = window.location.href.replace(/\/[^/]*(\?.*)?$/, '/');
    const count = (db.settings.cashier && db.settings.cashier.tableCount) || 12;
    const syncInfo = Store.getSyncInfo();
    const attachSyncParam = syncInfo.syncProvider === 'firebase' && syncInfo.syncUrl && !syncInfo.configuredInFile;
    function withSync(rawUrl) {
      if (!attachSyncParam) return rawUrl;
      return rawUrl + (rawUrl.indexOf('?') >= 0 ? '&' : '?') + 'sync=' + encodeURIComponent(syncInfo.syncUrl);
    }
    const mainLinks = [
      { title: 'Портал (все 4 страницы)', url: withSync(base + 'portal.html') },
      { title: '1. Клиент (доставка на дом)', url: withSync(base + 'delivery.html') },
      { title: '3. Кассир', url: withSync(base + 'cashier.html') },
      { title: '4. Админ-панель', url: withSync(base + 'admin.html') }
    ];

    let tablesHtml = '';
    for (let i = 1; i <= count; i++) {
      const url = withSync(base + 'table.html?table=' + i);
      tablesHtml +=
        '<div class="qr-card">' +
        '<strong>Столик №' + i + '</strong>' +
        '<div class="qr-slot" data-qr="' + UI.escapeHtml(url) + '"></div>' +
        '<input class="input" style="font-size:0.74rem;" readonly value="' + UI.escapeHtml(url) + '" />' +
        '<button type="button" class="btn btn-secondary btn-sm no-print" data-copy="' + UI.escapeHtml(url) + '">Копировать для NFC</button>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="panel-card no-print">' +
      '<h3 style="margin-top:0;">Основные ссылки</h3>' +
      '<div class="form-grid">' +
      mainLinks.map(function (l) {
        return (
          '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
          '<strong style="flex:0 1 210px;min-width:0;">' + UI.escapeHtml(l.title) + '</strong>' +
          '<input class="input" style="flex:1 1 200px;min-width:0;" readonly value="' + UI.escapeHtml(l.url) + '" />' +
          '<a class="btn btn-secondary btn-sm" href="' + UI.escapeHtml(l.url) + '" target="_blank">Открыть</a>' +
          '<button type="button" class="btn btn-primary btn-sm" data-copy="' + UI.escapeHtml(l.url) + '">Копировать</button>' +
          '</div>'
        );
      }).join('') +
      '</div></div>' +
      '<div class="panel-card">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">' +
      '<h3 style="margin:0;">2. QR-коды и NFC-ссылки для столиков (1–' + count + ')</h3>' +
      '<button type="button" id="printQrBtn" class="btn btn-secondary no-print">🖨 Распечатать QR-коды</button>' +
      '</div>' +
      '<div class="qr-grid">' + tablesHtml + '</div>' +
      '</div>';

    if (typeof qrcode === 'function') {
      root.querySelectorAll('.qr-slot').forEach(function (slot) {
        try {
          const qr = qrcode(0, 'M');
          qr.addData(slot.getAttribute('data-qr'));
          qr.make();
          slot.innerHTML = qr.createImgTag(4, 6);
        } catch (_) {}
      });
    }

    root.querySelectorAll('[data-copy]').forEach(function (btn) {
      btn.onclick = function () {
        const txt = btn.getAttribute('data-copy');
        if (navigator.clipboard) navigator.clipboard.writeText(txt);
        UI.showToast('Скопировано: ' + txt, 'success');
      };
    });
    document.getElementById('printQrBtn').onclick = function () { window.print(); };
  }

  function renderSecurityTab(db, root) {
    const info = Store.getSyncInfo();
    root.innerHTML =
      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">Смена пароля администратора</h3>' +
      '<form id="passForm" class="form-grid" style="max-width:460px;">' +
      '<div class="field"><label>Текущий пароль</label><input id="oldPass" class="input" type="password" required /></div>' +
      '<div class="field"><label>Новый пароль (мин. 4 символа)</label><input id="newPass" class="input" type="password" minlength="4" required /></div>' +
      '<div class="field"><label>Повторите новый пароль</label><input id="confPass" class="input" type="password" minlength="4" required /></div>' +
      '<button type="submit" class="btn btn-primary" style="justify-self:start;">Обновить пароль</button>' +
      '</form></div>' +

      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">Бесплатная синхронизация между телефонами и кассой (0 ₽)</h3>' +
      '<p class="muted" style="font-size:0.9rem;margin-top:0;">Чтобы заказы с телефонов гостей сразу попадали кассиру через GitHub Pages, а изменения из админки мгновенно обновлялись у всех, подключите бесплатный URL базы <strong>Firebase Realtime Database</strong> (без карты, бесплатно).<br/><strong>Важно для всех устройств:</strong> нажмите «Скачать config.json» и положите его в папку <code>data/config.json</code> на GitHub — тогда каждый телефон подключится автоматически.</p>' +
      '<form id="syncForm" class="form-grid" style="max-width:640px;">' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Провайдер</label><select id="syncProvider" class="select">' +
      '<option value="none" ' + (info.syncProvider === 'none' ? 'selected' : '') + '>Локально (1 браузер + data/db.json)</option>' +
      '<option value="firebase" ' + (info.syncProvider === 'firebase' ? 'selected' : '') + '>Firebase Realtime Database (Рекомендуем)</option>' +
      '<option value="gas" ' + (info.syncProvider === 'gas' ? 'selected' : '') + '>Google Apps Script (Google Таблица)</option>' +
      '</select></div>' +
      '<div class="field"><label>URL базы / скрипта</label><input id="syncUrl" class="input" placeholder="https://your-app-default-rtdb.firebaseio.com" value="' + UI.escapeHtml(info.syncUrl || '') + '" /></div>' +
      '</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
      '<button type="submit" class="btn btn-primary">Подключить и сохранить</button>' +
      '<button type="button" id="downloadCfgBtn" class="btn btn-secondary">Скачать config.json</button>' +
      '</div></form></div>' +

      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">Файлы в папке data/</h3>' +
      '<p class="muted" style="font-size:0.9rem;margin-top:0;">Вы можете скачать актуальный <code>db.json</code> (со всеми блюдами, ценами, лого и паролем) и заменить им файл <code>data/db.json</code> на GitHub.</p>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
      '<button type="button" id="exportDbBtn" class="btn btn-primary">⬇ Скачать data/db.json</button>' +
      '<label class="btn btn-secondary" style="cursor:pointer;">⬆ Загрузить db.json<input id="importDbFile" type="file" accept=".json" class="hidden" /></label>' +
      '<button type="button" id="resetSeedBtn" class="btn btn-danger">Сбросить к data/db.json</button>' +
      '</div></div>';

    document.getElementById('passForm').onsubmit = async function (e) {
      e.preventDefault();
      const oldP = document.getElementById('oldPass').value;
      const newP = document.getElementById('newPass').value;
      const confP = document.getElementById('confPass').value;
      if (!Store.verifyAdminPassword(oldP)) {
        UI.showToast(I18n.t('wrongPassword'), 'error');
        return;
      }
      if (newP !== confP) {
        UI.showToast('Пароли не совпадают', 'error');
        return;
      }
      await Store.changeAdminPassword(newP);
      e.target.reset();
      UI.showToast(I18n.t('savedToast'), 'success');
    };

    document.getElementById('syncForm').onsubmit = async function (e) {
      e.preventDefault();
      try {
        await Store.setSyncConfig(
          document.getElementById('syncProvider').value,
          document.getElementById('syncUrl').value
        );
        UI.showToast(I18n.t('savedToast'), 'success');
        renderWorkspace();
      } catch (err) {
        UI.showToast(String(err.message || err), 'error');
      }
    };

    function downloadJson(filename, obj) {
      const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
    }

    document.getElementById('downloadCfgBtn').onclick = function () {
      downloadJson('config.json', {
        syncProvider: document.getElementById('syncProvider').value,
        syncUrl: document.getElementById('syncUrl').value.trim()
      });
    };
    document.getElementById('exportDbBtn').onclick = function () {
      downloadJson('db.json', Store.getDb());
    };
    document.getElementById('importDbFile').onchange = function (e) {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = async function (ev) {
        try {
          const parsed = JSON.parse(ev.target.result);
          await Store.replaceWholeDb(parsed);
          UI.showToast(I18n.t('savedToast'), 'success');
          renderWorkspace();
        } catch (err) {
          UI.showToast('Ошибка JSON: ' + err.message, 'error');
        }
      };
      reader.readAsText(f);
    };
    document.getElementById('resetSeedBtn').onclick = async function () {
      await Store.resetToSeedFile();
      UI.showToast(I18n.t('savedToast'), 'success');
      renderWorkspace();
    };
  }

  function renderTelegramTab(db, root) {
    const tg = db.settings.telegram || {};
    const stats = window.TelegramNotify ? TelegramNotify.getTodayStats(db) : { totalCount: 0, tableCount: 0, deliveryCount: 0, revenue: 0 };
    const currency = db.settings.currency || 'сум';

    root.innerHTML =
      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">📊 Статистика за сегодня</h3>' +
      '<div style="display:flex;flex-wrap:wrap;gap:10px;">' +
      '<span class="pill pill-accent">Всего заказов сегодня: ' + stats.totalCount + '</span>' +
      '<span class="pill">Столики: ' + stats.tableCount + '</span>' +
      '<span class="pill">Доставка: ' + stats.deliveryCount + '</span>' +
      '<span class="pill pill-success">Выручка: ' + UI.escapeHtml(I18n.formatPrice(stats.revenue, currency)) + '</span>' +
      '</div></div>' +

      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">🤖 Telegram-бот для руководителя</h3>' +
      '<p class="muted" style="font-size:0.9rem;margin-top:0;">Все новые заказы (со списком блюд, адресом и картой), вызовы официанта и статистика за сегодня будут сразу приходить в Telegram руководителя.<br/>' +
      '1) Создайте бота в <code>@BotFather</code> (<code>/newbot</code>) и скопируйте <strong>Bot Token</strong>.<br/>' +
      '2) Узнайте свой <strong>Chat ID</strong> в <code>@userinfobot</code> (или ID группы).<br/>' +
      '3) Вставьте их ниже, нажмите «Сохранить» и «Проверить».</p>' +
      '<form id="tgForm" class="form-grid" style="max-width:640px;">' +
      '<div class="field"><label>Статус бота</label><select id="tgEnabled" class="select">' +
      '<option value="true" ' + (tg.enabled ? 'selected' : '') + '>Включён — отправлять уведомления в Telegram</option>' +
      '<option value="false" ' + (!tg.enabled ? 'selected' : '') + '>Выключен</option>' +
      '</select></div>' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Bot Token (от @BotFather)</label><input id="tgToken" class="input" type="password" placeholder="123456789:ABCdef..." value="' + UI.escapeHtml(tg.botToken || '') + '" /></div>' +
      '<div class="field"><label>Chat ID руководителя</label><input id="tgChatId" class="input" placeholder="123456789 или -100..." value="' + UI.escapeHtml(tg.chatId || '') + '" /></div>' +
      '</div>' +
      '<div class="form-row-2">' +
      '<div class="field"><label>Вызов официанта в Telegram</label><select id="tgWaiter" class="select">' +
      '<option value="true" ' + (tg.sendOnWaiterCall !== false ? 'selected' : '') + '>Отправлять</option>' +
      '<option value="false" ' + (tg.sendOnWaiterCall === false ? 'selected' : '') + '>Не отправлять</option>' +
      '</select></div>' +
      '<div class="field"><label>Смена статуса (Кухня / Готов)</label><select id="tgStatus" class="select">' +
      '<option value="true" ' + (tg.sendOnStatusChange ? 'selected' : '') + '>Отправлять</option>' +
      '<option value="false" ' + (!tg.sendOnStatusChange ? 'selected' : '') + '>Только новые заказы</option>' +
      '</select></div></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:10px;">' +
      '<button type="submit" class="btn btn-primary">Сохранить</button>' +
      '<button type="button" id="tgTestBtn" class="btn btn-secondary">Проверить (тест)</button>' +
      '<button type="button" id="tgReportNowBtn" class="btn btn-success">📊 Отправить отчёт за сегодня сейчас</button>' +
      '</div></form></div>';

    document.getElementById('tgForm').onsubmit = async function (e) {
      e.preventDefault();
      const next = Object.assign({}, Store.getDb().settings);
      next.telegram = {
        enabled: document.getElementById('tgEnabled').value === 'true',
        botToken: document.getElementById('tgToken').value.trim(),
        chatId: document.getElementById('tgChatId').value.trim(),
        sendOnWaiterCall: document.getElementById('tgWaiter').value === 'true',
        sendOnStatusChange: document.getElementById('tgStatus').value === 'true'
      };
      await Store.saveSection('settings', next);
      UI.showToast(I18n.t('savedToast'), 'success');
    };

    document.getElementById('tgTestBtn').onclick = async function () {
      try {
        await TelegramNotify.sendTest(
          document.getElementById('tgToken').value.trim(),
          document.getElementById('tgChatId').value.trim()
        );
        UI.showToast('Тестовое сообщение отправлено в Telegram!', 'success');
      } catch (err) {
        UI.showToast('Ошибка Telegram: ' + err.message, 'error');
      }
    };

    document.getElementById('tgReportNowBtn').onclick = async function () {
      try {
        await TelegramNotify.sendDailyReport(
          Store.getDb(),
          document.getElementById('tgToken').value.trim(),
          document.getElementById('tgChatId').value.trim()
        );
        UI.showToast('Отчёт за сегодня отправлен!', 'success');
      } catch (err) {
        UI.showToast('Ошибка Telegram: ' + err.message, 'error');
      }
    };
  }

  function renderShiftsTab(db, root) {
    const shifts = Store.getShiftsList ? Store.getShiftsList() : [];
    const currency = db.settings.currency || 'сум';
    if (!shifts.length) {
      root.innerHTML = '<div class="panel-card muted">Смен пока не было. Кассир может открыть смену на странице кассы.</div>';
      return;
    }
    root.innerHTML =
      '<div class="panel-card">' +
      '<h3 style="margin-top:0;">Смены кассиров и сверка кассы</h3>' +
      '<div class="form-grid">' +
      shifts.map(function (s) {
        const badge = s.status === 'pending_review'
          ? '<span class="pill pill-warning">⏳ Ожидает подтверждения</span>'
          : (s.status === 'open'
            ? '<span class="pill pill-success">▶ Открыта</span>'
            : '<span class="pill">✔ Закрыта и сверена</span>');
        return (
          '<div class="panel-card" style="margin:0;border:1px solid var(--border);">' +
          '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">' +
          '<strong>' + UI.escapeHtml(s.cashierName) + '</strong> ' + badge +
          '</div>' +
          '<div class="muted" style="font-size:0.85rem;margin-bottom:8px;">' +
          'Открыта: ' + UI.escapeHtml(new Date(s.openedAt).toLocaleString('ru-RU')) +
          (s.closedAt ? ' · Завершена: ' + UI.escapeHtml(new Date(s.closedAt).toLocaleString('ru-RU')) : '') +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:10px;font-size:0.92rem;margin-bottom:10px;">' +
          '<span>Заказов: <strong>' + Number(s.orderCount || 0) + '</strong></span>' +
          '<span>💵 Нал: <strong>' + UI.escapeHtml(I18n.formatPrice(s.cashTotal || 0, currency)) + '</strong></span>' +
          '<span>💳 Карта: <strong>' + UI.escapeHtml(I18n.formatPrice(s.cardTotal || 0, currency)) + '</strong></span>' +
          '<span>📱 Click: <strong>' + UI.escapeHtml(I18n.formatPrice(s.clickTotal || 0, currency)) + '</strong></span>' +
          '<span>💰 Итого: <strong>' + UI.escapeHtml(I18n.formatPrice(s.totalRevenue || 0, currency)) + '</strong></span>' +
          '</div>' +
          (s.status === 'pending_review'
            ? '<button type="button" class="btn btn-success btn-sm" data-sconfirm="' + UI.escapeHtml(s.id) + '">✅ Сверил с кассой — Подтвердить и закрыть смену</button>'
            : '') +
          '</div>'
        );
      }).join('') +
      '</div></div>';

    root.querySelectorAll('[data-sconfirm]').forEach(function (btn) {
      btn.onclick = async function () {
        btn.disabled = true;
        await Store.confirmCloseShift(btn.getAttribute('data-sconfirm'));
        UI.showToast('Смена подтверждена и закрыта!', 'success');
        renderWorkspace();
      };
    });
  }

  function renderWorkspace() {
    const db = Store.getDb();
    renderHeader();
    renderSyncBanner();
    renderTabs();
    const root = document.getElementById('adminTabContent');
    if (activeTab === 'dishes') renderDishesTab(db, root);
    else if (activeTab === 'categories') renderCategoriesTab(db, root);
    else if (activeTab === 'appearance') renderAppearanceTab(db, root);
    else if (activeTab === 'cashier') renderCashierSettingsTab(db, root);
    else if (activeTab === 'shifts') renderShiftsTab(db, root);
    else if (activeTab === 'telegram') renderTelegramTab(db, root);
    else if (activeTab === 'links') renderLinksTab(db, root);
    else renderSecurityTab(db, root);
  }

  async function boot() {
    await Store.init();
    UI.renderLangSwitcher('langSwitch', function () {
      renderHeader();
      if (isUnlocked()) renderWorkspace();
    });
    renderHeader();
    renderAuthState();

    document.getElementById('loginForm').onsubmit = function (e) {
      e.preventDefault();
      const pass = document.getElementById('loginPass').value;
      if (Store.verifyAdminPassword(pass)) {
        sessionStorage.setItem(SESSION_KEY, '1');
        document.getElementById('loginPass').value = '';
        renderAuthState();
      } else {
        UI.showToast(I18n.t('wrongPassword'), 'error');
      }
    };

    document.getElementById('logoutBtn').onclick = function () {
      sessionStorage.removeItem(SESSION_KEY);
      renderAuthState();
    };

    document.getElementById('closeDishModal').onclick =
      document.getElementById('cancelDishBtn').onclick = function () {
        document.getElementById('dishModal').classList.add('hidden');
      };

    document.getElementById('dishImageFile').onchange = async function (e) {
      const f = e.target.files[0];
      if (!f) return;
      document.getElementById('dishImageUrl').value = await resizeImageToDataUrl(f, 640, 480);
    };

    document.getElementById('dishUnlimited').onchange = syncDishStockModalInput;

    document.getElementById('dishForm').onsubmit = async function (e) {
      e.preventDefault();
      const id = document.getElementById('dishId').value;
      const isUnlim = document.getElementById('dishUnlimited').checked;
      const numericStock = Math.max(0, Math.floor(Number(document.getElementById('dishStock').value || 0)));
      const dishObj = {
        id: id || 'dish_' + Date.now(),
        categoryId: document.getElementById('dishCategory').value,
        name: {
          ru: document.getElementById('dishNameRu').value.trim(),
          uz: document.getElementById('dishNameUz').value.trim()
        },
        description: {
          ru: document.getElementById('dishDescRu').value.trim(),
          uz: document.getElementById('dishDescUz').value.trim()
        },
        price: Number(document.getElementById('dishPrice').value || 0),
        unlimited: isUnlim,
        stock: isUnlim ? null : numericStock,
        available: document.getElementById('dishAvailable').value === 'true',
        image: document.getElementById('dishImageUrl').value.trim() || 'assets/brand-logo.png'
      };
      const dishes = Store.getDb().dishes.slice();
      const idx = dishes.findIndex(function (x) { return x.id === dishObj.id; });
      if (idx >= 0) dishes[idx] = dishObj;
      else dishes.unshift(dishObj);
      await Store.saveSection('dishes', dishes);
      document.getElementById('dishModal').classList.add('hidden');
      UI.showToast(I18n.t('savedToast'), 'success');
    };

    Store.subscribe(function () {
      if (!isUnlocked()) return;
      renderSyncBanner();
      const modalOpen = !document.getElementById('dishModal').classList.contains('hidden');
      if (activeTab === 'dishes' && !modalOpen) renderWorkspace();
    });
  }

  boot();
})();
