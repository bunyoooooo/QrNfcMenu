(function (global) {
  function createMenuController(options) {
    const cartKey = options.cartKey || 'rest_cart_v1';
    let cart = {};
    try {
      const saved = localStorage.getItem(cartKey);
      if (saved) cart = JSON.parse(saved) || {};
    } catch (_) {}

    let activeCat = 'all';
    let searchQuery = '';

    function persistCart() {
      try { localStorage.setItem(cartKey, JSON.stringify(cart)); } catch (_) {}
    }

    function getDish(db, dishId) {
      return db.dishes.find(function (d) { return d.id === dishId; });
    }

    function getMaxStock(dish) {
      if (!dish || dish.available === false) return 0;
      if (dish.unlimited === true || dish.stock === null || typeof dish.stock !== 'number') return 999999;
      return Math.max(0, dish.stock);
    }

    function addOne(db, dishId) {
      const dish = getDish(db, dishId);
      const max = getMaxStock(dish);
      const cur = cart[dishId] || 0;
      if (max <= 0) {
        UI.showToast(I18n.t('outOfStock'), 'error');
        return;
      }
      if (cur >= max) {
        UI.showToast(I18n.t('errStockExceeded', { n: max }), 'error');
        return;
      }
      cart[dishId] = cur + 1;
      persistCart();
      renderAll();
    }

    function setQty(db, dishId, qty) {
      const dish = getDish(db, dishId);
      const max = getMaxStock(dish);
      if (qty <= 0 || max <= 0) {
        delete cart[dishId];
      } else {
        cart[dishId] = Math.min(qty, max);
      }
      persistCart();
      renderAll();
    }

    function clearCart() {
      cart = {};
      persistCart();
      renderAll();
    }

    function getCartItems(db) {
      const list = [];
      Object.keys(cart).forEach(function (dishId) {
        const qty = cart[dishId];
        const dish = getDish(db, dishId);
        if (dish && qty > 0 && getMaxStock(dish) > 0) {
          const validQty = Math.min(qty, getMaxStock(dish));
          list.push({ dish: dish, qty: validQty, lineTotal: dish.price * validQty });
        }
      });
      return list;
    }

    function getCartTotals(db, includeDelivery) {
      const items = getCartItems(db);
      const subtotal = items.reduce(function (sum, it) { return sum + it.lineTotal; }, 0);
      let delivery = 0;
      if (includeDelivery && subtotal > 0) {
        const fee = Number(db.settings.deliveryFee || 0);
        const freeFrom = Number(db.settings.freeDeliveryFrom || 0);
        delivery = freeFrom > 0 && subtotal >= freeFrom ? 0 : fee;
      }
      return {
        items: items,
        count: items.reduce(function (s, it) { return s + it.qty; }, 0),
        subtotal: subtotal,
        delivery: delivery,
        total: subtotal + delivery
      };
    }

    function renderCategories(db) {
      const bar = document.getElementById('catBar');
      if (!bar) return;
      const cats = db.categories.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      let html =
        '<button type="button" class="cat-chip ' + (activeCat === 'all' ? 'active' : '') + '" data-cat="all">' +
        UI.escapeHtml(I18n.t('allCategories')) +
        '</button>';
      cats.forEach(function (c) {
        html +=
          '<button type="button" class="cat-chip ' + (activeCat === c.id ? 'active' : '') + '" data-cat="' + UI.escapeHtml(c.id) + '">' +
          UI.escapeHtml(I18n.loc(c.name)) +
          '</button>';
      });
      bar.innerHTML = html;
      bar.querySelectorAll('.cat-chip').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeCat = btn.getAttribute('data-cat');
          renderAll();
        });
      });
    }

    function renderDishes(db) {
      const grid = document.getElementById('dishGrid');
      if (!grid) return;
      const catMap = {};
      db.categories.forEach(function (c) { catMap[c.id] = I18n.loc(c.name); });
      const q = searchQuery.trim().toLowerCase();
      const currency = db.settings.currency || 'сум';

      const filtered = db.dishes.filter(function (d) {
        if (activeCat !== 'all' && d.categoryId !== activeCat) return false;
        if (!q) return true;
        const n = (I18n.loc(d.name) + ' ' + I18n.loc(d.description)).toLowerCase();
        return n.indexOf(q) >= 0;
      });

      if (!filtered.length) {
        grid.innerHTML = '<div class="panel-card muted">' + UI.escapeHtml(I18n.t('cartEmpty')) + '</div>';
        return;
      }

      grid.innerHTML = filtered.map(function (d) {
        const max = getMaxStock(d);
        const qty = Math.min(cart[d.id] || 0, max);
        const unavail = max <= 0;
        const isUnlim = d.unlimited === true || d.stock === null || typeof d.stock !== 'number';
        const stockText = unavail
          ? I18n.t('outOfStock')
          : (!isUnlim && d.stock <= 10 ? I18n.t('leftCount', { n: d.stock }) : '');

        let actionHtml = '';
        if (unavail) {
          actionHtml = '<button type="button" class="btn btn-secondary btn-sm" disabled>' + UI.escapeHtml(I18n.t('outOfStock')) + '</button>';
        } else if (qty === 0) {
          actionHtml =
            '<button type="button" class="btn btn-primary btn-sm" data-add="' + UI.escapeHtml(d.id) + '">' +
            '+ ' + UI.escapeHtml(I18n.t('orderBtn')) +
            '</button>';
        } else {
          actionHtml =
            '<div class="qty-control">' +
            '<button type="button" class="btn btn-secondary btn-icon" data-dec="' + UI.escapeHtml(d.id) + '">−</button>' +
            '<span class="qty-num">' + qty + '</span>' +
            '<button type="button" class="btn btn-primary btn-icon" data-inc="' + UI.escapeHtml(d.id) + '">+</button>' +
            '</div>';
        }

        return (
          '<article class="dish-card ' + (unavail ? 'unavailable' : '') + '">' +
          '<div class="dish-img-wrap">' +
          '<img class="dish-img" src="' + UI.escapeHtml(d.image || 'assets/logo.svg') + '" alt="' + UI.escapeHtml(I18n.loc(d.name)) + '" loading="lazy" />' +
          (stockText ? '<span class="dish-stock-badge">' + UI.escapeHtml(stockText) + '</span>' : '') +
          '</div>' +
          '<div class="dish-body">' +
          '<div class="dish-cat">' + UI.escapeHtml(catMap[d.categoryId] || '') + '</div>' +
          '<h3 class="dish-title">' + UI.escapeHtml(I18n.loc(d.name)) + '</h3>' +
          '<p class="dish-desc">' + UI.escapeHtml(I18n.loc(d.description)) + '</p>' +
          '<div class="dish-footer">' +
          '<span class="dish-price">' + UI.escapeHtml(I18n.formatPrice(d.price, currency)) + '</span>' +
          actionHtml +
          '</div></div></article>'
        );
      }).join('');

      grid.querySelectorAll('[data-add], [data-inc]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          addOne(db, btn.getAttribute('data-add') || btn.getAttribute('data-inc'));
        });
      });
      grid.querySelectorAll('[data-dec]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const id = btn.getAttribute('data-dec');
          setQty(db, id, (cart[id] || 0) - 1);
        });
      });
    }

    function renderCartPanel(db) {
      const totals = getCartTotals(db, options.isDelivery);
      const currency = db.settings.currency || 'сум';

      const panel = document.getElementById('cartPanel');
      if (panel) {
        let itemsHtml = '';
        if (!totals.items.length) {
          itemsHtml = '<p class="muted" style="margin:6px 0;">' + UI.escapeHtml(I18n.t('cartEmpty')) + '</p>';
        } else {
          itemsHtml = totals.items.map(function (it) {
            return (
              '<div class="cart-item">' +
              '<div class="cart-item-info">' +
              '<div class="cart-item-name">' + UI.escapeHtml(I18n.loc(it.dish.name)) + '</div>' +
              '<div class="cart-item-sub">' + UI.escapeHtml(I18n.formatPrice(it.lineTotal, currency)) + '</div>' +
              '</div>' +
              '<div class="qty-control">' +
              '<button type="button" class="btn btn-secondary btn-icon" data-cdec="' + UI.escapeHtml(it.dish.id) + '">−</button>' +
              '<span class="qty-num">' + it.qty + '</span>' +
              '<button type="button" class="btn btn-primary btn-icon" data-cinc="' + UI.escapeHtml(it.dish.id) + '">+</button>' +
              '</div></div>'
            );
          }).join('');
        }

        const deliveryRow = options.isDelivery
          ? '<div class="cart-row"><span>' + UI.escapeHtml(I18n.t('deliveryFee')) + '</span><span>' +
            (totals.delivery === 0 ? UI.escapeHtml(I18n.t('freeDelivery')) : UI.escapeHtml(I18n.formatPrice(totals.delivery, currency))) +
            '</span></div>'
          : '';

        panel.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
          '<h3 style="margin:0;">' + UI.escapeHtml(I18n.t('cartTitle')) + '</h3>' +
          '<span class="pill pill-accent">' + totals.count + '</span>' +
          '</div>' +
          '<div class="cart-items">' + itemsHtml + '</div>' +
          (totals.items.length
            ? '<div class="cart-summary">' +
              '<div class="cart-row"><span>' + UI.escapeHtml(I18n.t('subtotal')) + '</span><span>' + UI.escapeHtml(I18n.formatPrice(totals.subtotal, currency)) + '</span></div>' +
              deliveryRow +
              '<div class="cart-row total"><span>' + UI.escapeHtml(I18n.t('total')) + '</span><span>' + UI.escapeHtml(I18n.formatPrice(totals.total, currency)) + '</span></div>' +
              '</div>' +
              '<button type="button" class="btn btn-primary" id="desktopCheckoutBtn">' + UI.escapeHtml(I18n.t('checkoutBtn')) + '</button>'
            : '');

        panel.querySelectorAll('[data-cinc]').forEach(function (b) {
          b.addEventListener('click', function () { addOne(db, b.getAttribute('data-cinc')); });
        });
        panel.querySelectorAll('[data-cdec]').forEach(function (b) {
          b.addEventListener('click', function () {
            const id = b.getAttribute('data-cdec');
            setQty(db, id, (cart[id] || 0) - 1);
          });
        });
        const checkoutBtn = document.getElementById('desktopCheckoutBtn');
        if (checkoutBtn && options.onOpenCheckout) {
          checkoutBtn.addEventListener('click', options.onOpenCheckout);
        }
      }

      const mobBar = document.getElementById('mobileCartBar');
      if (mobBar) {
        if (totals.count > 0) {
          mobBar.classList.remove('hidden');
          mobBar.innerHTML =
            '<span>' + UI.escapeHtml(I18n.t('cartTitle')) + ' (' + totals.count + ')</span>' +
            '<span>' + UI.escapeHtml(I18n.formatPrice(totals.total, currency)) + ' · ' + UI.escapeHtml(I18n.t('checkoutBtn')) + ' →</span>';
        } else {
          mobBar.classList.add('hidden');
        }
      }
    }

    function renderReviewList(db, containerId) {
      const el = document.getElementById(containerId);
      if (!el) return;
      const totals = getCartTotals(db, options.isDelivery);
      const currency = db.settings.currency || 'сум';
      if (!totals.items.length) {
        el.innerHTML = '<p class="muted">' + UI.escapeHtml(I18n.t('cartEmpty')) + '</p>';
        return totals;
      }
      el.innerHTML =
        totals.items.map(function (it) {
          return (
            '<div class="cart-item">' +
            '<div class="cart-item-info">' +
            '<div class="cart-item-name">' + UI.escapeHtml(I18n.loc(it.dish.name)) + '</div>' +
            '<div class="cart-item-sub">' + UI.escapeHtml(I18n.formatPrice(it.dish.price, currency)) + ' × ' + it.qty + ' = ' + UI.escapeHtml(I18n.formatPrice(it.lineTotal, currency)) + '</div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:6px;">' +
            '<div class="qty-control">' +
            '<button type="button" class="btn btn-secondary btn-icon" data-rdec="' + UI.escapeHtml(it.dish.id) + '">−</button>' +
            '<span class="qty-num">' + it.qty + '</span>' +
            '<button type="button" class="btn btn-primary btn-icon" data-rinc="' + UI.escapeHtml(it.dish.id) + '">+</button>' +
            '</div>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-rdel="' + UI.escapeHtml(it.dish.id) + '">' + UI.escapeHtml(I18n.t('removeItem')) + '</button>' +
            '</div></div>'
          );
        }).join('') +
        '<div class="cart-summary">' +
        (options.isDelivery
          ? '<div class="cart-row"><span>' + UI.escapeHtml(I18n.t('deliveryFee')) + '</span><span>' +
            (totals.delivery === 0 ? UI.escapeHtml(I18n.t('freeDelivery')) : UI.escapeHtml(I18n.formatPrice(totals.delivery, currency))) + '</span></div>'
          : '') +
        '<div class="cart-row total"><span>' + UI.escapeHtml(I18n.t('total')) + '</span><span>' + UI.escapeHtml(I18n.formatPrice(totals.total, currency)) + '</span></div>' +
        '</div>';

      el.querySelectorAll('[data-rinc]').forEach(function (b) {
        b.addEventListener('click', function () {
          addOne(db, b.getAttribute('data-rinc'));
          renderReviewList(Store.getDb(), containerId);
        });
      });
      el.querySelectorAll('[data-rdec]').forEach(function (b) {
        b.addEventListener('click', function () {
          const id = b.getAttribute('data-rdec');
          setQty(db, id, (cart[id] || 0) - 1);
          renderReviewList(Store.getDb(), containerId);
        });
      });
      el.querySelectorAll('[data-rdel]').forEach(function (b) {
        b.addEventListener('click', function () {
          setQty(db, b.getAttribute('data-rdel'), 0);
          renderReviewList(Store.getDb(), containerId);
        });
      });
      return totals;
    }

    function bindSearch() {
      const inp = document.getElementById('searchInput');
      if (!inp) return;
      inp.placeholder = I18n.t('searchPlaceholder');
      inp.oninput = function () {
        searchQuery = inp.value || '';
        renderDishes(Store.getDb());
      };
    }

    function renderAll() {
      const db = Store.getDb();
      if (activeCat !== 'all' && !db.categories.some(function (c) { return c.id === activeCat; })) {
        activeCat = 'all';
      }
      UI.applyThemeAndBrand(db.settings);
      bindSearch();
      renderCategories(db);
      renderDishes(db);
      renderCartPanel(db);
      if (options.onRender) options.onRender(db);
    }

    return {
      renderAll,
      renderReviewList,
      getCartTotals: function () { return getCartTotals(Store.getDb(), options.isDelivery); },
      clearCart
    };
  }

  global.MenuCommon = { createMenuController: createMenuController };
})(window);
