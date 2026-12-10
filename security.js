(function () {
  'use strict';

  // منع قائمة الزر الأيمن بالكامل
  document.addEventListener(
    'contextmenu',
    function (e) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    },
    true
  );

  // منع اختصارات أدوات المطور وعرض المصدر وحفظ الصفحة
  document.addEventListener(
    'keydown',
    function (e) {
      var key = (e.key || '').toUpperCase();
      var ctrlOrMeta = e.ctrlKey || e.metaKey;

      if (key === 'F12') {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      if (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C' || key === 'K')) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      if (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C' || key === 'U')) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      if (ctrlOrMeta && (key === 'U' || key === 'S')) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    },
    true
  );

  // منع السحب على العناصر غير الإدخالية
  document.addEventListener(
    'dragstart',
    function (e) {
      e.preventDefault();
      return false;
    },
    true
  );

  // ردع فتح أدوات الفحص في النوافذ المستقلة على سطح المكتب فقط (دون التأثير على الموبايل أو الإطارات المضمنة)
  var overlayEl = null;

  function ensureShieldOverlay() {
    if (overlayEl) {
      return overlayEl;
    }
    overlayEl = document.createElement('div');
    overlayEl.id = 'inspect-shield-overlay';
    overlayEl.style.cssText =
      'position:fixed;inset:0;z-index:999999;background:#5E000B;color:#FFF9EF;display:none;align-items:center;justify-content:center;text-align:center;padding:24px;font-family:inherit;';
    var box = document.createElement('div');
    box.style.cssText = 'max-width:440px;';
    var title = document.createElement('h2');
    title.style.cssText = 'margin:0 0 10px;color:#FFA800;font-size:1.35rem;';
    title.textContent = 'تم تقييد أدوات الفحص';
    var desc = document.createElement('p');
    desc.style.cssText = 'margin:0;font-size:0.98rem;line-height:1.7;';
    desc.textContent = 'يرجى إغلاق أدوات المطور للمتابعة في استخدام الصفحة.';
    box.appendChild(title);
    box.appendChild(desc);
    overlayEl.appendChild(box);
    document.body.appendChild(overlayEl);
    return overlayEl;
  }

  function checkDevToolsDocked() {
    if (window !== window.top) {
      return;
    }
    if (window.innerWidth < 768) {
      return;
    }
    var widthGap = window.outerWidth - window.innerWidth;
    var heightGap = window.outerHeight - window.innerHeight;
    var isDocked = widthGap > 210 || heightGap > 210;
    if (isDocked) {
      try {
        console.clear();
      } catch (e) {}
    }
    var shield = ensureShieldOverlay();
    shield.style.display = isDocked ? 'flex' : 'none';
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setInterval(checkDevToolsDocked, 1000);
    });
  } else {
    setInterval(checkDevToolsDocked, 1000);
  }
})();
