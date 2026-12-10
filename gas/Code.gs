// Вставьте этот код в Google Apps Script (script.google.com),
// привязанный к пустой Google Таблице, и опубликуйте как Веб-приложение
// (Выполнять как: Я, У кого есть доступ: Все).

function getDb_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  var val = sheet.getRange('A1').getValue();
  if (!val) return null;
  try { return JSON.parse(val); } catch (e) { return null; }
}

function saveDb_(db) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  sheet.getRange('A1').setValue(JSON.stringify(db));
}

function doGet(e) {
  var db = getDb_();
  return ContentService
    .createTextOutput(JSON.stringify(db || {}))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var body = JSON.parse(e.postData.contents);
    var action = body.action;
    var payload = body.payload;
    var db = getDb_() || { settings: {}, categories: [], dishes: [], orders: {} };

    if (action === 'saveDb') {
      db = payload;
    } else if (action === 'placeOrder') {
      db.orders = db.orders || {};
      db.orders[payload.order.id] = payload.order;
      if (payload.dishes) db.dishes = payload.dishes;
    } else if (action === 'updateStatus') {
      if (db.orders && db.orders[payload.orderId]) {
        db.orders[payload.orderId].status = payload.status;
        db.orders[payload.orderId].updatedAt = payload.updatedAt;
      }
    }
    saveDb_(db);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, updatedAt: Date.now() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
