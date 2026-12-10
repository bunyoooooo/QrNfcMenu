(function (global) {
  const LANG_KEY = 'rest_lang_v1';

  const dict = {
    ru: {
      deliveryBadge: 'Доставка на дом',
      deliveryHeroTitle: 'Заказ с доставкой до двери',
      deliveryHeroDesc: 'Выберите блюда, проверьте корзину и укажите точку на карте.',
      tableBadge: 'Столик №{num}',
      tableHeroTitle: 'Меню для вашего столика',
      tableHeroDesc: 'Нажмите «Заказать» (повторно — чтобы увеличить количество) и отправьте заказ на кухню.',
      pickTablePrompt: 'Отсканируйте QR/NFC на столике или выберите номер столика:',
      pickTableLabel: 'Номер столика',
      openTableBtn: 'Открыть меню столика',
      allCategories: 'Все блюда',
      searchPlaceholder: 'Поиск по меню...',
      orderBtn: 'Заказать',
      outOfStock: 'Нет в наличии',
      leftCount: 'Осталось: {n}',
      cartTitle: 'Корзина',
      cartEmpty: 'Корзина пока пуста. Выберите блюда из меню.',
      subtotal: 'Сумма блюд',
      deliveryFee: 'Доставка',
      freeDelivery: 'Бесплатно',
      total: 'Итого',
      checkoutBtn: 'Оформить заказ',
      confirmOrderTitle: 'Подтверждение заказа',
      confirmOrderHint: 'Проверьте состав заказа, при необходимости уберите лишнее, укажите телефон и геолокацию.',
      phoneLabel: 'Номер телефона *',
      phonePlaceholder: '+998 90 123 45 67',
      addressLabel: 'Адрес доставки (улица, дом, кв.) *',
      addressPlaceholder: 'ул. Амира Темура, д. 15, кв. 8',
      commentLabel: 'Комментарий к заказу',
      commentPlaceholder: 'Домофон, этаж, пожелания к блюдам...',
      geoSectionTitle: 'Геолокация на карте',
      detectGeoBtn: 'Определить мою геолокацию (GPS)',
      geoHint: 'Нажмите кнопку GPS или кликните по карте, чтобы поставить точную метку.',
      geoSelected: 'Координаты выбраны: {lat}, {lng}',
      geoMissing: 'Точка на карте ещё не выбрана (рекомендуем указать для точной доставки).',
      geoDenied: 'Не удалось получить GPS-геолокацию. Вы можете поставить точку на карте вручную.',
      submitOrderBtn: 'Подтвердить и отправить',
      orderSentTitle: 'Заказ #{id} отправлен!',
      orderSentDelivery: 'Кассир получил ваш заказ, адрес и геолокацию.',
      orderSentTable: 'Заказ для столика №{num} передан кассиру.',
      yourOrders: 'Ваши текущие заказы',
      statusNew: 'Принят (ждёт кассира)',
      statusKitchen: 'Готовится на кухне',
      statusReady: 'Готов!',
      statusCompleted: 'Выдан',
      tableReadyAlertTitle: 'Ваш заказ готов и ждёт, чтобы вы его забрали!',
      tableReadyAlertSub: 'Столик №{num} · Заказ #{id}',
      deliveryReadyAlert: 'Ваш заказ готов и передаётся в доставку!',
      ackBtn: 'Понятно',
      addMoreHint: 'Хотите дозаказать? Просто выберите блюда ниже.',
      removeItem: 'Убрать',
      errPhoneRequired: 'Укажите номер телефона.',
      errAddressRequired: 'Укажите адрес доставки.',
      errEmptyCart: 'Добавьте хотя бы одно блюдо.',
      errStockExceeded: 'Больше нет в наличии (доступно: {n}).',

      // Cashier
      cashierActive: 'Активные',
      cashierTables: 'Столики',
      cashierDelivery: 'Доставка',
      cashierCompleted: 'Выданные',
      cashierEmpty: 'Заказов в этой категории пока нет.',
      sendToKitchen: 'Передать на кухню',
      markReady: 'Заказ готов',
      markCompleted: 'Выдан / Завершить',
      printTicket: 'Чек',
      soundOn: 'Звук: ВКЛ',
      soundOff: 'Звук: ВЫКЛ',
      openMap: 'Открыть на карте',
      phone: 'Телефон',
      address: 'Адрес',
      coordinates: 'Координаты',
      note: 'Комментарий',
      newOrderToast: 'Поступил новый заказ #{id}!',

      // Admin
      adminTitle: 'Панель администратора',
      adminLockTitle: 'Вход для администратора',
      adminLockSub: 'Введите пароль администратора (по умолчанию: admin1234).',
      passwordLabel: 'Пароль',
      loginBtn: 'Войти',
      wrongPassword: 'Неверный пароль.',
      logoutBtn: 'Выйти',
      tabDishes: 'Блюда',
      tabCategories: 'Классы / Категории',
      tabAppearance: 'Вид сайта и логотип',
      tabCashier: 'Страница кассира',
      tabLinks: 'Ссылки и QR / NFC',
      tabSecurityAndData: 'Пароль и данные (data/)',
      addDish: 'Добавить блюдо',
      editDish: 'Редактировать блюдо',
      saveBtn: 'Сохранить',
      cancelBtn: 'Отмена',
      deleteBtn: 'Удалить',
      savedToast: 'Сохранено!',
      syncLocalNote: 'Режим: локальный + data/db.json (для работы с разных телефонов подключите бесплатную синхронизацию во вкладке «Пароль и данные»).',
      syncCloudActive: 'Облачная синхронизация активна ({provider})',
      syncServerActive: 'Сервер data/db.json активен'
    },
    uz: {
      deliveryBadge: 'Uyga yetkazib berish',
      deliveryHeroTitle: 'Eshikgacha yetkazib berish',
      deliveryHeroDesc: 'Taomlarni tanlang, savatni tekshiring va xaritada manzilni belgilang.',
      tableBadge: '{num}-stol',
      tableHeroTitle: 'Stolingiz uchun menyu',
      tableHeroDesc: '«Buyurtma» tugmasini bosing (sonini oshirish uchun yana bosing) va oshxonaga yuboring.',
      pickTablePrompt: 'Stoldagi QR/NFC kodni skanerlang yoki stol raqamini tanlang:',
      pickTableLabel: 'Stol raqami',
      openTableBtn: 'Stol menyusini ochish',
      allCategories: 'Barcha taomlar',
      searchPlaceholder: 'Menyudan qidirish...',
      orderBtn: 'Buyurtma',
      outOfStock: 'Tugagan',
      leftCount: 'Qoldi: {n}',
      cartTitle: 'Savat',
      cartEmpty: 'Savat bo‘sh. Menyudan taom tanlang.',
      subtotal: 'Taomlar summasi',
      deliveryFee: 'Yetkazib berish',
      freeDelivery: 'Bepul',
      total: 'Jami',
      checkoutBtn: 'Buyurtma berish',
      confirmOrderTitle: 'Buyurtmani tasdiqlash',
      confirmOrderHint: 'Buyurtmani tekshiring, ortiqchasini olib tashlang, telefon va geolokatsiyani kiriting.',
      phoneLabel: 'Telefon raqam *',
      phonePlaceholder: '+998 90 123 45 67',
      addressLabel: 'Yetkazish manzili (ko‘cha, uy, xonadon) *',
      addressPlaceholder: 'Amir Temur ko‘chasi, 15-uy, 8-xonadon',
      commentLabel: 'Buyurtmaga izoh',
      commentPlaceholder: 'Domofon, qavat, taom bo‘yicha istaklar...',
      geoSectionTitle: 'Xaritadagi geolokatsiya',
      detectGeoBtn: 'Geolokatsiyani aniqlash (GPS)',
      geoHint: 'GPS tugmasini bosing yoki xaritadan aniq nuqtani tanlang.',
      geoSelected: 'Koordinatalar tanlandi: {lat}, {lng}',
      geoMissing: 'Xaritada nuqta tanlanmagan (aniq yetkazish uchun belgilash tavsiya etiladi).',
      geoDenied: 'GPS aniqlanmadi. Nuqtani xaritada qo‘lda belgilashingiz mumkin.',
      submitOrderBtn: 'Tasdiqlash va yuborish',
      orderSentTitle: 'Buyurtma #{id} yuborildi!',
      orderSentDelivery: 'Kassir buyurtmangiz, manzil va geolokatsiyani oldi.',
      orderSentTable: '{num}-stol buyurtmasi kassirga yuborildi.',
      yourOrders: 'Joriy buyurtmalaringiz',
      statusNew: 'Qabul qilindi (kassir kutilmoqda)',
      statusKitchen: 'Oshxonada tayyorlanmoqda',
      statusReady: 'Tayyor!',
      statusCompleted: 'Topshirildi',
      tableReadyAlertTitle: 'Buyurtmangiz tayyor, olib ketishingiz mumkin!',
      tableReadyAlertSub: '{num}-stol · Buyurtma #{id}',
      deliveryReadyAlert: 'Buyurtmangiz tayyor va yetkazib berishga chiqarilmoqda!',
      ackBtn: 'Tushunarli',
      addMoreHint: 'Yana qo‘shimcha buyurtma bermoqchimisiz? Quyidan tanlang.',
      removeItem: 'O‘chirish',
      errPhoneRequired: 'Telefon raqamingizni kiriting.',
      errAddressRequired: 'Yetkazish manzilini kiriting.',
      errEmptyCart: 'Kamida bitta taom tanlang.',
      errStockExceeded: 'Boshqa qolmagan (mavjud: {n}).',

      // Cashier
      cashierActive: 'Faol',
      cashierTables: 'Stollar',
      cashierDelivery: 'Yetkazish',
      cashierCompleted: 'Topshirilgan',
      cashierEmpty: 'Bu bo‘limda hozircha buyurtma yo‘q.',
      sendToKitchen: 'Oshxonaga yuborish',
      markReady: 'Buyurtma tayyor',
      markCompleted: 'Topshirildi / Yakunlash',
      printTicket: 'Chek',
      soundOn: 'Ovoz: YONIQ',
      soundOff: 'Ovoz: O‘CHIQ',
      openMap: 'Xaritada ochish',
      phone: 'Telefon',
      address: 'Manzil',
      coordinates: 'Koordinatalar',
      note: 'Izoh',
      newOrderToast: 'Yangi buyurtma #{id} keldi!',

      // Admin
      adminTitle: 'Admin boshqaruv paneli',
      adminLockTitle: 'Admin kirishi',
      adminLockSub: 'Admin parolini kiriting (standart: admin1234).',
      passwordLabel: 'Parol',
      loginBtn: 'Kirish',
      wrongPassword: 'Parol noto‘g‘ri.',
      logoutBtn: 'Chiqish',
      tabDishes: 'Taomlar',
      tabCategories: 'Kategoriyalar / Klasslar',
      tabAppearance: 'Sayt dizayni va logo',
      tabCashier: 'Kassir sahifasi',
      tabLinks: 'Havolalar va QR / NFC',
      tabSecurityAndData: 'Parol va ma’lumotlar (data/)',
      addDish: 'Taom qo‘shish',
      editDish: 'Taomni tahrirlash',
      saveBtn: 'Saqlash',
      cancelBtn: 'Bekor qilish',
      deleteBtn: 'O‘chirish',
      savedToast: 'Saqlandi!',
      syncLocalNote: 'Rejim: lokal + data/db.json (turli telefonlardan ishlashi uchun «Parol va ma’lumotlar» bo‘limida bepul sinxronizatsiyani ulang).',
      syncCloudActive: 'Bulutli sinxronizatsiya faol ({provider})',
      syncServerActive: 'data/db.json serveri faol'
    }
  };

  function getLang() {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === 'uz' ? 'uz' : 'ru';
  }

  function setLang(lang) {
    const next = lang === 'uz' ? 'uz' : 'ru';
    localStorage.setItem(LANG_KEY, next);
    return next;
  }

  function t(key, params) {
    const lang = getLang();
    let str = (dict[lang] && dict[lang][key]) || dict.ru[key] || key;
    if (params) {
      Object.keys(params).forEach(function (k) {
        str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), String(params[k]));
      });
    }
    return str;
  }

  function loc(val) {
    if (!val) return '';
    if (typeof val === 'string') return val;
    const lang = getLang();
    return val[lang] || val.ru || val.uz || '';
  }

  function formatPrice(amount, currency) {
    const n = Number(amount) || 0;
    return n.toLocaleString('ru-RU') + ' ' + (currency || 'сум');
  }

  global.I18n = { getLang, setLang, t, loc, formatPrice };
})(window);
