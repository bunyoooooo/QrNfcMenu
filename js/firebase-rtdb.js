import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getDatabase,
  ref,
  onValue,
  set,
  update,
  get
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

export const firebaseConfig = {
  apiKey: "AIzaSyCa5mX_o6KJGfjfUP76mJL4CVul9AVg_Ow",
  authDomain: "qr-menu-os.firebaseapp.com",
  databaseURL: "https://qr-menu-os-default-rtdb.firebaseio.com",
  projectId: "qr-menu-os",
  storageBucket: "qr-menu-os.firebasestorage.app",
  messagingSenderId: "516559639203",
  appId: "1:516559639203:web:78d1e4c87faa027b6d2516",
  measurementId: "G-ZPHT7Z2TKG"
};

let rtdb = null;
let unsubs = [];

function ensureDb() {
  if (!rtdb) {
    const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    rtdb = getDatabase(app);
  }
  return rtdb;
}

export function stopSubscriptions() {
  unsubs.forEach(function (u) {
    try { if (typeof u === 'function') u(); } catch (_) {}
  });
  unsubs = [];
}

export function subscribeRealtime(onSectionUpdate, onError) {
  const db = ensureDb();
  stopSubscriptions();

  // Real-time onValue subscription on /orders (instant updates on Cashier & Table pages)
  unsubs.push(
    onValue(
      ref(db, '/orders'),
      function (snap) {
        onSectionUpdate('orders', snap.val() || {});
      },
      function (err) {
        if (onError) onError(err);
      }
    )
  );

  // Real-time onValue subscriptions for waiter calls, dishes, categories, settings, shifts, disabledTables, missedOrdersCount
  ['waiterCalls', 'dishes', 'categories', 'settings', 'shifts', 'disabledTables', 'missedOrdersCount'].forEach(function (section) {
    unsubs.push(
      onValue(
        ref(db, '/' + section),
        function (snap) {
          if (snap.exists()) {
            onSectionUpdate(section, snap.val());
          }
        },
        function (err) {
          if (onError) onError(err);
        }
      )
    );
  });
}

export async function getDishes() {
  const snap = await get(ref(ensureDb(), '/dishes'));
  return snap.exists() ? snap.val() : null;
}

export async function writeOrder(order) {
  await set(ref(ensureDb(), '/orders/' + order.id), order);
}

export async function updateOrderStatus(orderId, status, updatedAt) {
  await update(ref(ensureDb(), '/orders/' + orderId), {
    status: status,
    updatedAt: updatedAt
  });
}

export async function patchDishStock(idx, stock, available) {
  await update(ref(ensureDb(), '/dishes/' + idx), {
    stock: stock,
    available: available
  });
}

export async function writeWaiterCall(call) {
  await set(ref(ensureDb(), '/waiterCalls/' + call.id), call);
}

export async function dismissWaiterCall(callId, updatedAt) {
  await update(ref(ensureDb(), '/waiterCalls/' + callId), {
    status: 'done',
    updatedAt: updatedAt
  });
}

export async function writeSection(section, value) {
  await set(ref(ensureDb(), '/' + section), value);
}

export async function writeWholeDb(wholeDb) {
  await set(ref(ensureDb(), '/'), wholeDb);
}

export async function writeShift(shift) {
  await set(ref(ensureDb(), '/shifts/' + shift.id), shift);
}

export async function updateShift(shiftId, patch) {
  await update(ref(ensureDb(), '/shifts/' + shiftId), patch);
}

export async function setTableDisabled(tableNum, disabled) {
  await set(ref(ensureDb(), '/disabledTables/' + String(tableNum)), Boolean(disabled));
}

export async function setMissedOrdersCount(count) {
  await set(ref(ensureDb(), '/missedOrdersCount'), Number(count || 0));
}
