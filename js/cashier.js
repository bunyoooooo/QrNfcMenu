(function () {
  let activeTab = 'active'; // active | table | delivery | completed
  let soundEnabled = true;
  let knownOrderIds = new Set();
  let knownWaiterIds = new Set();
  let initialLoaded = false;

  function renderSyncBadge() {
    const badge = document.getElementById('syncBadge');
    const info = Store.getSyncInfo();
    if (info.error) {
      badge.className = 'pill pill-danger';
      badge.textContent = '⚠ Sync: ' + info.error;
    } else if (info.syncProvider && info.syncProvider !== 'none' && info.syncUrl) {
      badge.className = 'pill pill-success';
      badge.textContent = (info.live ? '● LIVE · ' : '● ') + info.syncProvider.toUpperCase();
    } else {
      badge.className = 'pill pill-warning';
      badge.textContent = '● Локально (1 устройство)';
    }
  }

  function renderSoundButton() {
    const btn = document.getElementById('soundToggleBtn');
    btn.textContent = soundEnabled ? '🔔 ' + I18n.t('soundOn') : '🔕 ' + I18n.t('soundOff');
  }

  function renderFilters(orders, showCompleted) {
    const el = document.getElementById('cashierFilters');
    const activeCount = orders.filter(function (o) { return o.status !== 'completed'; }).length;
    const tableCount = orders.filter(function (o) { return o.type === 'table' && o.status !== 'completed'; }).length;
    const deliveryCount = orders.filter(function (o) { return o.type === 'delivery' && o.status !== 'completed'; }).length;
    const compCount = orders.filter(function (o) { return o.status === 'completed'; }).length;

    const tabs = [
      { id: 'active', label: I18n.t('cashierActive') + ' (' + activeCount + ')' },
      { id: 'table', label: I18n.t('cashierTables') + ' (' + tableCount + ')' },
      { id: 'delivery', label: I18n.t('cashierDelivery') + ' (' + deliveryCount + ')' }
    ];
    if (showCompleted) {
      tabs.push({ id: 'completed', label: I18n.t('cashierCompleted') + ' (' + compCount + ')' });
    } else if (activeTab === 'completed') {
      activeTab = 'active';
    }

    el.innerHTML = tabs.map(function (tab) {
      return (
        '<button type="button" class="cat-chip ' + (activeTab === tab.id ? 'active' : '') + '" data-tab="' + tab.id + '">' +
        UI.escapeHtml(tab.label) +
        '</button>'
      );
    }).join('');

    el.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeTab = btn.getAttribute('data-tab');
        renderAll();
      });
    });
  }

  function openTicket(order, db) {
    const currency = db.settings.currency || 'сум';
    const body = document.getElementById('printTicketBody');
    const title = order.type === 'table'
      ? I18n.t('tableBadge', { num: order.tableNumber })
      : I18n.t('deliveryBadge');
    body.innerHTML =
      '<div style="text-align:center;margin-bottom:8px;">' +
      '<strong>' + UI.escapeHtml(I18n.loc(db.settings.restaurantName)) + '</strong><br/>' +
      '#' + UI.escapeHtml(order.shortCode) + ' · ' + UI.escapeHtml(title) + '<br/>' +
      UI.escapeHtml(UI.formatTime(order.createdAt)) +
      '</div><hr/>' +
      order.items.map(function (it) {
        return (
          '<div style="display:flex;justify-content:space-between;margin:4px 0;">' +
          '<span>' + UI.escapeHtml(I18n.loc(it.name)) + ' ×' + it.qty + '</span>' +
          '<span>' + UI.escapeHtml(I18n.formatPrice(it.price * it.qty, currency)) + '</span>' +
          '</div>'
        );
      }).join('') +
      '<hr/>' +
      (order.customer && order.customer.note ? '<div>Note: ' + UI.escapeHtml(order.customer.note) + '</div>' : '') +
      (order.customer && order.customer.phone ? '<div>Tel: ' + UI.escapeHtml(order.customer.phone) + '</div>' : '') +
      (order.customer && order.customer.address ? '<div>Addr: ' + UI.escapeHtml(order.customer.address) + '</div>' : '') +
      '<div style="display:flex;justify-content:space-between;font-weight:bold;margin-top:8px;">' +
      '<span>' + UI.escapeHtml(I18n.t('total')) + '</span>' +
      '<span>' + UI.escapeHtml(I18n.formatPrice(order.total, currency)) + '</span>' +
      '</div>';
    document.getElementById('printTicketModal').classList.remove('hidden');
  }

  function renderAll() {
    const db = Store.getDb();
    UI.applyThemeAndBrand(db.settings);
    const cashierCfg = db.settings.cashier || {};
    document.getElementById('cashierPageTitle').textContent = I18n.loc(cashierCfg.title) || 'Касса';
    renderSyncBadge();
    renderSoundButton();

    const orders = Store.getOrdersList();
    const waiterCalls = Store.getWaiterCallsList ? Store.getWaiterCallsList() : [];

    // Shift Stats (ONLY current active shift)
    const statsBar = document.getElementById('cashierStatsBar');
    const activeShift = Store.getActiveShift ? Store.getActiveShift() : null;
    const currency = db.settings.currency || 'сум';
    const missedCount = Number(db.missedOrdersCount || 0);
    const waitingHtml = (!activeShift || activeShift.status !== 'open') && missedCount > 0
      ? '<div class="panel-card" style="width:100%;margin:6px 0 0;padding:10px 14px;border-left:4px solid var(--danger);background:var(--danger-soft);font-weight:700;">' +
        UI.escapeHtml(I18n.t('waitingCustomersBanner', { n: missedCount })) +
        '</div>'
      : '';
    if (statsBar) {
      if (!activeShift) {
        statsBar.innerHTML =
          '<div class="panel-card" style="width:100%;margin:0;padding:12px 16px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;">' +
          '<strong>Смена не открыта</strong>' +
          '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<input id="shiftCashierName" class="input" style="width:180px;" placeholder="Имя кассира" value="Кассир 1" />' +
          '<button type="button" id="openShiftBtn" class="btn btn-primary btn-sm">▶ Открыть смену</button>' +
          '<button type="button" id="manageTablesBtn" class="btn btn-secondary btn-sm">🪑 Столики</button>' +
          '</div></div>' + waitingHtml;
        document.getElementById('openShiftBtn').onclick = async function () {
          const name = document.getElementById('shiftCashierName').value.trim() || 'Кассир';
          await Store.openShift(name);
          UI.showToast('Смена открыта!', 'success');
        };
      } else if (activeShift.status === 'open') {
        statsBar.innerHTML =
          '<div class="panel-card" style="width:100%;margin:0;padding:12px 16px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;">' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
          '<span class="pill pill-success">▶ Смена: ' + UI.escapeHtml(activeShift.cashierName) + '</span>' +
          '<span class="pill">Заказов: ' + Number(activeShift.orderCount || 0) + '</span>' +
          '<span class="pill pill-accent">Выручка смены: ' + UI.escapeHtml(I18n.formatPrice(activeShift.totalRevenue || 0, currency)) + '</span>' +
          '<span class="muted" style="font-size:0.84rem;">Нал: ' + UI.escapeHtml(I18n.formatPrice(activeShift.cashTotal || 0, currency)) +
          ' · Карта: ' + UI.escapeHtml(I18n.formatPrice(activeShift.cardTotal || 0, currency)) +
          ' · Click: ' + UI.escapeHtml(I18n.formatPrice(activeShift.clickTotal || 0, currency)) + '</span>' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" id="manageTablesBtn" class="btn btn-secondary btn-sm">🪑 Столики</button>' +
          '<button type="button" id="closeShiftBtn" class="btn btn-warning btn-sm">⏹ Завершить смену</button>' +
          '</div></div>';
        document.getElementById('closeShiftBtn').onclick = async function () {
          await Store.requestCloseShift(activeShift.id);
          UI.showToast('Смена отправлена на проверку руководителю!', 'success');
        };
      } else {
        statsBar.innerHTML =
          '<div class="panel-card" style="width:100%;margin:0;padding:12px 16px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;background:var(--warning-soft);">' +
          '<div><strong>⏳ Смена (' + UI.escapeHtml(activeShift.cashierName) + ') ожидает подтверждения руководителя</strong>' +
          '<div class="muted" style="font-size:0.85rem;">Итого: ' + UI.escapeHtml(I18n.formatPrice(activeShift.totalRevenue || 0, currency)) +
          ' (Нал: ' + UI.escapeHtml(I18n.formatPrice(activeShift.cashTotal || 0, currency)) +
          ', Карта: ' + UI.escapeHtml(I18n.formatPrice(activeShift.cardTotal || 0, currency)) +
          ', Click: ' + UI.escapeHtml(I18n.formatPrice(activeShift.clickTotal || 0, currency)) + ')</div></div>' +
          '<button type="button" id="manageTablesBtn" class="btn btn-secondary btn-sm">🪑 Столики</button>' +
          '</div>' + waitingHtml;
      }
      const mtBtn = document.getElementById('manageTablesBtn');
      if (mtBtn) mtBtn.onclick = openTablesModal;
    }
    const tgBtn = document.getElementById('tgReportBtn');
    const tgCfg = db.settings && db.settings.telegram;
    if (tgBtn) {
      const tgReady = Boolean(tgCfg && tgCfg.enabled && tgCfg.botToken && tgCfg.chatId);
      tgBtn.classList.toggle('hidden', !tgReady);
      tgBtn.textContent = '📊 ' + I18n.t('sendTgReportBtn');
    }

    if (!initialLoaded) {
      orders.forEach(function (o) { knownOrderIds.add(o.id); });
      waiterCalls.forEach(function (c) { knownWaiterIds.add(c.id); });
      initialLoaded = true;
    } else {
      orders.forEach(function (o) {
        if (!knownOrderIds.has(o.id)) {
          knownOrderIds.add(o.id);
          if (soundEnabled) UI.playChime('new');
          UI.showToast(I18n.t('newOrderToast', { id: o.shortCode }), 'success');
        }
      });
      waiterCalls.forEach(function (c) {
        if (!knownWaiterIds.has(c.id)) {
          knownWaiterIds.add(c.id);
          if (soundEnabled) UI.playChime('ready');
          UI.showToast(I18n.t('waiterAlertTitle', { num: c.tableNumber }), 'error');
        }
      });
    }

    // Waiter calls banner
    const waiterWrap = document.getElementById('waiterCallsWrap');
    if (waiterWrap) {
      if (!waiterCalls.length) {
        waiterWrap.classList.add('hidden');
        waiterWrap.innerHTML = '';
      } else {
        waiterWrap.classList.remove('hidden');
        waiterWrap.innerHTML = waiterCalls.map(function (c) {
          return (
            '<div class="panel-card" style="margin-bottom:8px;padding:12px 16px;border-left:5px solid var(--warning);background:var(--warning-soft);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">' +
            '<div><strong>🔔 ' + UI.escapeHtml(I18n.t('waiterAlertTitle', { num: c.tableNumber })) + '</strong> <span class="muted">· ' + UI.escapeHtml(UI.formatTime(c.createdAt)) + '</span></div>' +
            '<button type="button" class="btn btn-warning btn-sm" data-wdismiss="' + UI.escapeHtml(c.id) + '">' + UI.escapeHtml(I18n.t('waiterDismissBtn')) + '</button>' +
            '</div>'
          );
        }).join('');
        waiterWrap.querySelectorAll('[data-wdismiss]').forEach(function (btn) {
          btn.onclick = async function () {
            btn.disabled = true;
            await Store.dismissWaiterCall(btn.getAttribute('data-wdismiss'));
          };
        });
      }
    }

    renderFilters(orders, cashierCfg.showCompleted !== false);

    const grid = document.getElementById('cashierGrid');
    grid.className = 'cashier-grid ' + (cashierCfg.compactMode ? 'compact' : '');

    const filtered = orders.filter(function (o) {
      if (activeTab === 'active') return o.status !== 'completed';
      if (activeTab === 'table') return o.type === 'table' && o.status !== 'completed';
      if (activeTab === 'delivery') return o.type === 'delivery' && o.status !== 'completed';
      return o.status === 'completed';
    });

    if (!filtered.length) {
      grid.innerHTML = '<div class="panel-card muted">' + UI.escapeHtml(I18n.t('cashierEmpty')) + '</div>';
      return;
    }

    grid.innerHTML = filtered.map(function (o) {
      const typeBadge = o.type === 'table'
        ? '<span class="pill pill-accent">🪑 ' + UI.escapeHtml(I18n.t('tableBadge', { num: o.tableNumber })) + '</span>'
        : '<span class="pill pill-info">🛵 ' + UI.escapeHtml(I18n.t('deliveryBadge')) + '</span>';

      const itemsHtml = (o.items || []).map(function (it) {
        return (
          '<li>' +
          '<span><strong>' + it.qty + '×</strong> ' + UI.escapeHtml(I18n.loc(it.name)) + '</span>' +
          '<span>' + UI.escapeHtml(I18n.formatPrice(it.price * it.qty, currency)) + '</span>' +
          '</li>'
        );
      }).join('');

      let custHtml = '';
      if (o.type === 'delivery' && o.customer) {
        const geo = o.customer.geo;
        const mapHref = geo && geo.lat != null
          ? 'https://www.google.com/maps?q=' + encodeURIComponent(geo.lat + ',' + geo.lng)
          : '';
        custHtml =
          '<div class="geo-box">' +
          '<div><strong>' + UI.escapeHtml(I18n.t('phone')) + ':</strong> <a href="tel:' + UI.escapeHtml(o.customer.phone) + '">' + UI.escapeHtml(o.customer.phone) + '</a></div>' +
          '<div><strong>' + UI.escapeHtml(I18n.t('address')) + ':</strong> ' + UI.escapeHtml(o.customer.address) + '</div>' +
          (geo && geo.lat != null
            ? '<div><strong>' + UI.escapeHtml(I18n.t('coordinates')) + ':</strong> ' + Number(geo.lat).toFixed(5) + ', ' + Number(geo.lng).toFixed(5) +
              ' · <a href="' + UI.escapeHtml(mapHref) + '" target="_blank" rel="noopener">' + UI.escapeHtml(I18n.t('openMap')) + ' ↗</a></div>'
            : '') +
          (o.customer.note ? '<div><strong>' + UI.escapeHtml(I18n.t('note')) + ':</strong> ' + UI.escapeHtml(o.customer.note) + '</div>' : '') +
          '</div>';
      } else if (o.customer && o.customer.note) {
        custHtml = '<div class="geo-box"><strong>' + UI.escapeHtml(I18n.t('note')) + ':</strong> ' + UI.escapeHtml(o.customer.note) + '</div>';
      }

      let actionBtn = '';
      if (o.status === 'new') {
        actionBtn = '<button type="button" class="btn btn-warning" style="flex:1;" data-status="kitchen" data-id="' + UI.escapeHtml(o.id) + '">🍳 ' + UI.escapeHtml(I18n.t('sendToKitchen')) + '</button>';
      } else if (o.status === 'kitchen') {
        actionBtn = '<button type="button" class="btn btn-success" style="flex:1;" data-status="ready" data-id="' + UI.escapeHtml(o.id) + '">✅ ' + UI.escapeHtml(I18n.t('markReady')) + '</button>';
      } else if (o.status === 'ready') {
        actionBtn = '<button type="button" class="btn btn-secondary" style="flex:1;" data-pay="' + UI.escapeHtml(o.id) + '">✔ ' + UI.escapeHtml(I18n.t('markCompleted')) + '</button>';
      }

      return (
        '<article class="order-card status-' + UI.escapeHtml(o.status) + '">' +
        '<div class="order-card-head">' +
        '<div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<strong style="font-size:1.1rem;">#' + UI.escapeHtml(o.shortCode) + '</strong>' +
        typeBadge +
        '</div>' +
        '<div class="muted" style="font-size:0.82rem;margin-top:4px;">' + UI.escapeHtml(UI.formatTime(o.createdAt)) + '</div>' +
        '</div>' +
        '<div>' + UI.statusBadge(o.status) + '</div>' +
        '</div>' +
        '<ul class="order-items-list">' + itemsHtml + '</ul>' +
        custHtml +
        '<div style="display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:1.05rem;">' +
        '<span>' + UI.escapeHtml(I18n.t('total')) + '</span>' +
        '<span>' + UI.escapeHtml(I18n.formatPrice(o.total, currency)) + '</span>' +
        '</div>' +
        '<div class="no-print" style="display:flex;gap:8px;">' +
        actionBtn +
        '<button type="button" class="btn btn-secondary btn-sm" data-print="' + UI.escapeHtml(o.id) + '">🖨 ' + UI.escapeHtml(I18n.t('printTicket')) + '</button>' +
        '</div></article>'
      );
    }).join('');

    grid.querySelectorAll('[data-status]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        btn.disabled = true;
        try {
          await Store.updateOrderStatus(btn.getAttribute('data-id'), btn.getAttribute('data-status'));
        } catch (err) {
          UI.showToast(String(err.message || err), 'error');
        }
      });
    });

    grid.querySelectorAll('[data-pay]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const order = Store.getDb().orders[btn.getAttribute('data-pay')];
        if (order) openPaymentModal(order);
      });
    });

    grid.querySelectorAll('[data-print]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-print');
        const order = Store.getDb().orders[id];
        if (order) openTicket(order, Store.getDb());
      });
    });
  }

  let payingOrder = null;

  function openPaymentModal(order) {
    payingOrder = order;
    const currency = Store.getDb().settings.currency || 'сум';
    document.getElementById('payModalTitle').textContent = 'Оплата заказа #' + order.shortCode;
    document.getElementById('payOrderSummary').textContent = 'К оплате: ' + I18n.formatPrice(order.total, currency);
    document.getElementById('splitPayForm').classList.add('hidden');
    document.getElementById('splitCash').value = '0';
    document.getElementById('splitCard').value = '0';
    document.getElementById('splitClick').value = '0';
    updateSplitRemaining();
    document.getElementById('paymentModal').classList.remove('hidden');
  }

  function updateSplitRemaining() {
    if (!payingOrder) return;
    const cash = Number(document.getElementById('splitCash').value || 0);
    const card = Number(document.getElementById('splitCard').value || 0);
    const click = Number(document.getElementById('splitClick').value || 0);
    const diff = Number(payingOrder.total || 0) - (cash + card + click);
    const el = document.getElementById('splitRemaining');
    const currency = Store.getDb().settings.currency || 'сум';
    el.textContent = diff === 0
      ? '✓ Сумма сходится'
      : (diff > 0 ? 'Осталось распределить: ' + I18n.formatPrice(diff, currency) : 'Перебор: ' + I18n.formatPrice(Math.abs(diff), currency));
  }

  async function submitPayment(method, cash, card, click) {
    if (!payingOrder) return;
    await Store.completeOrderWithPayment(payingOrder.id, {
      method: method,
      cash: cash,
      card: card,
      click: click
    });
    document.getElementById('paymentModal').classList.add('hidden');
    payingOrder = null;
    UI.showToast('Оплата принята, заказ завершён!', 'success');
  }

  function openTablesModal() {
    const db = Store.getDb();
    const count = (db.settings.cashier && db.settings.cashier.tableCount) || 12;
    const disabled = db.disabledTables || {};
    const grid = document.getElementById('tablesToggleGrid');
    let html = '';
    for (let i = 1; i <= count; i++) {
      const isOff = Boolean(disabled[String(i)]);
      html +=
        '<button type="button" class="btn ' + (isOff ? 'btn-danger' : 'btn-success') + ' btn-sm" data-ttoggle="' + i + '">' +
        'Столик №' + i + ' · ' + (isOff ? 'Выкл' : 'Вкл') +
        '</button>';
    }
    grid.innerHTML = html;
    grid.querySelectorAll('[data-ttoggle]').forEach(function (b) {
      b.onclick = async function () {
        const num = b.getAttribute('data-ttoggle');
        const curOff = Boolean((Store.getDb().disabledTables || {})[num]);
        await Store.toggleTableDisabled(num, !curOff);
        openTablesModal();
      };
    });
    document.getElementById('tablesModal').classList.remove('hidden');
  }

  async function boot() {
    const db = await Store.init();
    soundEnabled = !db.settings.cashier || db.settings.cashier.soundEnabled !== false;
    UI.renderLangSwitcher('langSwitch', renderAll);
    renderAll();

    document.getElementById('soundToggleBtn').addEventListener('click', function () {
      soundEnabled = !soundEnabled;
      renderSoundButton();
    });
    const tgBtn = document.getElementById('tgReportBtn');
    if (tgBtn) {
      tgBtn.addEventListener('click', async function () {
        tgBtn.disabled = true;
        try {
          await TelegramNotify.sendDailyReport(Store.getDb());
          UI.showToast(I18n.t('savedToast'), 'success');
        } catch (err) {
          UI.showToast(String(err.message || err), 'error');
        } finally {
          tgBtn.disabled = false;
        }
      });
    }
    document.getElementById('closeTicketBtn').addEventListener('click', function () {
      document.getElementById('printTicketModal').classList.add('hidden');
    });
    document.getElementById('doPrintBtn').addEventListener('click', function () {
      window.print();
    });

    document.getElementById('closePayModal').onclick = function () {
      document.getElementById('paymentModal').classList.add('hidden');
    };
    document.getElementById('payCashBtn').onclick = function () {
      if (payingOrder) submitPayment('cash', payingOrder.total, 0, 0);
    };
    document.getElementById('payCardBtn').onclick = function () {
      if (payingOrder) submitPayment('card', 0, payingOrder.total, 0);
    };
    document.getElementById('payClickBtn').onclick = function () {
      if (payingOrder) submitPayment('click', 0, 0, payingOrder.total);
    };
    document.getElementById('paySplitToggleBtn').onclick = function () {
      document.getElementById('splitPayForm').classList.toggle('hidden');
    };
    ['splitCash', 'splitCard', 'splitClick'].forEach(function (id) {
      document.getElementById(id).oninput = updateSplitRemaining;
    });
    document.getElementById('splitPayForm').onsubmit = function (e) {
      e.preventDefault();
      if (!payingOrder) return;
      const cash = Number(document.getElementById('splitCash').value || 0);
      const card = Number(document.getElementById('splitCard').value || 0);
      const click = Number(document.getElementById('splitClick').value || 0);
      if (cash + card + click !== Number(payingOrder.total || 0)) {
        UI.showToast('Сумма раздельной оплаты должна совпадать с итогом заказа!', 'error');
        return;
      }
      submitPayment('split', cash, card, click);
    };
    document.getElementById('closeTablesModal').onclick = function () {
      document.getElementById('tablesModal').classList.add('hidden');
    };

    Store.subscribe(renderAll);
  }

  boot();
})();
