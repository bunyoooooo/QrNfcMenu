(function (global) {
  const DB_LOCAL_KEY = 'rest_db_v3';
  const SYNC_OVERRIDE_KEY = 'rest_sync_override_v1';
  const CHANNEL_NAME = 'rest_sync_channel_v1';

  // Pure JS SHA-256 (works on HTTPS, HTTP, and file:// without crypto.subtle restrictions)
  function sha256(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const maxWord = Math.pow(2, 32);
    const words = [];
    const asciiBitLength = ascii.length * 8;
    let hash = (sha256.h = sha256.h || []);
    let k = (sha256.k = sha256.k || []);
    let primeCounter = k.length;
    const isComposite = {};

    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    const bytes = new TextEncoder().encode(ascii);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const bitLen = bin.length * 8;
    bin += '\x80';
    while ((bin.length % 64) - 56) bin += '\x00';
    for (let i = 0; i < bin.length; i++) {
      const j = bin.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (bitLen / maxWord) | 0;
    words[words.length] = bitLen | 0;

    const h = hash.slice(0, 8);
    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = h.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = h[0], e = h[4];
        const temp1 =
          h[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & h[5]) ^ (~e & h[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
        h[7] = h[6]; h[6] = h[5]; h[5] = h[4];
        h[4] = (h[3] + temp1) | 0;
        h[3] = h[2]; h[2] = h[1]; h[1] = h[0];
        h[0] = (temp1 + temp2) | 0;
      }
      for (let i = 0; i < 8; i++) h[i] = (h[i] + oldHash[i]) | 0;
    }

    let result = '';
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j >= 0; j--) {
        const b = (h[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  let db = null;
  let syncConfig = { syncProvider: 'none', syncUrl: '' };
  let listeners = [];
  let lastSnapshot = '';
  let pollTimer = null;
  let channel = null;

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = function () {
        if (syncConfig.syncProvider === 'none') {
          const raw = localStorage.getItem(DB_LOCAL_KEY);
          if (raw && raw !== lastSnapshot) {
            db = normalizeDb(JSON.parse(raw));
            lastSnapshot = raw;
            notify();
          }
        }
      };
    }
  } catch (_) {}

  window.addEventListener('storage', function (e) {
    if (e.key === DB_LOCAL_KEY && syncConfig.syncProvider === 'none' && e.newValue && e.newValue !== lastSnapshot) {
      try {
        db = normalizeDb(JSON.parse(e.newValue));
        lastSnapshot = e.newValue;
        notify();
      } catch (_) {}
    }
  });

  function normalizeDb(raw) {
    const out = raw && typeof raw === 'object' ? raw : {};
    out.version = out.version || 1;
    out.updatedAt = out.updatedAt || Date.now();
    out.settings = out.settings || {};
    out.settings.cashier = out.settings.cashier || {
      title: { ru: 'Касса ресторана', uz: 'Restoran kassasi' },
      soundEnabled: true,
      compactMode: false,
      showCompleted: true,
      tableCount: 12
    };
    out.categories = Array.isArray(out.categories) ? out.categories : [];
    out.dishes = Array.isArray(out.dishes) ? out.dishes : [];
    if (Array.isArray(out.orders)) {
      const map = {};
      out.orders.forEach(function (o) {
        if (o && o.id) map[o.id] = o;
      });
      out.orders = map;
    } else if (!out.orders || typeof out.orders !== 'object') {
      out.orders = {};
    }
    if (!out.waiterCalls || typeof out.waiterCalls !== 'object') {
      out.waiterCalls = {};
    }
    return out;
  }

  function notify() {
    const copy = getDb();
    listeners.forEach(function (fn) {
      try { fn(copy); } catch (e) { console.error(e); }
    });
  }

  async function fetchJsonNoCache(url) {
    const sep = url.indexOf('?') >= 0 ? '&' : '?';
    const res = await fetch(url + sep + '_t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function loadSeedDb() {
    try {
      return normalizeDb(await fetchJsonNoCache('data/db.json'));
    } catch (e) {
      console.warn('Could not fetch data/db.json, checking localStorage:', e);
      const local = localStorage.getItem(DB_LOCAL_KEY);
      if (local) return normalizeDb(JSON.parse(local));
      return normalizeDb({
        settings: {
          restaurantName: { ru: 'QrNfcMenu', uz: 'QrNfcMenu' },
          tagline: { ru: 'Добро пожаловать', uz: 'Xush kelibsiz' },
          logo: 'assets/brand-logo.png',
          currency: 'сум',
          theme: 'warm',
          accentColor: '#1E3A2A',
          deliveryFee: 15000,
          freeDeliveryFrom: 150000,
          adminPasswordHash: sha256('admin1234')
        },
        categories: [],
        dishes: [],
        orders: {}
      });
    }
  }

  async function loadConfig() {
    let fileCfg = { syncProvider: 'none', syncUrl: '' };
    try {
      fileCfg = await fetchJsonNoCache('data/config.json');
    } catch (_) {}
    let override = null;
    try {
      const raw = localStorage.getItem(SYNC_OVERRIDE_KEY);
      if (raw) override = JSON.parse(raw);
    } catch (_) {}
    if (override && override.syncProvider && override.syncProvider !== 'none' && override.syncUrl) {
      syncConfig = override;
    } else {
      syncConfig = fileCfg || { syncProvider: 'none', syncUrl: '' };
    }
    if (syncConfig.syncUrl) {
      syncConfig.syncUrl = syncConfig.syncUrl.trim().replace(/\/+$/, '');
    }
  }

  async function pullFromCloud() {
    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      const res = await fetch(syncConfig.syncUrl + '/restaurant.json?_t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('Firebase read failed: ' + res.status);
      const data = await res.json();
      if (!data || !data.settings) {
        const seed = await loadSeedDb();
        await fetch(syncConfig.syncUrl + '/restaurant.json', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(seed)
        });
        return seed;
      }
      return normalizeDb(data);
    }
    if (syncConfig.syncProvider === 'gas' && syncConfig.syncUrl) {
      const res = await fetch(syncConfig.syncUrl + '?action=get&_t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('GAS read failed: ' + res.status);
      const data = await res.json();
      if (!data || !data.settings) {
        const seed = await loadSeedDb();
        await postGas('saveDb', seed);
        return seed;
      }
      return normalizeDb(data);
    }
    return null;
  }

  async function postGas(action, payload) {
    const res = await fetch(syncConfig.syncUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, payload: payload })
    });
    if (!res.ok) throw new Error('GAS write failed: ' + res.status);
    return res.json();
  }

  function saveLocal(nextDb) {
    db = normalizeDb(nextDb);
    db.updatedAt = Date.now();
    const str = JSON.stringify(db);
    lastSnapshot = str;
    localStorage.setItem(DB_LOCAL_KEY, str);
    if (channel) {
      try { channel.postMessage({ updatedAt: db.updatedAt }); } catch (_) {}
    }
    notify();
  }

  async function init() {
    await loadConfig();
    if (syncConfig.syncProvider !== 'none' && syncConfig.syncUrl) {
      try {
        db = await pullFromCloud();
        lastSnapshot = JSON.stringify(db);
        startPolling();
        return getDb();
      } catch (err) {
        console.error('Cloud sync init error, falling back to local:', err);
      }
    }
    const existing = localStorage.getItem(DB_LOCAL_KEY);
    if (existing) {
      try {
        db = normalizeDb(JSON.parse(existing));
        lastSnapshot = existing;
      } catch (_) {
        db = await loadSeedDb();
        saveLocal(db);
      }
    } else {
      db = await loadSeedDb();
      saveLocal(db);
    }
    return getDb();
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    if (syncConfig.syncProvider === 'none' || !syncConfig.syncUrl) return;
    pollTimer = setInterval(async function () {
      try {
        const fresh = await pullFromCloud();
        if (!fresh) return;
        const str = JSON.stringify(fresh);
        if (str !== lastSnapshot) {
          db = fresh;
          lastSnapshot = str;
          notify();
        }
      } catch (_) {}
    }, 2500);
  }

  function getDb() {
    return JSON.parse(JSON.stringify(db || normalizeDb({})));
  }

  function getSyncInfo() {
    return Object.assign({}, syncConfig);
  }

  function subscribe(fn) {
    listeners.push(fn);
    return function () {
      listeners = listeners.filter(function (item) { return item !== fn; });
    };
  }

  function getOrdersList() {
    const ordersObj = (db && db.orders) || {};
    return Object.keys(ordersObj)
      .map(function (id) { return ordersObj[id]; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }

  function getWaiterCallsList() {
    const map = (db && db.waiterCalls) || {};
    return Object.keys(map)
      .map(function (id) { return map[id]; })
      .filter(function (c) { return c && c.status !== 'done'; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }

  async function callWaiter(tableNumber) {
    const now = Date.now();
    const call = {
      id: 'waiter_' + now + '_' + Math.floor(Math.random() * 1000),
      tableNumber: Number(tableNumber),
      status: 'waiting',
      createdAt: now
    };
    const nextDb = getDb();
    nextDb.waiterCalls[call.id] = call;

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await fetch(syncConfig.syncUrl + '/restaurant/waiterCalls/' + encodeURIComponent(call.id) + '.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(call)
      });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else if (syncConfig.syncProvider === 'gas' && syncConfig.syncUrl) {
      await postGas('callWaiter', call);
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else {
      saveLocal(nextDb);
    }

    if (global.TelegramNotify) {
      global.TelegramNotify.notifyWaiterCall(call.tableNumber, nextDb);
    }
    return call;
  }

  async function dismissWaiterCall(callId) {
    const nextDb = getDb();
    if (!nextDb.waiterCalls[callId]) return;
    nextDb.waiterCalls[callId].status = 'done';
    nextDb.waiterCalls[callId].updatedAt = Date.now();

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await fetch(syncConfig.syncUrl + '/restaurant/waiterCalls/' + encodeURIComponent(callId) + '.json', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done', updatedAt: Date.now() })
      });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    if (syncConfig.syncProvider === 'gas' && syncConfig.syncUrl) {
      await postGas('dismissWaiterCall', { callId: callId });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    saveLocal(nextDb);
  }

  async function placeOrder(orderInput) {
    const now = Date.now();
    const shortNum = String(now).slice(-4) + String(Math.floor(10 + Math.random() * 89));
    const order = Object.assign({}, orderInput, {
      id: 'ord_' + now + '_' + Math.floor(Math.random() * 1000),
      shortCode: shortNum,
      status: 'new',
      createdAt: now,
      updatedAt: now
    });

    // Deduct stock locally and persist
    const nextDb = getDb();
    order.items.forEach(function (item) {
      const dish = nextDb.dishes.find(function (d) { return d.id === item.dishId; });
      if (dish && typeof dish.stock === 'number') {
        dish.stock = Math.max(0, dish.stock - item.qty);
        if (dish.stock === 0) dish.available = false;
      }
    });
    nextDb.orders[order.id] = order;

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await fetch(syncConfig.syncUrl + '/restaurant/orders/' + encodeURIComponent(order.id) + '.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(order)
      });
      await fetch(syncConfig.syncUrl + '/restaurant/dishes.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextDb.dishes)
      });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) global.TelegramNotify.notifyNewOrder(order, nextDb);
      return order;
    }

    if (syncConfig.syncProvider === 'gas' && syncConfig.syncUrl) {
      await postGas('placeOrder', { order: order, dishes: nextDb.dishes });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) global.TelegramNotify.notifyNewOrder(order, nextDb);
      return order;
    }

    saveLocal(nextDb);
    if (global.TelegramNotify) global.TelegramNotify.notifyNewOrder(order, nextDb);
    return order;
  }

  async function updateOrderStatus(orderId, status) {
    const nextDb = getDb();
    if (!nextDb.orders[orderId]) return;
    const now = Date.now();
    nextDb.orders[orderId].status = status;
    nextDb.orders[orderId].updatedAt = now;

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await fetch(syncConfig.syncUrl + '/restaurant/orders/' + encodeURIComponent(orderId) + '.json', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: status, updatedAt: now })
      });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) global.TelegramNotify.notifyStatusChange(nextDb.orders[orderId], status, nextDb);
      return;
    }

    if (syncConfig.syncProvider === 'gas' && syncConfig.syncUrl) {
      await postGas('updateStatus', { orderId: orderId, status: status, updatedAt: now });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) global.TelegramNotify.notifyStatusChange(nextDb.orders[orderId], status, nextDb);
      return;
    }

    saveLocal(nextDb);
    if (global.TelegramNotify) global.TelegramNotify.notifyStatusChange(nextDb.orders[orderId], status, nextDb);
  }

  async function saveSection(section, value) {
    const nextDb = getDb();
    nextDb[section] = value;
    nextDb.updatedAt = Date.now();

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await fetch(syncConfig.syncUrl + '/restaurant/' + section + '.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value)
      });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    if (syncConfig.syncProvider === 'gas' && syncConfig.syncUrl) {
      await postGas('saveDb', nextDb);
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    saveLocal(nextDb);
  }

  async function replaceWholeDb(newDb) {
    const normalized = normalizeDb(newDb);
    normalized.updatedAt = Date.now();

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await fetch(syncConfig.syncUrl + '/restaurant.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(normalized)
      });
      db = normalized;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    if (syncConfig.syncProvider === 'gas' && syncConfig.syncUrl) {
      await postGas('saveDb', normalized);
      db = normalized;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    saveLocal(normalized);
  }

  async function resetToSeedFile() {
    const seed = await loadSeedDb();
    await replaceWholeDb(seed);
    return getDb();
  }

  async function setSyncConfig(provider, url) {
    const clean = {
      syncProvider: provider || 'none',
      syncUrl: (url || '').trim().replace(/\/+$/, '')
    };
    localStorage.setItem(SYNC_OVERRIDE_KEY, JSON.stringify(clean));
    syncConfig = clean;
    if (pollTimer) clearInterval(pollTimer);
    if (clean.syncProvider !== 'none' && clean.syncUrl) {
      db = await pullFromCloud();
      lastSnapshot = JSON.stringify(db);
      startPolling();
      notify();
    } else {
      await init();
      notify();
    }
  }

  function verifyAdminPassword(plain) {
    const expected = (db && db.settings && db.settings.adminPasswordHash) || sha256('admin1234');
    return sha256(String(plain || '')) === expected;
  }

  async function changeAdminPassword(newPlain) {
    const nextSettings = getDb().settings;
    nextSettings.adminPasswordHash = sha256(String(newPlain));
    await saveSection('settings', nextSettings);
  }

  global.Store = {
    init,
    getDb,
    getSyncInfo,
    subscribe,
    getOrdersList,
    getWaiterCallsList,
    callWaiter,
    dismissWaiterCall,
    placeOrder,
    updateOrderStatus,
    saveSection,
    replaceWholeDb,
    resetToSeedFile,
    setSyncConfig,
    verifyAdminPassword,
    changeAdminPassword,
    sha256
  };
})(window);
