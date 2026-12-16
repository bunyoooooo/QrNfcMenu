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
  let eventSource = null;
  let liveStreamActive = false;
  let lastSyncError = '';
  let fileSyncConfig = { syncProvider: 'none', syncUrl: '' };
  let sseReconnectTimer = null;
  let fbMod = null;
  let usingModularSdk = false;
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
    if (!out.shifts || typeof out.shifts !== 'object') {
      out.shifts = {};
    }
    if (!out.disabledTables || typeof out.disabledTables !== 'object') {
      out.disabledTables = {};
    }
    out.missedOrdersCount = Number(out.missedOrdersCount || 0);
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

  function normalizeSyncUrl(provider, url) {
    let clean = String(url || '').trim().replace(/\/+$/, '');
    if (provider === 'firebase') {
      clean = clean.replace(/\/restaurant\.json$/i, '').replace(/\/+$/, '');
    }
    return clean;
  }

  async function loadConfig() {
    let fileCfg = { syncProvider: 'none', syncUrl: '' };
    try {
      fileCfg = await fetchJsonNoCache('data/config.json');
    } catch (_) {}
    fileSyncConfig = {
      syncProvider: (fileCfg && fileCfg.syncProvider) || 'none',
      syncUrl: normalizeSyncUrl(fileCfg && fileCfg.syncProvider, fileCfg && fileCfg.syncUrl)
    };

    // Allow passing ?sync=https://...firebaseio.com or .firebasedatabase.app in link for instant multi-device pairing
    try {
      const params = new URLSearchParams(window.location.search);
      const syncParam = (params.get('sync') || '').trim();
      if (syncParam && /^https:\/\/.+\.(firebaseio\.com|firebasedatabase\.app)(\/.*)?$/i.test(syncParam)) {
        const cleanParam = normalizeSyncUrl('firebase', syncParam);
        localStorage.setItem(SYNC_OVERRIDE_KEY, JSON.stringify({ syncProvider: 'firebase', syncUrl: cleanParam }));
      }
    } catch (_) {}

    let override = null;
    try {
      const raw = localStorage.getItem(SYNC_OVERRIDE_KEY);
      if (raw) override = JSON.parse(raw);
    } catch (_) {}
    if (override && override.syncProvider && override.syncProvider !== 'none' && override.syncUrl) {
      syncConfig = override;
    } else {
      syncConfig = Object.assign({}, fileSyncConfig);
    }
    if (syncConfig.syncUrl) {
      syncConfig.syncUrl = normalizeSyncUrl(syncConfig.syncProvider, syncConfig.syncUrl);
    }
  }

  async function firebaseWrite(subPath, method, payload) {
    const res = await fetch(syncConfig.syncUrl + subPath, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Firebase write failed: ' + res.status);
    return res.json();
  }

  async function pullFromCloud() {
    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      const res = await fetch(syncConfig.syncUrl + '/restaurant.json?_t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('Firebase read failed: ' + res.status);
      const data = await res.json();
      if (!data || !data.settings) {
        const seed = await loadSeedDb();
        await firebaseWrite('/restaurant.json', 'PUT', seed);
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

  function applyFirebaseEvent(path, data, isPatch) {
    const cleanPath = String(path || '/').replace(/^\/+|\/+$/g, '');
    if (!cleanPath) {
      if (data === null) return false;
      if (isPatch && data && typeof data === 'object') {
        const base = db ? getDb() : normalizeDb({});
        Object.keys(data).forEach(function (k) {
          base[k] = data[k];
        });
        db = normalizeDb(base);
      } else {
        db = normalizeDb(data);
      }
      return true;
    }

    const parts = cleanPath.split('/').map(decodeURIComponent);
    const root = db ? getDb() : normalizeDb({});
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const key = parts[i];
      if (cur[key] == null || typeof cur[key] !== 'object') {
        cur[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      }
      cur = cur[key];
    }
    const lastKey = parts[parts.length - 1];
    if (data === null) {
      if (Array.isArray(cur)) {
        const idx = Number(lastKey);
        if (!Number.isNaN(idx)) cur.splice(idx, 1);
      } else {
        delete cur[lastKey];
      }
    } else if (isPatch && cur[lastKey] && typeof cur[lastKey] === 'object' && typeof data === 'object' && !Array.isArray(data)) {
      Object.keys(data).forEach(function (k) {
        cur[lastKey][k] = data[k];
      });
    } else {
      cur[lastKey] = data;
    }
    db = normalizeDb(root);
    return true;
  }

  function isDefaultModularFirebase() {
    return (
      syncConfig.syncProvider === 'firebase' &&
      syncConfig.syncUrl &&
      syncConfig.syncUrl.indexOf('qr-menu-os-default-rtdb.firebaseio.com') >= 0
    );
  }

  function stopRealtime() {
    if (fbMod && typeof fbMod.stopSubscriptions === 'function') {
      fbMod.stopSubscriptions();
    }
    usingModularSdk = false;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (sseReconnectTimer) {
      clearTimeout(sseReconnectTimer);
      sseReconnectTimer = null;
    }
    if (eventSource) {
      try { eventSource.close(); } catch (_) {}
      eventSource = null;
    }
    liveStreamActive = false;
  }

  async function refreshFromCloudNow() {
    if (usingModularSdk || syncConfig.syncProvider === 'none' || !syncConfig.syncUrl) return;
    try {
      const fresh = await pullFromCloud();
      if (lastSyncError) {
        lastSyncError = '';
        notify();
      }
      if (!fresh) return;
      const str = JSON.stringify(fresh);
      if (str !== lastSnapshot) {
        db = fresh;
        lastSnapshot = str;
        notify();
      }
    } catch (err) {
      lastSyncError = String((err && err.message) || err || 'Sync error');
      notify();
    }
  }

  function startFirebaseStream() {
    if (typeof EventSource === 'undefined') return false;
    if (syncConfig.syncProvider !== 'firebase' || !syncConfig.syncUrl) return false;
    try {
      if (eventSource) eventSource.close();
      eventSource = new EventSource(syncConfig.syncUrl + '/restaurant.json');

      eventSource.onopen = function () {
        liveStreamActive = true;
        notify();
      };

      function handleSse(isPatch) {
        return function (ev) {
          if (!ev || !ev.data || ev.data === 'null') return;
          try {
            const msg = JSON.parse(ev.data);
            if (!msg || typeof msg !== 'object') return;
            if (msg.path === '/' && msg.data === null) {
              refreshFromCloudNow();
              return;
            }
            const changed = applyFirebaseEvent(msg.path, msg.data, isPatch);
            if (changed) {
              const str = JSON.stringify(db);
              if (str !== lastSnapshot) {
                lastSnapshot = str;
                notify();
              }
            }
          } catch (_) {}
        };
      }

      eventSource.addEventListener('put', handleSse(false));
      eventSource.addEventListener('patch', handleSse(true));
      eventSource.onerror = function () {
        const wasLive = liveStreamActive;
        liveStreamActive = false;
        if (wasLive) notify();
        if (eventSource && eventSource.readyState === EventSource.CLOSED) {
          if (!sseReconnectTimer) {
            sseReconnectTimer = setTimeout(function () {
              sseReconnectTimer = null;
              startFirebaseStream();
            }, 4000);
          }
        }
      };
      return true;
    } catch (_) {
      return false;
    }
  }

  async function fetchWithTimeout(url, opts, timeoutMs) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 4000) : null;
    try {
      const merged = Object.assign({}, opts || {}, ctrl ? { signal: ctrl.signal } : {});
      return await fetch(url, merged);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function init() {
    await loadConfig();
    lastSyncError = '';
    if (isDefaultModularFirebase()) {
      // 1. Fast non-blocking initial read via HTTPS JSON (never hangs on WebSocket)
      let initialData = null;
      try {
        const res = await fetchWithTimeout(syncConfig.syncUrl + '/.json?_t=' + Date.now(), { cache: 'no-store' }, 4500);
        if (res.ok) {
          const parsed = await res.json();
          if (parsed && parsed.settings) {
            initialData = normalizeDb(parsed);
          } else {
            const seed = await loadSeedDb();
            await firebaseWrite('/.json', 'PUT', seed);
            initialData = seed;
          }
        }
      } catch (err) {
        lastSyncError = String((err && err.message) || err || 'Firebase read error');
      }

      if (initialData) {
        db = initialData;
        lastSnapshot = JSON.stringify(db);
      } else {
        db = await loadSeedDb();
        lastSnapshot = JSON.stringify(db);
      }

      // 2. Attach Firebase Modular SDK v9+ onValue(/orders, ...) in background
      import('./firebase-rtdb.js')
        .then(function (mod) {
          fbMod = mod;
          usingModularSdk = true;
          liveStreamActive = true;
          mod.subscribeRealtime(
            function (section, val) {
              const next = db ? getDb() : normalizeDb({});
              next[section] = val;
              db = normalizeDb(next);
              const str = JSON.stringify(db);
              if (str !== lastSnapshot) {
                lastSnapshot = str;
                notify();
              }
            },
            function (err) {
              lastSyncError = String((err && err.message) || err || 'Firebase stream error');
              liveStreamActive = false;
              notify();
            }
          );
          notify();
        })
        .catch(function (err) {
          console.warn('Firebase Modular SDK background attach failed, using REST fallback:', err);
        });

      return getDb();
    }
    if (syncConfig.syncProvider !== 'none' && syncConfig.syncUrl) {
      try {
        db = await pullFromCloud();
        lastSnapshot = JSON.stringify(db);
        startPolling();
        return getDb();
      } catch (err) {
        lastSyncError = String((err && err.message) || err || 'Sync error');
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
    stopRealtime();
    if (syncConfig.syncProvider === 'none' || !syncConfig.syncUrl) return;
    const usingStream = startFirebaseStream();
    const intervalMs = usingStream ? 12000 : 2500;
    pollTimer = setInterval(refreshFromCloudNow, intervalMs);
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && syncConfig.syncProvider !== 'none' && syncConfig.syncUrl) {
      refreshFromCloudNow();
    }
  });
  window.addEventListener('online', function () {
    if (syncConfig.syncProvider !== 'none' && syncConfig.syncUrl) {
      refreshFromCloudNow();
      if (syncConfig.syncProvider === 'firebase' && !liveStreamActive) {
        startFirebaseStream();
      }
    }
  });

  function getDb() {
    return JSON.parse(JSON.stringify(db || normalizeDb({})));
  }

  function getSyncInfo() {
    return Object.assign({}, syncConfig, {
      live: liveStreamActive,
      error: lastSyncError,
      configuredInFile: Boolean(fileSyncConfig.syncProvider && fileSyncConfig.syncProvider !== 'none' && fileSyncConfig.syncUrl)
    });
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

    if (usingModularSdk && fbMod) {
      await fbMod.writeWaiterCall(call);
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await firebaseWrite('/restaurant/waiterCalls/' + encodeURIComponent(call.id) + '.json', 'PUT', call);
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

    if (usingModularSdk && fbMod) {
      await fbMod.dismissWaiterCall(callId, Date.now());
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await firebaseWrite('/restaurant/waiterCalls/' + encodeURIComponent(callId) + '.json', 'PATCH', { status: 'done', updatedAt: Date.now() });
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
    if (usingModularSdk && fbMod) {
      try {
        const freshDishes = await fbMod.getDishes();
        if (Array.isArray(freshDishes)) nextDb.dishes = freshDishes;
      } catch (_) {}

      const changedIndices = [];
      order.items.forEach(function (item) {
        const idx = nextDb.dishes.findIndex(function (d) { return d && d.id === item.dishId; });
        if (idx >= 0) {
          const dish = nextDb.dishes[idx];
          if (dish && dish.unlimited !== true && dish.stock !== null && typeof dish.stock === 'number') {
            dish.stock = Math.max(0, dish.stock - item.qty);
            if (dish.stock === 0) dish.available = false;
            if (changedIndices.indexOf(idx) < 0) changedIndices.push(idx);
          }
        }
      });
      nextDb.orders[order.id] = order;

      await fbMod.writeOrder(order);
      await Promise.all(changedIndices.map(function (idx) {
        const dish = nextDb.dishes[idx];
        return fbMod.patchDishStock(idx, dish.stock, dish.available);
      }));
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) global.TelegramNotify.notifyNewOrder(order, nextDb);
      return order;
    }

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      // Fetch freshest dishes right before stock deduction to prevent concurrent order overwrites
      try {
        const freshDishesRes = await fetch(syncConfig.syncUrl + '/restaurant/dishes.json?_t=' + Date.now(), { cache: 'no-store' });
        if (freshDishesRes.ok) {
          const freshDishes = await freshDishesRes.json();
          if (Array.isArray(freshDishes)) nextDb.dishes = freshDishes;
        }
      } catch (_) {}

      const changedIndices = [];
      order.items.forEach(function (item) {
        const idx = nextDb.dishes.findIndex(function (d) { return d && d.id === item.dishId; });
        if (idx >= 0) {
          const dish = nextDb.dishes[idx];
          if (dish && dish.unlimited !== true && dish.stock !== null && typeof dish.stock === 'number') {
            dish.stock = Math.max(0, dish.stock - item.qty);
            if (dish.stock === 0) dish.available = false;
            if (changedIndices.indexOf(idx) < 0) changedIndices.push(idx);
          }
        }
      });
      nextDb.orders[order.id] = order;

      await firebaseWrite('/restaurant/orders/' + encodeURIComponent(order.id) + '.json', 'PUT', order);
      await Promise.all(changedIndices.map(function (idx) {
        const dish = nextDb.dishes[idx];
        return firebaseWrite('/restaurant/dishes/' + idx + '.json', 'PATCH', { stock: dish.stock, available: dish.available });
      }));
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) global.TelegramNotify.notifyNewOrder(order, nextDb);
      return order;
    }

    order.items.forEach(function (item) {
      const dish = nextDb.dishes.find(function (d) { return d.id === item.dishId; });
      if (dish && dish.unlimited !== true && dish.stock !== null && typeof dish.stock === 'number') {
        dish.stock = Math.max(0, dish.stock - item.qty);
        if (dish.stock === 0) dish.available = false;
      }
    });
    nextDb.orders[order.id] = order;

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

    if (usingModularSdk && fbMod) {
      await fbMod.updateOrderStatus(orderId, status, now);
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) {
        global.TelegramNotify.notifyStatusChange(nextDb.orders[orderId], status, nextDb);
        if (status === 'ready') global.TelegramNotify.notifyCustomerReady(nextDb.orders[orderId], nextDb);
      }
      return;
    }

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await firebaseWrite('/restaurant/orders/' + encodeURIComponent(orderId) + '.json', 'PATCH', { status: status, updatedAt: now });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) {
        global.TelegramNotify.notifyStatusChange(nextDb.orders[orderId], status, nextDb);
        if (status === 'ready') global.TelegramNotify.notifyCustomerReady(nextDb.orders[orderId], nextDb);
      }
      return;
    }

    if (syncConfig.syncProvider === 'gas' && syncConfig.syncUrl) {
      await postGas('updateStatus', { orderId: orderId, status: status, updatedAt: now });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      if (global.TelegramNotify) {
        global.TelegramNotify.notifyStatusChange(nextDb.orders[orderId], status, nextDb);
        if (status === 'ready') global.TelegramNotify.notifyCustomerReady(nextDb.orders[orderId], nextDb);
      }
      return;
    }

    saveLocal(nextDb);
    if (global.TelegramNotify) {
      global.TelegramNotify.notifyStatusChange(nextDb.orders[orderId], status, nextDb);
      if (status === 'ready') global.TelegramNotify.notifyCustomerReady(nextDb.orders[orderId], nextDb);
    }
  }

  async function saveSection(section, value) {
    const nextDb = getDb();
    nextDb[section] = value;
    nextDb.updatedAt = Date.now();

    if (usingModularSdk && fbMod) {
      await fbMod.writeSection(section, value);
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      const patch = { updatedAt: nextDb.updatedAt };
      patch[section] = value;
      await firebaseWrite('/restaurant.json', 'PATCH', patch);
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

    if (usingModularSdk && fbMod) {
      await fbMod.writeWholeDb(normalized);
      db = normalized;
      lastSnapshot = JSON.stringify(db);
      notify();
      return;
    }

    if (syncConfig.syncProvider === 'firebase' && syncConfig.syncUrl) {
      await firebaseWrite('/restaurant.json', 'PUT', normalized);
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
    const prov = provider || 'none';
    const clean = {
      syncProvider: prov,
      syncUrl: normalizeSyncUrl(prov, url)
    };
    lastSyncError = '';
    if (clean.syncProvider === 'none' || !clean.syncUrl) {
      localStorage.removeItem(SYNC_OVERRIDE_KEY);
    } else {
      localStorage.setItem(SYNC_OVERRIDE_KEY, JSON.stringify(clean));
    }
    syncConfig = clean;
    stopRealtime();
    if (isDefaultModularFirebase()) {
      await init();
      notify();
      return;
    }
    if (clean.syncProvider !== 'none' && clean.syncUrl) {
      try {
        db = await pullFromCloud();
        lastSnapshot = JSON.stringify(db);
        startPolling();
        notify();
      } catch (err) {
        lastSyncError = String((err && err.message) || err || 'Sync error');
        notify();
        throw err;
      }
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

  function getActiveShift() {
    const map = (db && db.shifts) || {};
    const list = Object.keys(map).map(function (id) { return map[id]; });
    return list.find(function (s) { return s && (s.status === 'open' || s.status === 'pending_review'); }) || null;
  }

  function getShiftsList() {
    const map = (db && db.shifts) || {};
    return Object.keys(map)
      .map(function (id) { return map[id]; })
      .sort(function (a, b) { return (b.openedAt || 0) - (a.openedAt || 0); });
  }

  async function openShift(cashierName) {
    const now = Date.now();
    const shift = {
      id: 'shift_' + now,
      cashierName: String(cashierName || 'Кассир').trim(),
      status: 'open',
      openedAt: now,
      closedAt: null,
      confirmedAt: null,
      cashTotal: 0,
      cardTotal: 0,
      clickTotal: 0,
      totalRevenue: 0,
      orderCount: 0
    };
    const nextDb = getDb();
    nextDb.shifts[shift.id] = shift;
    nextDb.missedOrdersCount = 0;
    if (usingModularSdk && fbMod) {
      await fbMod.writeShift(shift);
      await fbMod.setMissedOrdersCount(0);
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else {
      await replaceWholeDb(nextDb);
    }
    return shift;
  }

  async function recordMissedOrder() {
    const nextDb = getDb();
    const nextCount = Number(nextDb.missedOrdersCount || 0) + 1;
    nextDb.missedOrdersCount = nextCount;
    if (usingModularSdk && fbMod) {
      await fbMod.setMissedOrdersCount(nextCount);
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else {
      await saveSection('missedOrdersCount', nextCount);
    }
    return nextCount;
  }

  async function requestCloseShift(shiftId) {
    const nextDb = getDb();
    const s = nextDb.shifts[shiftId];
    if (!s) return;
    const now = Date.now();
    s.status = 'pending_review';
    s.closedAt = now;
    if (usingModularSdk && fbMod) {
      await fbMod.updateShift(shiftId, { status: 'pending_review', closedAt: now });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else {
      await saveSection('shifts', nextDb.shifts);
    }
    if (global.TelegramNotify && global.TelegramNotify.notifyShiftCloseRequest) {
      global.TelegramNotify.notifyShiftCloseRequest(s, nextDb);
    }
  }

  async function confirmCloseShift(shiftId) {
    const nextDb = getDb();
    const s = nextDb.shifts[shiftId];
    if (!s) return;
    const now = Date.now();
    s.status = 'closed';
    s.confirmedAt = now;
    if (usingModularSdk && fbMod) {
      await fbMod.updateShift(shiftId, { status: 'closed', confirmedAt: now });
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else {
      await saveSection('shifts', nextDb.shifts);
    }
  }

  async function toggleTableDisabled(tableNum, disabled) {
    const nextDb = getDb();
    nextDb.disabledTables[String(tableNum)] = Boolean(disabled);
    if (usingModularSdk && fbMod) {
      await fbMod.setTableDisabled(tableNum, disabled);
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else {
      await saveSection('disabledTables', nextDb.disabledTables);
    }
  }

  async function completeOrderWithPayment(orderId, payment) {
    const nextDb = getDb();
    const order = nextDb.orders[orderId];
    if (!order) return;
    const now = Date.now();
    const shift = getActiveShift();
    const payObj = {
      method: payment.method,
      cash: Number(payment.cash || 0),
      card: Number(payment.card || 0),
      click: Number(payment.click || 0),
      shiftId: shift ? shift.id : null
    };
    order.status = 'completed';
    order.updatedAt = now;
    order.payment = payObj;

    if (shift && nextDb.shifts[shift.id]) {
      const sh = nextDb.shifts[shift.id];
      sh.cashTotal = Number(sh.cashTotal || 0) + payObj.cash;
      sh.cardTotal = Number(sh.cardTotal || 0) + payObj.card;
      sh.clickTotal = Number(sh.clickTotal || 0) + payObj.click;
      sh.totalRevenue = Number(sh.totalRevenue || 0) + Number(order.total || 0);
      sh.orderCount = Number(sh.orderCount || 0) + 1;
    }

    if (usingModularSdk && fbMod) {
      await fbMod.writeOrder(order);
      if (shift && nextDb.shifts[shift.id]) {
        const sh = nextDb.shifts[shift.id];
        await fbMod.updateShift(shift.id, {
          cashTotal: sh.cashTotal,
          cardTotal: sh.cardTotal,
          clickTotal: sh.clickTotal,
          totalRevenue: sh.totalRevenue,
          orderCount: sh.orderCount
        });
      }
      db = nextDb;
      lastSnapshot = JSON.stringify(db);
      notify();
    } else {
      await replaceWholeDb(nextDb);
    }
    if (global.TelegramNotify) {
      global.TelegramNotify.notifyStatusChange(order, 'completed', nextDb);
    }
  }

  global.Store = {
    init,
    getDb,
    getSyncInfo,
    subscribe,
    getOrdersList,
    getWaiterCallsList,
    getActiveShift,
    getShiftsList,
    openShift,
    recordMissedOrder,
    requestCloseShift,
    confirmCloseShift,
    toggleTableDisabled,
    completeOrderWithPayment,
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
