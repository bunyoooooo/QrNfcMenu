(function () {
  const params = new URLSearchParams(window.location.search);
  let tableNumber = parseInt(params.get('table') || params.get('t') || params.get('st') || '0', 10);
  const dismissedReady = new Set();
  const alertedReady = new Set();

  const menu = MenuCommon.createMenuController({
    cartKey: 'rest_table_cart_' + (tableNumber || 'none'),
    isDelivery: false,
    onOpenCheckout: openCheckoutModal,
    onRender: renderTableOrders
  });

  function translateStaticTexts() {
    document.getElementById('modeBadge').textContent = tableNumber
      ? I18n.t('tableBadge', { num: tableNumber })
      : I18n.t('pickTableLabel');
    const waiterBtn = document.getElementById('callWaiterBtn');
    if (waiterBtn) {
      waiterBtn.textContent = '🔔 ' + I18n.t('callWaiterBtn');
      waiterBtn.classList.toggle('hidden', !(tableNumber > 0));
    }
    document.getElementById('heroTitle').textContent = I18n.t('tableHeroTitle');
    document.getElementById('heroDesc').textContent = I18n.t('tableHeroDesc');
    document.getElementById('modalTitle').textContent = I18n.t('confirmOrderTitle');
    document.getElementById('lblNote').textContent = I18n.t('commentLabel');
    document.getElementById('tableNote').placeholder = I18n.t('commentPlaceholder');
    document.getElementById('submitOrderBtn').textContent = I18n.t('submitOrderBtn');
    document.getElementById('pickTablePrompt').textContent = I18n.t('pickTablePrompt');
    document.getElementById('openTableBtn').textContent = I18n.t('openTableBtn');
    document.getElementById('readyModalAck').textContent = I18n.t('ackBtn');
  }

  function renderTablePicker(db) {
    const picker = document.getElementById('tablePickerWrap');
    const main = document.getElementById('tableMainWrap');
    if (tableNumber > 0) {
      picker.classList.add('hidden');
      main.classList.remove('hidden');
      return;
    }
    picker.classList.remove('hidden');
    main.classList.add('hidden');
    const sel = document.getElementById('tableSelect');
    const count = (db.settings.cashier && db.settings.cashier.tableCount) || 12;
    sel.innerHTML = '';
    for (let i = 1; i <= count; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = I18n.t('tableBadge', { num: i });
      sel.appendChild(opt);
    }
  }

  function openCheckoutModal() {
    const totals = menu.getCartTotals();
    if (!totals.items.length) {
      UI.showToast(I18n.t('errEmptyCart'), 'error');
      return;
    }
    menu.renderReviewList(Store.getDb(), 'checkoutReviewList');
    document.getElementById('checkoutModal').classList.remove('hidden');
  }

  function closeCheckoutModal() {
    document.getElementById('checkoutModal').classList.add('hidden');
  }

  async function handleOrderSubmit(e) {
    e.preventDefault();
    const activeShift = Store.getActiveShift ? Store.getActiveShift() : null;
    if (!activeShift || activeShift.status !== 'open') {
      if (Store.recordMissedOrder) await Store.recordMissedOrder();
      UI.showToast(I18n.t('venueClosedAlert'), 'error');
      return;
    }
    const totals = menu.getCartTotals();
    if (!totals.items.length) {
      UI.showToast(I18n.t('errEmptyCart'), 'error');
      return;
    }
    const note = document.getElementById('tableNote').value.trim();
    const btn = document.getElementById('submitOrderBtn');
    btn.disabled = true;
    try {
      const order = await Store.placeOrder({
        type: 'table',
        tableNumber: tableNumber,
        items: totals.items.map(function (it) {
          return {
            dishId: it.dish.id,
            name: it.dish.name,
            price: it.dish.price,
            qty: it.qty
          };
        }),
        subtotal: totals.subtotal,
        deliveryFee: 0,
        total: totals.total,
        customer: {
          note: note,
          tgUserId: (window.TelegramNotify && TelegramNotify.initWebApp() && TelegramNotify.initWebApp().id) || null
        }
      });
      menu.clearCart();
      document.getElementById('tableNote').value = '';
      closeCheckoutModal();
      UI.playChime('new');
      UI.showToast(
        I18n.t('orderSentTitle', { id: order.shortCode }) + ' ' + I18n.t('orderSentTable', { num: tableNumber }),
        'success'
      );
      renderTableOrders(Store.getDb());
    } catch (err) {
      console.error(err);
      UI.showToast(String(err.message || err), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function renderTableOrders(db) {
    if (!tableNumber) return;
    const isDisabled = Boolean(db.disabledTables && db.disabledTables[String(tableNumber)]);
    const mainWrap = document.getElementById('tableMainWrap');
    let closedBox = document.getElementById('tableClosedNotice');
    if (isDisabled) {
      if (!closedBox) {
        closedBox = document.createElement('section');
        closedBox.id = 'tableClosedNotice';
        closedBox.className = 'panel-card';
        closedBox.style.cssText = 'max-width:460px;margin:36px auto;text-align:center;';
        closedBox.innerHTML = '<h2>Столик №' + tableNumber + ' временно закрыт</h2><p class="muted">Обратитесь к официанту или кассиру.</p>';
        mainWrap.parentNode.insertBefore(closedBox, mainWrap);
      }
      closedBox.classList.remove('hidden');
      mainWrap.classList.add('hidden');
      return;
    } else if (closedBox) {
      closedBox.classList.add('hidden');
      mainWrap.classList.remove('hidden');
    }
    const allOrders = Store.getOrdersList();
    const tableOrders = allOrders.filter(function (o) {
      return o.type === 'table' && Number(o.tableNumber) === tableNumber && o.status !== 'completed';
    });

    const readyOrders = tableOrders.filter(function (o) { return o.status === 'ready'; });
    const readyBanner = document.getElementById('readyBanner');
    if (readyOrders.length) {
      const firstReady = readyOrders[0];
      readyBanner.classList.remove('hidden');
      readyBanner.innerHTML =
        '<div>' +
        '<div style="font-size:1.2rem;font-weight:800;">🔔 ' + UI.escapeHtml(I18n.t('tableReadyAlertTitle')) + '</div>' +
        '<div style="opacity:0.92;font-size:0.95rem;">' + UI.escapeHtml(I18n.t('tableReadyAlertSub', { num: tableNumber, id: firstReady.shortCode })) + '</div>' +
        '</div>' +
        '<span class="pill" style="background:#fff;color:var(--success);">#' + UI.escapeHtml(firstReady.shortCode) + '</span>';

      if (!alertedReady.has(firstReady.id) && !dismissedReady.has(firstReady.id)) {
        alertedReady.add(firstReady.id);
        UI.playChime('ready');
        if (navigator.vibrate) {
          try { navigator.vibrate([200, 100, 200]); } catch (_) {}
        }
        document.getElementById('readyModalText').textContent = I18n.t('tableReadyAlertTitle');
        document.getElementById('readyModalSub').textContent = I18n.t('tableReadyAlertSub', {
          num: tableNumber,
          id: firstReady.shortCode
        });
        document.getElementById('readyModal').classList.remove('hidden');
        document.getElementById('readyModalAck').onclick = function () {
          dismissedReady.add(firstReady.id);
          document.getElementById('readyModal').classList.add('hidden');
        };
      }
    } else {
      readyBanner.classList.add('hidden');
    }

    const tracker = document.getElementById('tableOrdersWrap');
    if (!tableOrders.length) {
      tracker.classList.add('hidden');
      tracker.innerHTML = '';
      return;
    }
    const currency = db.settings.currency || 'сум';
    tracker.classList.remove('hidden');
    tracker.innerHTML =
      '<div class="order-tracker-card">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
      '<h3 style="margin:0;">' + UI.escapeHtml(I18n.t('yourOrders')) + '</h3>' +
      '<span class="muted" style="font-size:0.84rem;">' + UI.escapeHtml(I18n.t('addMoreHint')) + '</span>' +
      '</div>' +
      tableOrders.map(function (o) {
        const itemsText = o.items.map(function (i) { return I18n.loc(i.name) + ' ×' + i.qty; }).join(', ');
        return (
          '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--border);">' +
          '<div><strong>#' + UI.escapeHtml(o.shortCode) + '</strong> · ' + UI.escapeHtml(itemsText) + ' · <strong>' + UI.escapeHtml(I18n.formatPrice(o.total, currency)) + '</strong></div>' +
          '<div>' + UI.statusBadge(o.status) + '</div>' +
          '</div>'
        );
      }).join('') +
      '</div>';
  }

  async function boot() {
    const db = await Store.init();
    UI.renderLangSwitcher('langSwitch', function () {
      translateStaticTexts();
      renderTablePicker(Store.getDb());
      menu.renderAll();
    });
    translateStaticTexts();
    renderTablePicker(db);
    menu.renderAll();

    document.getElementById('openTableBtn').addEventListener('click', function () {
      const val = document.getElementById('tableSelect').value;
      if (val) {
        window.location.search = '?table=' + encodeURIComponent(val);
      }
    });
    const waiterBtn = document.getElementById('callWaiterBtn');
    if (waiterBtn) {
      waiterBtn.addEventListener('click', async function () {
        if (!tableNumber) return;
        waiterBtn.disabled = true;
        try {
          await Store.callWaiter(tableNumber);
          UI.playChime('new');
          UI.showToast(I18n.t('waiterCalledToast', { num: tableNumber }), 'success');
        } catch (err) {
          UI.showToast(String(err.message || err), 'error');
        } finally {
          setTimeout(function () { waiterBtn.disabled = false; }, 10000);
        }
      });
    }
    document.getElementById('mobileCartBar').addEventListener('click', openCheckoutModal);
    document.getElementById('closeModalBtn').addEventListener('click', closeCheckoutModal);
    document.getElementById('checkoutForm').addEventListener('submit', handleOrderSubmit);

    Store.subscribe(function () {
      if (!tableNumber) renderTablePicker(Store.getDb());
      menu.renderAll();
      const modal = document.getElementById('checkoutModal');
      if (modal && !modal.classList.contains('hidden')) {
        menu.renderReviewList(Store.getDb(), 'checkoutReviewList');
      }
    });
  }

  boot();
})();
