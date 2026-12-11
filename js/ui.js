(function (global) {
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function applyThemeAndBrand(settings) {
    if (!settings) return;
    const theme = settings.theme || 'warm';
    document.documentElement.setAttribute('data-theme', theme);
    if (settings.accentColor) {
      document.documentElement.style.setProperty('--accent', settings.accentColor);
      document.documentElement.style.setProperty('--accent-soft', hexToRgba(settings.accentColor, 0.13));
    }
    const logoEl = document.getElementById('brandLogo');
    if (logoEl && settings.logo) logoEl.src = settings.logo;
    const isLockup = settings.logo && settings.logo.indexOf('brand-logo.png') >= 0;
    const nameEl = document.getElementById('brandName');
    if (nameEl) {
      nameEl.textContent = I18n.loc(settings.restaurantName);
      if (nameEl.classList.contains('brand-title')) {
        nameEl.classList.toggle('hidden', isLockup);
      }
    }
    const tagEl = document.getElementById('brandTag');
    if (tagEl) {
      tagEl.textContent = I18n.loc(settings.tagline);
      tagEl.classList.toggle('hidden', isLockup);
    }
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return 'rgba(200, 90, 50, 0.12)';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function showToast(msg, type) {
    let wrap = document.getElementById('toastWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toastWrap';
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3600);
  }

  function renderLangSwitcher(containerId, onChange) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const cur = I18n.getLang();
    el.innerHTML =
      '<div class="lang-switch">' +
      '<button type="button" class="lang-btn ' + (cur === 'ru' ? 'active' : '') + '" data-lang="ru">RU</button>' +
      '<button type="button" class="lang-btn ' + (cur === 'uz' ? 'active' : '') + '" data-lang="uz">UZ</button>' +
      '</div>';
    el.querySelectorAll('.lang-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        I18n.setLang(btn.getAttribute('data-lang'));
        renderLangSwitcher(containerId, onChange);
        if (onChange) onChange();
      });
    });
  }

  function playChime(kind) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = kind === 'ready' ? [587.33, 783.99, 1046.5] : [523.25, 659.25];
      notes.forEach(function (freq, idx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.12;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.36);
      });
    } catch (_) {}
  }

  function formatTime(ts) {
    if (!ts) return '';
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function statusBadge(status) {
    if (status === 'new') return '<span class="pill pill-info">' + escapeHtml(I18n.t('statusNew')) + '</span>';
    if (status === 'kitchen') return '<span class="pill pill-warning">' + escapeHtml(I18n.t('statusKitchen')) + '</span>';
    if (status === 'ready') return '<span class="pill pill-success">' + escapeHtml(I18n.t('statusReady')) + '</span>';
    return '<span class="pill">' + escapeHtml(I18n.t('statusCompleted')) + '</span>';
  }

  global.UI = {
    escapeHtml,
    applyThemeAndBrand,
    showToast,
    renderLangSwitcher,
    playChime,
    formatTime,
    statusBadge
  };
})(window);
