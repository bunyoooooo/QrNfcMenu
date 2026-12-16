(function () {
  const MY_ORDERS_KEY = 'rest_my_delivery_orders_v1';
  let myOrderIds = [];
  try {
    myOrderIds = JSON.parse(localStorage.getItem(MY_ORDERS_KEY) || '[]') || [];
  } catch (_) {}

  let selectedGeo = null; // { lat, lng }
  let leafletMap = null;
  let leafletMarker = null;
  let knownReadyIds = new Set();

  const menu = MenuCommon.createMenuController({
    cartKey: 'rest_delivery_cart_v1',
    isDelivery: true,
    onOpenCheckout: openCheckoutModal,
    onRender: renderMyOrders
  });

  function saveMyOrderId(id) {
    if (myOrderIds.indexOf(id) < 0) myOrderIds.unshift(id);
    myOrderIds = myOrderIds.slice(0, 10);
    try { localStorage.setItem(MY_ORDERS_KEY, JSON.stringify(myOrderIds)); } catch (_) {}
  }

  function translateStaticTexts() {
    document.getElementById('modeBadge').textContent = I18n.t('deliveryBadge');
    document.getElementById('heroTitle').textContent = I18n.t('deliveryHeroTitle');
    document.getElementById('heroDesc').textContent = I18n.t('deliveryHeroDesc');
    document.getElementById('modalTitle').textContent = I18n.t('confirmOrderTitle');
    document.getElementById('modalHint').textContent = I18n.t('confirmOrderHint');
    document.getElementById('lblPhone').textContent = I18n.t('phoneLabel');
    document.getElementById('custPhone').placeholder = I18n.t('phonePlaceholder');
    document.getElementById('lblAddress').textContent = I18n.t('addressLabel');
    document.getElementById('custAddress').placeholder = I18n.t('addressPlaceholder');
    document.getElementById('lblComment').textContent = I18n.t('commentLabel');
    document.getElementById('custComment').placeholder = I18n.t('commentPlaceholder');
    document.getElementById('lblGeoTitle').textContent = I18n.t('geoSectionTitle');
    document.getElementById('detectGeoBtn').textContent = '📍 ' + I18n.t('detectGeoBtn');
    document.getElementById('geoSearchInput').placeholder = I18n.t('geoSearchPlaceholder');
    document.getElementById('geoSearchBtn').textContent = I18n.t('geoSearchBtn');
    document.getElementById('geoHintText').textContent = I18n.t('geoHint');
    document.getElementById('submitOrderBtn').textContent = I18n.t('submitOrderBtn');
    updateGeoStatusText();
  }

  async function searchAddressOnMap() {
    const inp = document.getElementById('geoSearchInput');
    const q = (inp.value || '').trim();
    if (!q) return;
    const btn = document.getElementById('geoSearchBtn');
    btn.disabled = true;
    try {
      const res = await fetch(
        'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q),
        { headers: { 'Accept-Language': I18n.getLang() } }
      );
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        const hit = list[0];
        setGeoPoint(Number(hit.lat), Number(hit.lon), true);
        const addrInput = document.getElementById('custAddress');
        if (addrInput && !addrInput.value.trim()) {
          addrInput.value = hit.display_name;
        }
      } else {
        UI.showToast(I18n.t('geoNotFound'), 'error');
      }
    } catch (_) {
      UI.showToast(I18n.t('geoNotFound'), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function updateGeoStatusText() {
    const el = document.getElementById('geoCoordsStatus');
    if (!el) return;
    if (selectedGeo) {
      el.textContent = I18n.t('geoSelected', {
        lat: selectedGeo.lat.toFixed(5),
        lng: selectedGeo.lng.toFixed(5)
      });
      el.className = 'pill pill-success';
    } else {
      el.textContent = I18n.t('geoMissing');
      el.className = 'muted';
    }
  }

  function setGeoPoint(lat, lng, panMap) {
    selectedGeo = { lat: Number(lat), lng: Number(lng) };
    updateGeoStatusText();
    if (leafletMap && typeof L !== 'undefined') {
      if (!leafletMarker) {
        leafletMarker = L.marker([selectedGeo.lat, selectedGeo.lng], { draggable: true }).addTo(leafletMap);
        leafletMarker.on('dragend', function () {
          const p = leafletMarker.getLatLng();
          setGeoPoint(p.lat, p.lng, false);
          reverseGeocode(p.lat, p.lng);
        });
      } else {
        leafletMarker.setLatLng([selectedGeo.lat, selectedGeo.lng]);
      }
      if (panMap) leafletMap.setView([selectedGeo.lat, selectedGeo.lng], 16);
    }
  }

  async function reverseGeocode(lat, lng) {
    const addrInput = document.getElementById('custAddress');
    if (!addrInput) return;
    try {
      const res = await fetch(
        'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + lat + '&lon=' + lng,
        { headers: { 'Accept-Language': I18n.getLang() } }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.display_name && !addrInput.value.trim()) {
        addrInput.value = data.display_name;
      }
    } catch (_) {}
  }

  function initMap() {
    const mapBox = document.getElementById('deliveryMap');
    if (!mapBox || typeof L === 'undefined') {
      if (mapBox) {
        mapBox.innerHTML = '<div style="padding:18px;" class="muted">' + UI.escapeHtml(I18n.t('geoHint')) + '</div>';
      }
      return;
    }
    if (!leafletMap) {
      const startLat = selectedGeo ? selectedGeo.lat : 41.2995;
      const startLng = selectedGeo ? selectedGeo.lng : 69.2401;
      leafletMap = L.map('deliveryMap').setView([startLat, startLng], selectedGeo ? 16 : 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(leafletMap);
      leafletMap.on('click', function (e) {
        setGeoPoint(e.latlng.lat, e.latlng.lng, false);
        reverseGeocode(e.latlng.lat, e.latlng.lng);
      });
      if (selectedGeo) setGeoPoint(selectedGeo.lat, selectedGeo.lng, false);
    }
    setTimeout(function () {
      if (leafletMap) leafletMap.invalidateSize();
    }, 200);
  }

  function openCheckoutModal() {
    const totals = menu.getCartTotals();
    if (!totals.items.length) {
      UI.showToast(I18n.t('errEmptyCart'), 'error');
      return;
    }
    menu.renderReviewList(Store.getDb(), 'checkoutReviewList');
    document.getElementById('checkoutModal').classList.remove('hidden');
    initMap();
  }

  function closeCheckoutModal() {
    document.getElementById('checkoutModal').classList.add('hidden');
  }

  function detectGps() {
    if (!navigator.geolocation) {
      UI.showToast(I18n.t('geoDenied'), 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        setGeoPoint(pos.coords.latitude, pos.coords.longitude, true);
        reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      },
      function () {
        UI.showToast(I18n.t('geoDenied'), 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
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
    const phone = document.getElementById('custPhone').value.trim();
    let address = document.getElementById('custAddress').value.trim();
    const note = document.getElementById('custComment').value.trim();
    if (!phone) {
      UI.showToast(I18n.t('errPhoneRequired'), 'error');
      return;
    }
    if (!address && selectedGeo) {
      address = 'GPS: ' + selectedGeo.lat.toFixed(5) + ', ' + selectedGeo.lng.toFixed(5);
    }
    if (!address) {
      UI.showToast(I18n.t('errAddressRequired'), 'error');
      return;
    }

    const btn = document.getElementById('submitOrderBtn');
    btn.disabled = true;
    try {
      const order = await Store.placeOrder({
        type: 'delivery',
        tableNumber: null,
        items: totals.items.map(function (it) {
          return {
            dishId: it.dish.id,
            name: it.dish.name,
            price: it.dish.price,
            qty: it.qty
          };
        }),
        subtotal: totals.subtotal,
        deliveryFee: totals.delivery,
        total: totals.total,
        customer: {
          phone: phone,
          address: address,
          note: note,
          tgUserId: (window.TelegramNotify && TelegramNotify.initWebApp() && TelegramNotify.initWebApp().id) || null,
          geo: selectedGeo
            ? {
                lat: selectedGeo.lat,
                lng: selectedGeo.lng,
                mapUrl: 'https://www.google.com/maps?q=' + selectedGeo.lat + ',' + selectedGeo.lng
              }
            : null
        }
      });
      saveMyOrderId(order.id);
      menu.clearCart();
      closeCheckoutModal();
      UI.playChime('new');
      UI.showToast(I18n.t('orderSentTitle', { id: order.shortCode }) + ' ' + I18n.t('orderSentDelivery'), 'success');
      renderMyOrders(Store.getDb());
    } catch (err) {
      console.error(err);
      UI.showToast(String(err.message || err), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function renderMyOrders(db) {
    const wrap = document.getElementById('myOrdersWrap');
    if (!wrap) return;
    const allOrders = Store.getOrdersList();
    const mine = allOrders.filter(function (o) {
      return o.type === 'delivery' && myOrderIds.indexOf(o.id) >= 0 && o.status !== 'completed';
    });
    if (!mine.length) {
      wrap.classList.add('hidden');
      wrap.innerHTML = '';
      return;
    }
    const currency = db.settings.currency || 'сум';
    mine.forEach(function (o) {
      if (o.status === 'ready' && !knownReadyIds.has(o.id)) {
        knownReadyIds.add(o.id);
        UI.playChime('ready');
      }
    });
    wrap.classList.remove('hidden');
    wrap.innerHTML =
      '<div class="order-tracker-card">' +
      '<h3 style="margin:0 0 10px;">' + UI.escapeHtml(I18n.t('yourOrders')) + '</h3>' +
      mine.map(function (o) {
        return (
          '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--border);">' +
          '<div><strong>#' + UI.escapeHtml(o.shortCode) + '</strong> · ' +
          UI.escapeHtml(I18n.formatPrice(o.total, currency)) +
          (o.status === 'ready' ? ' <span style="color:var(--success);font-weight:700;">— ' + UI.escapeHtml(I18n.t('deliveryReadyAlert')) + '</span>' : '') +
          '</div>' +
          '<div>' + UI.statusBadge(o.status) + '</div>' +
          '</div>'
        );
      }).join('') +
      '</div>';
  }

  function initSecretPortalGesture() {
    let saladClicks = 0;
    let logoClicks = 0;
    let resetTimer = null;

    function resetGesture() {
      saladClicks = 0;
      logoClicks = 0;
      if (resetTimer) {
        clearTimeout(resetTimer);
        resetTimer = null;
      }
    }

    function bumpTimer() {
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(resetGesture, 12000);
    }

    const catBar = document.getElementById('catBar');
    if (catBar) {
      catBar.addEventListener('click', function (e) {
        const chip = e.target.closest('.cat-chip');
        if (!chip) return;
        const catId = chip.getAttribute('data-cat') || '';
        const text = (chip.textContent || '').toLowerCase();
        const isSalads = catId === 'salads' || text.indexOf('салат') >= 0 || text.indexOf('salat') >= 0;
        if (isSalads) {
          saladClicks = Math.min(2, saladClicks + 1);
          logoClicks = 0;
          bumpTimer();
        } else {
          resetGesture();
        }
      });
    }

    const logo = document.getElementById('brandLogo');
    if (logo) {
      logo.addEventListener('click', function () {
        if (saladClicks >= 2) {
          logoClicks++;
          bumpTimer();
          if (logoClicks >= 2) {
            resetGesture();
            window.location.href = 'portal.html';
          }
        } else {
          resetGesture();
        }
      });
    }
  }

  async function boot() {
    await Store.init();
    UI.renderLangSwitcher('langSwitch', function () {
      translateStaticTexts();
      menu.renderAll();
    });
    translateStaticTexts();
    menu.renderAll();
    initSecretPortalGesture();

    document.getElementById('mobileCartBar').addEventListener('click', openCheckoutModal);
    document.getElementById('closeModalBtn').addEventListener('click', closeCheckoutModal);
    document.getElementById('detectGeoBtn').addEventListener('click', detectGps);
    document.getElementById('geoSearchBtn').addEventListener('click', searchAddressOnMap);
    document.getElementById('geoSearchInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchAddressOnMap();
      }
    });
    document.getElementById('checkoutForm').addEventListener('submit', handleOrderSubmit);

    Store.subscribe(function () {
      menu.renderAll();
      const modal = document.getElementById('checkoutModal');
      if (modal && !modal.classList.contains('hidden')) {
        menu.renderReviewList(Store.getDb(), 'checkoutReviewList');
      }
    });
  }

  boot();
})();
