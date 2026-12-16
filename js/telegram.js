(function (global) {
  function getTodayStats(db) {
    const ordersObj = (db && db.orders) || {};
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();

    let totalCount = 0;
    let tableCount = 0;
    let deliveryCount = 0;
    let revenue = 0;
    const recent = [];

    Object.keys(ordersObj).forEach(function (id) {
      const o = ordersObj[id];
      if (!o || !o.createdAt) return;
      const dt = new Date(o.createdAt);
      if (dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d) {
        totalCount++;
        if (o.type === 'table') tableCount++;
        else deliveryCount++;
        revenue += Number(o.total || 0);
        recent.push(o);
      }
    });

    recent.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    return {
      totalCount: totalCount,
      tableCount: tableCount,
      deliveryCount: deliveryCount,
      revenue: revenue,
      recent: recent
    };
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function locRu(val) {
    if (!val) return '';
    if (typeof val === 'string') return val;
    return val.ru || val.uz || '';
  }

  async function postTelegram(botToken, chatId, htmlText) {
    if (!botToken || !chatId) return { ok: false, error: 'Missing botToken or chatId' };
    const url = 'https://api.telegram.org/bot' + encodeURIComponent(botToken.trim()) + '/sendMessage';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: String(chatId).trim(),
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error((data && data.description) || ('Telegram HTTP ' + res.status));
    }
    return data;
  }

  function formatSummaryBlock(db) {
    const stats = getTodayStats(db);
    const currency = (db.settings && db.settings.currency) || 'сум';
    return (
      '\n\n📊 <b>Сегодня (' + new Date().toLocaleDateString('ru-RU') + '):</b>\n' +
      '• Всего заказов: <b>' + stats.totalCount + '</b> (Зал: ' + stats.tableCount + ', Доставка: ' + stats.deliveryCount + ')\n' +
      '• Сумма за день: <b>' + Number(stats.revenue).toLocaleString('ru-RU') + ' ' + escHtml(currency) + '</b>'
    );
  }

  async function notifyNewOrder(order, db) {
    const tg = db && db.settings && db.settings.telegram;
    if (!tg || !tg.enabled || !tg.botToken || !tg.chatId) return;
    const currency = (db.settings && db.settings.currency) || 'сум';
    const restName = locRu(db.settings && db.settings.restaurantName) || 'Ресторан';

    const header = order.type === 'table'
      ? '🪑 <b>НОВЫЙ ЗАКАЗ · Столик №' + escHtml(order.tableNumber) + '</b>'
      : '🛵 <b>НОВЫЙ ЗАКАЗ · Доставка на дом</b>';

    const items = (order.items || []).map(function (it) {
      return '• ' + escHtml(locRu(it.name)) + ' × ' + it.qty + ' = ' + Number(it.price * it.qty).toLocaleString('ru-RU') + ' ' + escHtml(currency);
    }).join('\n');

    let customerBlock = '';
    if (order.type === 'delivery' && order.customer) {
      customerBlock += '\n\n📞 Телефон: <b>' + escHtml(order.customer.phone) + '</b>';
      customerBlock += '\n🏠 Адрес: ' + escHtml(order.customer.address);
      if (order.customer.geo && order.customer.geo.lat != null) {
        const lat = Number(order.customer.geo.lat).toFixed(5);
        const lng = Number(order.customer.geo.lng).toFixed(5);
        customerBlock += '\n📍 Карта: <a href="https://www.google.com/maps?q=' + lat + ',' + lng + '">' + lat + ', ' + lng + ' (открыть)</a>';
      }
      if (order.customer.note) {
        customerBlock += '\n💬 Комментарий: ' + escHtml(order.customer.note);
      }
    } else if (order.customer && order.customer.note) {
      customerBlock += '\n\n💬 Комментарий: ' + escHtml(order.customer.note);
    }

    const msg =
      '<b>' + escHtml(restName) + '</b> · #' + escHtml(order.shortCode) + '\n' +
      header + '\n\n' +
      items + '\n' +
      '💰 <b>Итого: ' + Number(order.total).toLocaleString('ru-RU') + ' ' + escHtml(currency) + '</b>' +
      customerBlock +
      formatSummaryBlock(db);

    try {
      await postTelegram(tg.botToken, tg.chatId, msg);
    } catch (e) {
      console.warn('Telegram order notification error:', e);
    }
  }

  async function notifyStatusChange(order, status, db) {
    const tg = db && db.settings && db.settings.telegram;
    if (!tg || !tg.enabled || !tg.sendOnStatusChange || !tg.botToken || !tg.chatId) return;
    const statusLabels = {
      kitchen: '🍳 Передан на кухню',
      ready: '✅ Заказ готов',
      completed: '✔ Заказ выдан / завершён'
    };
    const where = order.type === 'table' ? ('Столик №' + order.tableNumber) : 'Доставка';
    const msg =
      '<b>Заказ #' + escHtml(order.shortCode) + '</b> (' + escHtml(where) + ')\n' +
      (statusLabels[status] || escHtml(status));
    try {
      await postTelegram(tg.botToken, tg.chatId, msg);
    } catch (e) {
      console.warn('Telegram status notification error:', e);
    }
  }

  async function notifyWaiterCall(tableNumber, db) {
    const tg = db && db.settings && db.settings.telegram;
    if (!tg || !tg.enabled || tg.sendOnWaiterCall === false || !tg.botToken || !tg.chatId) return;
    const restName = locRu(db.settings && db.settings.restaurantName) || 'Ресторан';
    const timeStr = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const msg =
      '🔔 <b>ВЫЗОВ ОФИЦИАНТА</b>\n' +
      escHtml(restName) + ' · <b>Столик №' + escHtml(tableNumber) + '</b>\n' +
      'Время: ' + escHtml(timeStr);
    try {
      await postTelegram(tg.botToken, tg.chatId, msg);
    } catch (e) {
      console.warn('Telegram waiter notification error:', e);
    }
  }

  async function sendDailyReport(db, customToken, customChatId) {
    const tg = (db && db.settings && db.settings.telegram) || {};
    const token = customToken || tg.botToken;
    const chatId = customChatId || tg.chatId;
    const stats = getTodayStats(db);
    const currency = (db.settings && db.settings.currency) || 'сум';
    const restName = locRu(db.settings && db.settings.restaurantName) || 'Ресторан';

    const listText = stats.recent.slice(0, 15).map(function (o) {
      const target = o.type === 'table' ? ('Столик №' + o.tableNumber) : 'Доставка';
      const st = o.status === 'new' ? '🆕' : o.status === 'kitchen' ? '🍳' : o.status === 'ready' ? '✅' : '✔';
      return st + ' #' + escHtml(o.shortCode) + ' (' + escHtml(target) + ') — ' + Number(o.total).toLocaleString('ru-RU') + ' ' + escHtml(currency);
    }).join('\n');

    const msg =
      '📋 <b>Отчёт руководителя · ' + escHtml(restName) + '</b>' +
      formatSummaryBlock(db) +
      (listText ? '\n\n<b>Последние заказы сегодня:</b>\n' + listText : '\n\nСегодня заказов пока не было.');

    return postTelegram(token, chatId, msg);
  }

  async function sendTest(token, chatId) {
    return postTelegram(token, chatId, '✅ <b>Подключение успешно!</b>\nСюда будут приходить заказы, вызовы официанта и статистика за день.');
  }

  function initWebApp() {
    let user = null;
    try {
      if (global.Telegram && global.Telegram.WebApp) {
        global.Telegram.WebApp.ready();
        global.Telegram.WebApp.expand();
        if (global.Telegram.WebApp.initDataUnsafe && global.Telegram.WebApp.initDataUnsafe.user) {
          user = global.Telegram.WebApp.initDataUnsafe.user;
        }
      }
    } catch (_) {}
    if (!user) {
      try {
        const p = new URLSearchParams(window.location.search);
        const tgId = p.get('tg_id');
        if (tgId) user = { id: Number(tgId) || tgId };
      } catch (_) {}
    }
    return user;
  }

  async function notifyCustomerReady(order, db) {
    const tg = db && db.settings && db.settings.telegram;
    const chatId = order && order.customer && order.customer.tgUserId;
    if (!tg || !tg.botToken || !chatId) return;
    const restName = locRu(db.settings && db.settings.restaurantName) || 'QrNfcMenu';
    const where = order.type === 'table'
      ? ('Столик №' + escHtml(order.tableNumber))
      : 'Доставка';
    const msg =
      '🔔 <b>Ваш заказ готов и ждёт, чтобы вы его забрали!</b>\n' +
      escHtml(restName) + ' · #' + escHtml(order.shortCode) + ' (' + where + ')';
    try {
      await postTelegram(tg.botToken, chatId, msg);
    } catch (e) {
      console.warn('Telegram customer ready notification error:', e);
    }
  }

  async function notifyShiftCloseRequest(shift, db) {
    const tg = db && db.settings && db.settings.telegram;
    if (!tg || !tg.enabled || !tg.botToken || !tg.chatId) return;
    const currency = (db.settings && db.settings.currency) || 'сум';
    const msg =
      '🧾 <b>ЗАКРЫТИЕ СМЕНЫ КАССИРА</b>\n' +
      'Кассир: <b>' + escHtml(shift.cashierName) + '</b>\n' +
      'Заказов за смену: <b>' + Number(shift.orderCount || 0) + '</b>\n' +
      '• Наличные: <b>' + Number(shift.cashTotal || 0).toLocaleString('ru-RU') + ' ' + escHtml(currency) + '</b>\n' +
      '• Карта: <b>' + Number(shift.cardTotal || 0).toLocaleString('ru-RU') + ' ' + escHtml(currency) + '</b>\n' +
      '• Click: <b>' + Number(shift.clickTotal || 0).toLocaleString('ru-RU') + ' ' + escHtml(currency) + '</b>\n' +
      '💰 Итого за смену: <b>' + Number(shift.totalRevenue || 0).toLocaleString('ru-RU') + ' ' + escHtml(currency) + '</b>\n\n' +
      '<i>Подтвердите сверку кассы в Админ-панели → Смены кассиров.</i>';
    try {
      await postTelegram(tg.botToken, tg.chatId, msg);
    } catch (e) {
      console.warn('Telegram shift close error:', e);
    }
  }

  global.TelegramNotify = {
    initWebApp: initWebApp,
    getTodayStats: getTodayStats,
    notifyNewOrder: notifyNewOrder,
    notifyStatusChange: notifyStatusChange,
    notifyCustomerReady: notifyCustomerReady,
    notifyWaiterCall: notifyWaiterCall,
    notifyShiftCloseRequest: notifyShiftCloseRequest,
    sendDailyReport: sendDailyReport,
    sendTest: sendTest
  };
})(window);
