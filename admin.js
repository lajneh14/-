(function () {
  'use strict';

  // مسار بوابة الإدارة الصعب وغير الظاهر في الصفحة العامة
  var PORTAL_HASH = '#' + ['/sys', 'ctrl', '9x4k7m2q', 'j0rd4n'].join('-');

  var publicShell = document.getElementById('public-shell');
  var adminRoot = document.getElementById('admin-portal-root');

  var authReady = false;
  var bootstrapChecked = false;
  var isBootstrapped = false;
  var isBootstrappingNow = false;
  var currentUser = null;
  var currentRole = null; // 'admin' | 'super_admin' | null
  var currentUsername = '';
  var activeTab = 'analytics';
  var selectedInstIndex = 0;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (typeof text === 'string') {
      node.textContent = text;
    }
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function isPortalRoute() {
    return window.location.hash === PORTAL_HASH;
  }

  function exitToPublicCalculator() {
    window.location.hash = '';
    if (typeof window.REBUILD_CALCULATOR_UI === 'function') {
      window.REBUILD_CALCULATOR_UI();
    }
    syncPortalVisibility();
  }

  function formatNumber(n) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '0';
    return String(Math.round((n + Number.EPSILON) * 100) / 100);
  }

  function formatTimestamp(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleString('ar-JO', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (e) {
      return iso;
    }
  }

  function sortedEntries(mapObj, limit) {
    var arr = Object.keys(mapObj || {}).map(function (k) {
      return { label: k, count: mapObj[k] };
    });
    arr.sort(function (a, b) {
      return b.count - a.count;
    });
    return typeof limit === 'number' ? arr.slice(0, limit) : arr;
  }

  function showInlineStatus(boxEl, message, isError) {
    boxEl.textContent = message;
    boxEl.className = isError ? 'admin-status is-error' : 'admin-status is-success';
  }

  function makeFieldGroup(labelText, inputEl, hintText) {
    var wrap = el('div', 'editor-field');
    var lbl = el('label', 'editor-label', labelText);
    wrap.appendChild(lbl);
    wrap.appendChild(inputEl);
    if (hintText) {
      wrap.appendChild(el('p', 'field-hint', hintText));
    }
    return wrap;
  }

  function cloneCurrentData() {
    return JSON.parse(JSON.stringify(window.GRANTS_CALCULATOR_DATA));
  }

  function renderBarListCard(title, rows, totalBase) {
    var card = el('div', 'admin-card');
    card.appendChild(el('h3', 'admin-card-title', title));

    if (!rows.length) {
      card.appendChild(el('p', 'field-hint', 'لا توجد بيانات مسجلة بعد.'));
      return card;
    }

    var list = el('div', 'bar-list');
    var maxVal = Math.max.apply(
      null,
      rows
        .map(function (r) {
          return r.count;
        })
        .concat([1])
    );

    rows.forEach(function (row) {
      var item = el('div', 'bar-row');
      var top = el('div', 'bar-row-top');
      top.appendChild(el('span', 'bar-label', row.label));
      var pct = totalBase > 0 ? Math.round((row.count / totalBase) * 100) : 0;
      top.appendChild(
        el('span', 'bar-value tabular-nums', row.count + (totalBase > 0 ? ' (' + pct + '%)' : ''))
      );
      item.appendChild(top);

      var track = el('div', 'bar-track');
      var fill = el('div', 'bar-fill');
      fill.style.width = Math.round((row.count / maxVal) * 100) + '%';
      track.appendChild(fill);
      item.appendChild(track);
      list.appendChild(item);
    });

    card.appendChild(list);
    return card;
  }

  function renderAnalyticsContent(targetContainer, stats, isSuperAdmin) {
    clearNode(targetContainer);

    var toolbar = el('div', 'admin-toolbar');
    var refreshBtn = el('button', 'btn btn-secondary', 'تحديث التحليلات');
    refreshBtn.type = 'button';
    refreshBtn.addEventListener('click', renderPortalView);
    toolbar.appendChild(refreshBtn);

    if (isSuperAdmin) {
      var exportStatsBtn = el('button', 'btn btn-secondary', 'تصدير التحليلات (JSON)');
      exportStatsBtn.type = 'button';
      exportStatsBtn.addEventListener('click', function () {
        var blob = new Blob([JSON.stringify(stats, null, 2)], {
          type: 'application/json;charset=utf-8',
        });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'grants-analytics.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 500);
      });
      toolbar.appendChild(exportStatsBtn);

      var resetConfirmPending = false;
      var resetStatsBtn = el('button', 'btn btn-danger', 'مسح دفعة من سجل التحليلات');
      resetStatsBtn.type = 'button';
      resetStatsBtn.addEventListener('click', function () {
        if (!resetConfirmPending) {
          resetConfirmPending = true;
          resetStatsBtn.textContent = 'اضغط مرة أخرى لتأكيد الحذف (حتى 200 سجل)';
          return;
        }
        resetStatsBtn.disabled = true;
        window.GRANTS_FIREBASE.clearRemoteAnalyticsBatch()
          .then(function () {
            renderPortalView();
          })
          .catch(function (err) {
            resetStatsBtn.disabled = false;
            resetStatsBtn.textContent = 'تعذر الحذف: ' + (err.message || '');
          });
      });
      toolbar.appendChild(resetStatsBtn);
    }
    targetContainer.appendChild(toolbar);

    var kpiGrid = el('div', 'admin-kpi-grid');
    var avgScore =
      stats.scoreStats.count > 0
        ? formatNumber(stats.scoreStats.sum / stats.scoreStats.count)
        : '0';

    var kpis = [
      {
        label: 'إجمالي الزيارات',
        value: String(stats.totalVisits),
        sub: 'زوار فريدون (آخر العينة): ' + stats.uniqueVisitorsCount,
      },
      {
        label: 'الضغط على «احسب النقاط»',
        value: String(stats.totalCalculateClicks),
        sub:
          'ناجحة: ' +
          stats.successfulCalculations +
          ' · أخطاء إدخال: ' +
          stats.failedCalculations,
      },
      {
        label: 'متوسط النقاط التقديري',
        value: avgScore,
        sub:
          stats.scoreStats.count > 0
            ? 'أدنى: ' +
              formatNumber(stats.scoreStats.min) +
              ' · أعلى: ' +
              formatNumber(stats.scoreStats.max)
            : 'لا توجد عمليات مكتملة بعد',
      },
      {
        label: 'التفاعل مع الأدوات',
        value: String(stats.actions.print + stats.actions.download),
        sub:
          'طباعة: ' +
          stats.actions.print +
          ' · تنزيل: ' +
          stats.actions.download +
          ' · شروط الأهلية: ' +
          stats.actions.eligibility,
      },
    ];

    kpis.forEach(function (kpi) {
      var card = el('div', 'admin-kpi-card');
      card.appendChild(el('div', 'kpi-label', kpi.label));
      card.appendChild(el('div', 'kpi-value tabular-nums', kpi.value));
      card.appendChild(el('div', 'kpi-sub tabular-nums', kpi.sub));
      kpiGrid.appendChild(card);
    });
    targetContainer.appendChild(kpiGrid);

    var chartsGrid = el('div', 'admin-charts-grid');
    var totalCalc = stats.successfulCalculations;

    chartsGrid.appendChild(
      renderBarListCard(
        'الأجهزة المستخدمة (الزيارات الحديثة)',
        [
          { label: 'هاتف محمول', count: stats.devices.mobile },
          { label: 'كمبيوتر / تابلت', count: stats.devices.desktop },
        ],
        stats.devices.mobile + stats.devices.desktop
      )
    );

    chartsGrid.appendChild(
      renderBarListCard(
        'نوع شهادة الثانوية العامة',
        [
          { label: 'أردنية', count: stats.byCertificate.jordanian },
          { label: 'غير أردنية', count: stats.byCertificate.non_jordanian },
        ],
        totalCalc
      )
    );

    chartsGrid.appendChild(
      renderBarListCard(
        'نوع المؤسسة وحالة الطالب',
        [
          { label: 'جامعة حكومية', count: stats.byInstitutionType.university },
          { label: 'كلية حكومية', count: stats.byInstitutionType.college },
          { label: 'طالب مستجد', count: stats.byStudentStatus.freshman },
          { label: 'طالب غير مستجد', count: stats.byStudentStatus.continuing },
        ],
        totalCalc
      )
    );

    chartsGrid.appendChild(
      renderBarListCard(
        'المعونة الوطنية والإخوة',
        [
          { label: 'مستفيد من المعونة/الدعم التكميلي', count: stats.byAid.yes },
          { label: 'غير مستفيد', count: stats.byAid.no },
          { label: 'أخ واحد', count: stats.bySiblings['1'] || 0 },
          {
            label: 'أخوان فأكثر',
            count: (stats.bySiblings['2'] || 0) + (stats.bySiblings['3plus'] || 0),
          },
        ],
        totalCalc
      )
    );

    chartsGrid.appendChild(
      renderBarListCard(
        'توزيع فئات النقاط',
        [
          { label: 'أقل من 400', count: stats.scoreStats.buckets.under400 },
          { label: '400 إلى 599', count: stats.scoreStats.buckets.from400to599 },
          { label: '600 إلى 799', count: stats.scoreStats.buckets.from600to799 },
          { label: '800 إلى 1000', count: stats.scoreStats.buckets.from800to1000 },
          { label: 'فوق 1000 (حالة إنسانية)', count: stats.scoreStats.buckets.above1000 },
        ],
        stats.scoreStats.count
      )
    );

    chartsGrid.appendChild(
      renderBarListCard('أكثر المؤسسات اختياراً', sortedEntries(stats.byInstitution, 8), totalCalc)
    );

    chartsGrid.appendChild(
      renderBarListCard('توزيع المحافظات', sortedEntries(stats.byGovernorate, 8), totalCalc)
    );

    chartsGrid.appendChild(
      renderBarListCard('الحالات الإنسانية', sortedEntries(stats.byHumanitarian, 6), totalCalc)
    );

    targetContainer.appendChild(chartsGrid);

    var logCard = el('div', 'admin-card');
    logCard.appendChild(el('h3', 'admin-card-title', 'أحدث العمليات الحسابية'));

    if (!stats.recentLogs.length) {
      logCard.appendChild(el('p', 'field-hint', 'لم يتم تنفيذ أي عملية حسابية حتى الآن.'));
    } else {
      var tableWrap = el('div', 'admin-table-wrap');
      var table = el('table', 'admin-table');
      var thead = el('thead');
      var headRow = el('tr');
      ['الوقت', 'الشهادة / اللواء', 'المؤسسة', 'الحالة', 'المعدل', 'النقاط'].forEach(function (h) {
        headRow.appendChild(el('th', '', h));
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      var tbody = el('tbody');
      stats.recentLogs.slice(0, 20).forEach(function (entry) {
        var tr = el('tr');
        tr.appendChild(el('td', 'tabular-nums', formatTimestamp(entry.timestamp)));
        tr.appendChild(el('td', '', entry.district));
        tr.appendChild(el('td', '', entry.institutionName));
        tr.appendChild(el('td', '', entry.studentStatus === 'freshman' ? 'مستجد' : 'غير مستجد'));
        tr.appendChild(el('td', 'tabular-nums', formatNumber(entry.gpa)));
        tr.appendChild(
          el(
            'td',
            'tabular-nums',
            entry.isGeoMissing
              ? formatNumber(entry.total) + ' (غير مكتمل)'
              : formatNumber(entry.total)
          )
        );
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      logCard.appendChild(tableWrap);
    }

    targetContainer.appendChild(logCard);
  }

  function buildAnalyticsSection(isSuperAdmin) {
    var container = el('div', 'admin-section');
    var loadingCard = el('div', 'admin-card');
    loadingCard.appendChild(el('p', 'field-hint', 'جارٍ تحميل الإحصائيات من قاعدة البيانات...'));
    container.appendChild(loadingCard);

    window.GRANTS_FIREBASE.fetchAdminAnalytics()
      .then(function (stats) {
        renderAnalyticsContent(container, stats, isSuperAdmin);
      })
      .catch(function (err) {
        clearNode(container);
        var errCard = el('div', 'admin-card');
        errCard.appendChild(
          el('p', 'field-error', 'تعذر تحميل التحليلات: ' + (err.message || 'خطأ غير معروف'))
        );
        container.appendChild(errCard);
      });

    return container;
  }

  function persistSuperAdminConfig(updatedData, statusBox, successMessage) {
    showInlineStatus(statusBox, 'جارٍ حفظ التعديلات في قاعدة البيانات...', false);
    window.GRANTS_CONFIG_STORE.saveOverrides(updatedData)
      .then(function () {
        showInlineStatus(statusBox, successMessage, false);
      })
      .catch(function (err) {
        showInlineStatus(statusBox, 'تعذر الحفظ: ' + (err.message || ''), true);
      });
  }

  function buildTextsEditorTab() {
    var card = el('div', 'admin-card');
    card.appendChild(el('h3', 'admin-card-title', 'تعديل النصوص والتنويهات العامة'));
    var statusBox = el('div', 'admin-status is-hidden');

    var data = cloneCurrentData();
    var metaFields = [
      { key: 'siteTitle', label: 'عنوان الموقع', type: 'input' },
      { key: 'siteSubtitle', label: 'العنوان الفرعي', type: 'input' },
      { key: 'disclaimerTitle', label: 'عنوان التنويه العلوي', type: 'input' },
      { key: 'disclaimerText', label: 'نص التنويه العلوي', type: 'textarea' },
      { key: 'schoolDistrictNote', label: 'ملاحظة لواء مدرسة الثانوية', type: 'input' },
      { key: 'foreignDistrictNote', label: 'ملاحظة اللواء للشهادة غير الأردنية', type: 'textarea' },
      { key: 'foreignGpaEquivalencyNote', label: 'ملاحظة المعدل بعد معادلة الشهادة الأجنبية', type: 'input' },
      { key: 'multiBranchGeneralNote', label: 'تنويه تعدد الفروع العام', type: 'input' },
      { key: 'multiBranchSelectedNote', label: 'تنويه تعدد الفروع عند الاختيار', type: 'input' },
      { key: 'footerLine', label: 'سطر الحقوق في أسفل الصفحة', type: 'input' },
    ];

    var inputsMap = {};
    metaFields.forEach(function (f) {
      var ctrl =
        f.type === 'textarea' ? el('textarea', 'field-control') : el('input', 'field-control');
      if (f.type === 'textarea') {
        ctrl.rows = 3;
      } else {
        ctrl.type = 'text';
      }
      ctrl.value = data.meta[f.key] || '';
      inputsMap[f.key] = ctrl;
      card.appendChild(makeFieldGroup(f.label, ctrl));
    });

    var foreignMsgInput = el('input', 'field-control');
    foreignMsgInput.type = 'text';
    foreignMsgInput.value = data.foreignIncompleteMessage || '';
    card.appendChild(makeFieldGroup('رسالة الشهادة غير الأردنية', foreignMsgInput));

    var siblingsNoteInput = el('textarea', 'field-control');
    siblingsNoteInput.rows = 2;
    siblingsNoteInput.value = data.scoring.siblings.noteText || '';
    card.appendChild(makeFieldGroup('ملاحظة سؤال الإخوة', siblingsNoteInput));

    var humNoteInput = el('textarea', 'field-control');
    humNoteInput.rows = 2;
    humNoteInput.value = data.scoring.humanitarian.noteText || '';
    card.appendChild(makeFieldGroup('ملاحظة الحالات الإنسانية', humNoteInput));

    var saveBtn = el('button', 'btn btn-primary', 'حفظ النصوص لجميع المستخدمين');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', function () {
      var updated = cloneCurrentData();
      metaFields.forEach(function (f) {
        updated.meta[f.key] = inputsMap[f.key].value.trim();
      });
      updated.foreignIncompleteMessage = foreignMsgInput.value.trim();
      updated.scoring.siblings.noteText = siblingsNoteInput.value.trim();
      updated.scoring.humanitarian.noteText = humNoteInput.value.trim();
      persistSuperAdminConfig(
        updated,
        statusBox,
        'تم حفظ النصوص والتنويهات وتعميمها في قاعدة البيانات بنجاح.'
      );
    });

    card.appendChild(statusBox);
    card.appendChild(saveBtn);
    return card;
  }

  function buildScoringEditorTab() {
    var card = el('div', 'admin-card');
    card.appendChild(el('h3', 'admin-card-title', 'تعديل المعادلات ونقاط التقييم'));
    var statusBox = el('div', 'admin-status is-hidden');
    var data = cloneCurrentData();

    var generalGrid = el('div', 'editor-grid');
    var baseMaxIn = el('input', 'field-control tabular-nums');
    baseMaxIn.type = 'number';
    baseMaxIn.value = data.scoring.baseMaxTotal;
    generalGrid.appendChild(makeFieldGroup('السقف الأساسي للنقاط', baseMaxIn));

    var humMaxIn = el('input', 'field-control tabular-nums');
    humMaxIn.type = 'number';
    humMaxIn.value = data.scoring.withHumanitarianMaxTotal;
    generalGrid.appendChild(makeFieldGroup('السقف مع الحالة الإنسانية', humMaxIn));

    var foreignGeoIn = el('input', 'field-control tabular-nums');
    foreignGeoIn.type = 'text';
    foreignGeoIn.placeholder = 'اتركه فارغاً ليبقى غير محدد (null)';
    foreignGeoIn.value = data.foreignGeoPoints === null ? '' : String(data.foreignGeoPoints);
    generalGrid.appendChild(makeFieldGroup('نقاط الموقع للشهادة غير الأردنية', foreignGeoIn));

    var aidPtsIn = el('input', 'field-control tabular-nums');
    aidPtsIn.type = 'number';
    aidPtsIn.value = data.scoring.aid.pointsIfBeneficiary;
    generalGrid.appendChild(makeFieldGroup('نقاط المعونة الوطنية / الدعم التكميلي', aidPtsIn));
    card.appendChild(generalGrid);

    card.appendChild(el('h4', 'editor-subtitle', 'نقاط الموقع الجغرافي'));
    var geoGrid = el('div', 'editor-grid');
    var geoKeys = ['sameDistrict', 'sameGovernorate', 'sameRegion', 'differentRegion'];
    var geoInputs = {};
    geoKeys.forEach(function (gk) {
      var rule = data.scoring.geographic.rules[gk];
      var inp = el('input', 'field-control tabular-nums');
      inp.type = 'number';
      inp.value = rule.points;
      geoInputs[gk] = inp;
      geoGrid.appendChild(makeFieldGroup(rule.label, inp));
    });
    card.appendChild(geoGrid);

    card.appendChild(el('h4', 'editor-subtitle', 'نقاط الإخوة على مقاعد الدراسة'));
    var sibGrid = el('div', 'editor-grid');
    var sibPtsIn = el('input', 'field-control tabular-nums');
    sibPtsIn.type = 'number';
    sibPtsIn.value = data.scoring.siblings.pointsPerSibling;
    sibGrid.appendChild(makeFieldGroup('نقاط كل أخ', sibPtsIn));

    var sibMaxIn = el('input', 'field-control tabular-nums');
    sibMaxIn.type = 'number';
    sibMaxIn.value = data.scoring.siblings.maxCounted;
    sibGrid.appendChild(makeFieldGroup('الحد الأقصى للإخوة المحتسبين', sibMaxIn));
    card.appendChild(sibGrid);

    card.appendChild(el('h4', 'editor-subtitle', 'معادلات التحصيل الأكاديمي'));
    var formulaInputs = {};
    Object.keys(data.scoring.academic.formulas).forEach(function (fKey) {
      var f = data.scoring.academic.formulas[fKey];
      var fWrap = el('div', 'editor-subbox');
      fWrap.appendChild(el('strong', '', f.label));
      var fGrid = el('div', 'editor-grid');

      var minIn = el('input', 'field-control tabular-nums');
      minIn.type = 'number';
      minIn.step = '0.01';
      minIn.value = f.min;

      var maxIn = el('input', 'field-control tabular-nums');
      maxIn.type = 'number';
      maxIn.step = '0.01';
      maxIn.value = f.max;

      var baseIn = el('input', 'field-control tabular-nums');
      baseIn.type = 'number';
      baseIn.step = '0.01';
      baseIn.value = f.basePoints;

      var factorIn = el('input', 'field-control tabular-nums');
      factorIn.type = 'number';
      factorIn.step = '0.01';
      factorIn.value = f.factor;

      var rangeIn = el('input', 'field-control');
      rangeIn.type = 'text';
      rangeIn.value = f.rangeText;

      fGrid.appendChild(makeFieldGroup('أدنى معدل', minIn));
      fGrid.appendChild(makeFieldGroup('أقصى معدل', maxIn));
      fGrid.appendChild(makeFieldGroup('الحد الأدنى للنقاط', baseIn));
      fGrid.appendChild(makeFieldGroup('المعامل', factorIn));
      fWrap.appendChild(fGrid);
      fWrap.appendChild(makeFieldGroup('نص النطاق المعروض', rangeIn));
      card.appendChild(fWrap);

      formulaInputs[fKey] = {
        min: minIn,
        max: maxIn,
        basePoints: baseIn,
        factor: factorIn,
        rangeText: rangeIn,
      };
    });

    card.appendChild(el('h4', 'editor-subtitle', 'الحالات الإنسانية ونقاطها'));
    var humListWrap = el('div', 'editor-list');
    var humRows = data.scoring.humanitarian.cases.map(function (c) {
      return Object.assign({}, c);
    });

    function renderHumRows() {
      clearNode(humListWrap);
      humRows.forEach(function (item, idx) {
        var row = el('div', 'editor-inline-row');
        var lblIn = el('input', 'field-control');
        lblIn.type = 'text';
        lblIn.value = item.label;
        lblIn.addEventListener('input', function () {
          humRows[idx].label = lblIn.value;
        });

        var ptsIn = el('input', 'field-control tabular-nums');
        ptsIn.type = 'number';
        ptsIn.value = item.points;
        ptsIn.style.maxWidth = '110px';
        ptsIn.addEventListener('input', function () {
          humRows[idx].points = Number(ptsIn.value) || 0;
        });

        row.appendChild(lblIn);
        row.appendChild(ptsIn);
        if (item.id !== 'none') {
          var delBtn = el('button', 'btn btn-danger', 'حذف');
          delBtn.type = 'button';
          delBtn.addEventListener('click', function () {
            humRows.splice(idx, 1);
            renderHumRows();
          });
          row.appendChild(delBtn);
        }
        humListWrap.appendChild(row);
      });
    }
    renderHumRows();
    card.appendChild(humListWrap);

    var addHumBtn = el('button', 'btn btn-secondary', 'إضافة حالة إنسانية');
    addHumBtn.type = 'button';
    addHumBtn.addEventListener('click', function () {
      humRows.push({
        id: 'hum_' + Date.now(),
        label: 'حالة إنسانية جديدة',
        points: 100,
      });
      renderHumRows();
    });
    card.appendChild(addHumBtn);

    var saveBtn = el('button', 'btn btn-primary', 'حفظ المعادلات والنقاط');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', function () {
      var updated = cloneCurrentData();
      updated.scoring.baseMaxTotal = Number(baseMaxIn.value) || 1000;
      updated.scoring.withHumanitarianMaxTotal = Number(humMaxIn.value) || 1100;

      var fgRaw = foreignGeoIn.value.trim();
      updated.foreignGeoPoints = fgRaw === '' ? null : Number(fgRaw);

      updated.scoring.aid.pointsIfBeneficiary = Number(aidPtsIn.value) || 0;
      updated.scoring.aid.maxPoints = updated.scoring.aid.pointsIfBeneficiary;

      geoKeys.forEach(function (gk) {
        updated.scoring.geographic.rules[gk].points = Number(geoInputs[gk].value) || 0;
      });

      var pPerSib = Number(sibPtsIn.value) || 0;
      var maxSib = Math.max(1, Number(sibMaxIn.value) || 2);
      updated.scoring.siblings.pointsPerSibling = pPerSib;
      updated.scoring.siblings.maxCounted = maxSib;
      updated.scoring.siblings.maxPoints = pPerSib * maxSib;
      updated.scoring.siblings.options = updated.scoring.siblings.options.map(function (opt) {
        var counted = opt.value === '1' ? Math.min(1, maxSib) : Math.min(2, maxSib);
        return Object.assign({}, opt, { counted: counted, points: counted * pPerSib });
      });

      Object.keys(formulaInputs).forEach(function (fKey) {
        var fi = formulaInputs[fKey];
        updated.scoring.academic.formulas[fKey].min = Number(fi.min.value);
        updated.scoring.academic.formulas[fKey].max = Number(fi.max.value);
        updated.scoring.academic.formulas[fKey].basePoints = Number(fi.basePoints.value);
        updated.scoring.academic.formulas[fKey].factor = Number(fi.factor.value);
        updated.scoring.academic.formulas[fKey].rangeText = fi.rangeText.value.trim();
      });

      updated.scoring.humanitarian.cases = humRows.filter(function (r) {
        return r.label.trim().length > 0;
      });

      persistSuperAdminConfig(updated, statusBox, 'تم حفظ المعادلات والنقاط في قاعدة البيانات بنجاح.');
    });

    card.appendChild(statusBox);
    card.appendChild(saveBtn);
    return card;
  }

  function buildInstitutionsEditorTab() {
    var card = el('div', 'admin-card');
    card.appendChild(el('h3', 'admin-card-title', 'إدارة الجامعات والكليات والفروع'));
    var statusBox = el('div', 'admin-status is-hidden');
    var data = cloneCurrentData();

    if (selectedInstIndex >= data.institutions.length) {
      selectedInstIndex = 0;
    }

    var allDistricts = [];
    data.regions.forEach(function (r) {
      r.governorates.forEach(function (g) {
        g.districts.forEach(function (d) {
          allDistricts.push({ district: d, governorate: g.name, region: r.name });
        });
      });
    });

    var topRow = el('div', 'editor-inline-row');
    var instSelect = el('select', 'field-control');
    data.institutions.forEach(function (inst, idx) {
      var opt = el('option');
      opt.value = String(idx);
      opt.textContent = inst.name + (inst.category === 'university' ? ' [جامعة]' : ' [كلية]');
      instSelect.appendChild(opt);
    });
    instSelect.value = String(selectedInstIndex);
    instSelect.addEventListener('change', function () {
      selectedInstIndex = Number(instSelect.value) || 0;
      renderPortalView();
    });

    var addInstBtn = el('button', 'btn btn-secondary', 'إضافة مؤسسة جديدة');
    addInstBtn.type = 'button';
    addInstBtn.addEventListener('click', function () {
      var firstDist = allDistricts[0] || {
        district: 'قصبة عمان',
        governorate: 'العاصمة',
        region: 'إقليم الوسط',
      };
      data.institutions.push({
        id: 'inst_' + Date.now(),
        name: 'مؤسسة تعليمية جديدة',
        category: 'university',
        subCategoryLabel: 'جامعة حكومية',
        affiliation: '',
        branches: [
          {
            id: 'branch_' + Date.now(),
            name: 'الحرم الرئيسي',
            district: firstDist.district,
            governorate: firstDist.governorate,
            region: firstDist.region,
            gradingSystem: 'scale_4',
            gradingLabel: 'نظام 4 نقاط (2 إلى 4)',
          },
        ],
      });
      selectedInstIndex = data.institutions.length - 1;
      window.GRANTS_CONFIG_STORE.saveOverrides(data).then(function () {
        renderPortalView();
      });
    });

    topRow.appendChild(instSelect);
    topRow.appendChild(addInstBtn);
    card.appendChild(topRow);

    var currentInst = data.institutions[selectedInstIndex];
    if (!currentInst) {
      return card;
    }

    var nameIn = el('input', 'field-control');
    nameIn.type = 'text';
    nameIn.value = currentInst.name;

    var catSel = el('select', 'field-control');
    [
      { value: 'university', label: 'جامعة حكومية' },
      { value: 'college', label: 'كلية حكومية / تقنية / أكاديمية' },
    ].forEach(function (o) {
      var opt = el('option');
      opt.value = o.value;
      opt.textContent = o.label;
      catSel.appendChild(opt);
    });
    catSel.value = currentInst.category;

    var affIn = el('input', 'field-control');
    affIn.type = 'text';
    affIn.placeholder = 'اتركه فارغاً أو اكتب الجهة التابعة لها';
    affIn.value = currentInst.affiliation || '';

    card.appendChild(makeFieldGroup('اسم المؤسسة', nameIn));
    card.appendChild(makeFieldGroup('تصنيف المؤسسة', catSel));
    card.appendChild(makeFieldGroup('التبعية (اختيارية)', affIn));

    card.appendChild(el('h4', 'editor-subtitle', 'فروع المؤسسة'));
    var branchesWrap = el('div', 'editor-list');

    function renderBranchesEditor() {
      clearNode(branchesWrap);
      currentInst.branches.forEach(function (b, bIdx) {
        var bBox = el('div', 'editor-subbox');

        var bNameIn = el('input', 'field-control');
        bNameIn.type = 'text';
        bNameIn.value = b.name;
        bNameIn.addEventListener('input', function () {
          currentInst.branches[bIdx].name = bNameIn.value;
        });

        var bDistSel = el('select', 'field-control');
        allDistricts.forEach(function (dObj) {
          var opt = el('option');
          opt.value = dObj.district;
          opt.textContent = dObj.district + ' (' + dObj.governorate + ' - ' + dObj.region + ')';
          bDistSel.appendChild(opt);
        });
        bDistSel.value = b.district;
        bDistSel.addEventListener('change', function () {
          var found = allDistricts.find(function (d) {
            return d.district === bDistSel.value;
          });
          if (found) {
            currentInst.branches[bIdx].district = found.district;
            currentInst.branches[bIdx].governorate = found.governorate;
            currentInst.branches[bIdx].region = found.region;
          }
        });

        var bScaleSel = el('select', 'field-control');
        [
          { v: 'scale_100', l: 'نظام المئة (60 إلى 100)' },
          { v: 'scale_4', l: 'نظام 4 نقاط (2 إلى 4)' },
          { v: 'scale_4_2', l: 'نظام 4.2 نقطة (2 إلى 4.2)' },
        ].forEach(function (s) {
          var opt = el('option');
          opt.value = s.v;
          opt.textContent = s.l;
          bScaleSel.appendChild(opt);
        });
        bScaleSel.value = b.gradingSystem;
        bScaleSel.addEventListener('change', function () {
          currentInst.branches[bIdx].gradingSystem = bScaleSel.value;
          var matched = bScaleSel.options[bScaleSel.selectedIndex];
          currentInst.branches[bIdx].gradingLabel = matched ? matched.textContent : '';
        });

        bBox.appendChild(makeFieldGroup('اسم الفرع', bNameIn));
        bBox.appendChild(makeFieldGroup('لواء الفرع', bDistSel));
        bBox.appendChild(makeFieldGroup('نظام المعدل للفرع', bScaleSel));

        if (currentInst.branches.length > 1) {
          var delBranchBtn = el('button', 'btn btn-danger', 'حذف هذا الفرع');
          delBranchBtn.type = 'button';
          delBranchBtn.addEventListener('click', function () {
            currentInst.branches.splice(bIdx, 1);
            renderBranchesEditor();
          });
          bBox.appendChild(delBranchBtn);
        }

        branchesWrap.appendChild(bBox);
      });
    }
    renderBranchesEditor();
    card.appendChild(branchesWrap);

    var actionRow = el('div', 'admin-toolbar');
    var addBranchBtn = el('button', 'btn btn-secondary', 'إضافة فرع جديد');
    addBranchBtn.type = 'button';
    addBranchBtn.addEventListener('click', function () {
      var firstDist = allDistricts[0];
      currentInst.branches.push({
        id: 'branch_' + Date.now(),
        name: 'فرع جديد',
        district: firstDist.district,
        governorate: firstDist.governorate,
        region: firstDist.region,
        gradingSystem: 'scale_4',
        gradingLabel: 'نظام 4 نقاط (2 إلى 4)',
      });
      renderBranchesEditor();
    });

    var saveInstBtn = el('button', 'btn btn-primary', 'حفظ المؤسسة والفروع');
    saveInstBtn.type = 'button';
    saveInstBtn.addEventListener('click', function () {
      currentInst.name = nameIn.value.trim() || currentInst.name;
      currentInst.category = catSel.value;
      currentInst.subCategoryLabel = catSel.value === 'university' ? 'جامعة حكومية' : 'كلية حكومية';
      currentInst.affiliation = affIn.value.trim();
      data.institutions[selectedInstIndex] = currentInst;
      persistSuperAdminConfig(data, statusBox, 'تم حفظ بيانات المؤسسة وفروعها في قاعدة البيانات.');
    });

    var delInstBtn = el('button', 'btn btn-danger', 'حذف المؤسسة');
    delInstBtn.type = 'button';
    delInstBtn.addEventListener('click', function () {
      if (data.institutions.length <= 1) {
        showInlineStatus(statusBox, 'يجب الإبقاء على مؤسسة واحدة على الأقل.', true);
        return;
      }
      data.institutions.splice(selectedInstIndex, 1);
      selectedInstIndex = 0;
      window.GRANTS_CONFIG_STORE.saveOverrides(data).then(function () {
        renderPortalView();
      });
    });

    actionRow.appendChild(addBranchBtn);
    actionRow.appendChild(saveInstBtn);
    actionRow.appendChild(delInstBtn);
    card.appendChild(statusBox);
    card.appendChild(actionRow);
    return card;
  }

  function buildConditionsAndRegionsTab() {
    var card = el('div', 'admin-card');
    card.appendChild(el('h3', 'admin-card-title', 'شروط الأهلية والألوية'));
    var statusBox = el('div', 'admin-status is-hidden');
    var data = cloneCurrentData();

    card.appendChild(el('h4', 'editor-subtitle', 'شروط أهلية الطالب'));
    var condWrap = el('div', 'editor-list');

    function renderConds() {
      clearNode(condWrap);
      data.eligibilityConditions.forEach(function (cond, idx) {
        var row = el('div', 'editor-inline-row');
        var inp = el('input', 'field-control');
        inp.type = 'text';
        inp.value = cond;
        inp.addEventListener('input', function () {
          data.eligibilityConditions[idx] = inp.value;
        });

        var delBtn = el('button', 'btn btn-danger', 'حذف');
        delBtn.type = 'button';
        delBtn.addEventListener('click', function () {
          data.eligibilityConditions.splice(idx, 1);
          renderConds();
        });

        row.appendChild(inp);
        row.appendChild(delBtn);
        condWrap.appendChild(row);
      });
    }
    renderConds();
    card.appendChild(condWrap);

    var addCondBtn = el('button', 'btn btn-secondary', 'إضافة شرط جديد');
    addCondBtn.type = 'button';
    addCondBtn.addEventListener('click', function () {
      data.eligibilityConditions.push('شرط أهلية جديد');
      renderConds();
    });
    card.appendChild(addCondBtn);

    card.appendChild(el('h4', 'editor-subtitle', 'إدارة الألوية ضمن المحافظات'));
    var govSelect = el('select', 'field-control');
    var govRefs = [];
    data.regions.forEach(function (r, rIdx) {
      r.governorates.forEach(function (g, gIdx) {
        govRefs.push({ rIdx: rIdx, gIdx: gIdx, label: 'محافظة ' + g.name + ' (' + r.name + ')' });
        var opt = el('option');
        opt.value = String(govRefs.length - 1);
        opt.textContent = 'محافظة ' + g.name + ' (' + r.name + ')';
        govSelect.appendChild(opt);
      });
    });

    var distListWrap = el('div', 'editor-list');
    function renderDistrictsForSelectedGov() {
      clearNode(distListWrap);
      var ref = govRefs[Number(govSelect.value) || 0];
      if (!ref) return;
      var gov = data.regions[ref.rIdx].governorates[ref.gIdx];
      gov.districts.forEach(function (d, dIdx) {
        var row = el('div', 'editor-inline-row');
        var inp = el('input', 'field-control');
        inp.type = 'text';
        inp.value = d;
        inp.addEventListener('input', function () {
          gov.districts[dIdx] = inp.value;
        });
        var delBtn = el('button', 'btn btn-danger', 'حذف');
        delBtn.type = 'button';
        delBtn.addEventListener('click', function () {
          gov.districts.splice(dIdx, 1);
          renderDistrictsForSelectedGov();
        });
        row.appendChild(inp);
        row.appendChild(delBtn);
        distListWrap.appendChild(row);
      });
    }

    govSelect.addEventListener('change', renderDistrictsForSelectedGov);
    renderDistrictsForSelectedGov();

    var addDistBtn = el('button', 'btn btn-secondary', 'إضافة لواء للمحافظة المختارة');
    addDistBtn.type = 'button';
    addDistBtn.addEventListener('click', function () {
      var ref = govRefs[Number(govSelect.value) || 0];
      if (!ref) return;
      data.regions[ref.rIdx].governorates[ref.gIdx].districts.push('لواء جديد');
      renderDistrictsForSelectedGov();
    });

    card.appendChild(makeFieldGroup('اختر المحافظة', govSelect));
    card.appendChild(distListWrap);
    card.appendChild(addDistBtn);

    var saveBtn = el('button', 'btn btn-primary', 'حفظ الشروط والألوية');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', function () {
      data.eligibilityConditions = data.eligibilityConditions.filter(function (c) {
        return c.trim().length > 0;
      });
      persistSuperAdminConfig(data, statusBox, 'تم حفظ الشروط والألوية في قاعدة البيانات.');
    });

    card.appendChild(statusBox);
    card.appendChild(saveBtn);
    return card;
  }

  function buildStaffAndBackupTab() {
    var card = el('div', 'admin-card');
    card.appendChild(el('h3', 'admin-card-title', 'إدارة حسابات الأدمن والسوبر أدمن'));
    var statusBox = el('div', 'admin-status is-hidden');

    // إنشاء حساب أدمن أو سوبر أدمن جديد باسم مستخدم وكلمة مرور
    var createBox = el('div', 'editor-subbox');
    createBox.appendChild(el('strong', '', 'إنشاء حساب أدمن أو سوبر أدمن جديد'));

    var newUsernameIn = el('input', 'field-control');
    newUsernameIn.type = 'text';
    newUsernameIn.autocomplete = 'off';
    newUsernameIn.placeholder = 'مثال: admin_tasharak';

    var newPassIn = el('input', 'field-control');
    newPassIn.type = 'password';
    newPassIn.autocomplete = 'new-password';
    newPassIn.placeholder = '8 أحرف أو أرقام على الأقل';

    var newRoleSel = el('select', 'field-control');
    [
      { v: 'admin', l: 'أدمن عادي (عرض التحليلات العامة فقط)' },
      { v: 'super_admin', l: 'سوبر أدمن (تحليلات + تعديل كامل)' },
    ].forEach(function (r) {
      var opt = el('option');
      opt.value = r.v;
      opt.textContent = r.l;
      newRoleSel.appendChild(opt);
    });

    var createAccountBtn = el('button', 'btn btn-primary', 'إنشاء الحساب وتفعيله');
    createAccountBtn.type = 'button';

    createBox.appendChild(
      makeFieldGroup(
        'اسم المستخدم',
        newUsernameIn,
        'أحرف إنجليزية وأرقام أو (. _ -) بدون مسافات (3 خانات فأكثر).'
      )
    );
    createBox.appendChild(makeFieldGroup('كلمة المرور', newPassIn));
    createBox.appendChild(makeFieldGroup('الصلاحية', newRoleSel));
    createBox.appendChild(createAccountBtn);
    card.appendChild(createBox);

    var staffListWrap = el('div', 'editor-list');
    card.appendChild(staffListWrap);

    function loadAndRenderStaff() {
      clearNode(staffListWrap);
      staffListWrap.appendChild(el('p', 'field-hint', 'جارٍ تحميل قائمة الحسابات المفعّلة...'));
      window.GRANTS_FIREBASE.listStaffMembers()
        .then(function (admins) {
          clearNode(staffListWrap);

          staffListWrap.appendChild(el('h4', 'editor-subtitle', 'الحسابات المفعّلة'));
          if (!admins.length) {
            staffListWrap.appendChild(el('p', 'field-hint', 'لا توجد حسابات مسجلة.'));
          } else {
            admins.forEach(function (adm) {
              var row = el('div', 'editor-inline-row');
              var displayName = adm.username || (adm.email ? adm.email.split('@')[0] : adm.uid);
              var info = el(
                'span',
                'bar-label',
                displayName + ' — ' + (adm.role === 'super_admin' ? 'سوبر أدمن' : 'أدمن عادي')
              );
              row.appendChild(info);

              if (!currentUser || adm.uid !== currentUser.uid) {
                var toggleRoleBtn = el(
                  'button',
                  'btn btn-secondary',
                  adm.role === 'super_admin' ? 'تحويل لأدمن عادي' : 'ترقية لسوبر أدمن'
                );
                toggleRoleBtn.type = 'button';
                toggleRoleBtn.addEventListener('click', function () {
                  var nextRole = adm.role === 'super_admin' ? 'admin' : 'super_admin';
                  window.GRANTS_FIREBASE.updateStaffRole(adm.uid, nextRole).then(loadAndRenderStaff);
                });

                var revokeBtn = el('button', 'btn btn-danger', 'إيقاف الصلاحية');
                revokeBtn.type = 'button';
                revokeBtn.addEventListener('click', function () {
                  window.GRANTS_FIREBASE.revokeStaffMember(adm.uid).then(loadAndRenderStaff);
                });

                row.appendChild(toggleRoleBtn);
                row.appendChild(revokeBtn);
              } else {
                row.appendChild(el('span', 'field-hint', '(حسابك الحالي)'));
              }
              staffListWrap.appendChild(row);
            });
          }
        })
        .catch(function (err) {
          clearNode(staffListWrap);
          staffListWrap.appendChild(el('p', 'field-error', 'تعذر تحميل الصلاحيات: ' + (err.message || '')));
        });
    }

    createAccountBtn.addEventListener('click', function () {
      var uname = newUsernameIn.value.trim();
      var pass = newPassIn.value;
      if (!uname || !pass) {
        showInlineStatus(statusBox, 'يرجى إدخال اسم المستخدم وكلمة المرور.', true);
        return;
      }
      createAccountBtn.disabled = true;
      window.GRANTS_FIREBASE.createStaffAccount(uname, pass, newRoleSel.value)
        .then(function (created) {
          createAccountBtn.disabled = false;
          newUsernameIn.value = '';
          newPassIn.value = '';
          showInlineStatus(
            statusBox,
            'تم إنشاء الحساب (' + created.username + ') وتفعيل صلاحيته فوراً.',
            false
          );
          loadAndRenderStaff();
        })
        .catch(function (err) {
          createAccountBtn.disabled = false;
          showInlineStatus(
            statusBox,
            window.GRANTS_FIREBASE.formatAuthErrorArabic(err),
            true
          );
        });
    });

    loadAndRenderStaff();

    // تغيير كلمة المرور للحساب الحالي
    var passBox = el('div', 'editor-subbox');
    passBox.appendChild(el('strong', '', 'تغيير كلمة المرور لحسابك الحالي'));
    var myNewPass1 = el('input', 'field-control');
    myNewPass1.type = 'password';
    myNewPass1.autocomplete = 'new-password';
    myNewPass1.placeholder = 'كلمة المرور الجديدة (8 خانات فأكثر)';

    var myNewPass2 = el('input', 'field-control');
    myNewPass2.type = 'password';
    myNewPass2.autocomplete = 'new-password';
    myNewPass2.placeholder = 'تأكيد كلمة المرور الجديدة';

    var updatePassBtn = el('button', 'btn btn-secondary', 'تحديث كلمة المرور');
    updatePassBtn.type = 'button';
    updatePassBtn.addEventListener('click', function () {
      if (myNewPass1.value !== myNewPass2.value) {
        showInlineStatus(statusBox, 'كلمتا المرور غير متطابقتين.', true);
        return;
      }
      updatePassBtn.disabled = true;
      window.GRANTS_FIREBASE.changeMyPassword(myNewPass1.value)
        .then(function () {
          updatePassBtn.disabled = false;
          myNewPass1.value = '';
          myNewPass2.value = '';
          showInlineStatus(statusBox, 'تم تحديث كلمة المرور بنجاح.', false);
        })
        .catch(function (err) {
          updatePassBtn.disabled = false;
          showInlineStatus(
            statusBox,
            window.GRANTS_FIREBASE.formatAuthErrorArabic(err),
            true
          );
        });
    });
    passBox.appendChild(makeFieldGroup('كلمة المرور الجديدة', myNewPass1));
    passBox.appendChild(makeFieldGroup('تأكيد كلمة المرور الجديدة', myNewPass2));
    passBox.appendChild(updatePassBtn);
    card.appendChild(passBox);

    // تصدير واستعادة الإعدادات الافتراضية
    var backupBox = el('div', 'editor-subbox');
    backupBox.appendChild(el('strong', '', 'النسخ الاحتياطي واستعادة الإعدادات'));

    var exportDataBtn = el('button', 'btn btn-gold', 'تنزيل نسخة ملف data.js الحالية');
    exportDataBtn.type = 'button';
    exportDataBtn.addEventListener('click', function () {
      var content =
        'window.GRANTS_CALCULATOR_DATA = ' +
        JSON.stringify(window.GRANTS_CALCULATOR_DATA, null, 2) +
        ';\n';
      var blob = new Blob([content], { type: 'application/javascript;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'data.js';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 500);
    });
    backupBox.appendChild(exportDataBtn);

    var resetConfirm = false;
    var restoreDefaultsBtn = el('button', 'btn btn-danger', 'استعادة الإعدادات الافتراضية للحاسبة');
    restoreDefaultsBtn.type = 'button';
    restoreDefaultsBtn.addEventListener('click', function () {
      if (!resetConfirm) {
        resetConfirm = true;
        restoreDefaultsBtn.textContent = 'اضغط مرة أخرى لتأكيد استعادة الافتراضي';
        return;
      }
      window.GRANTS_CONFIG_STORE.clearOverrides()
        .then(function () {
          showInlineStatus(statusBox, 'تمت استعادة الإعدادات الافتراضية في قاعدة البيانات.', false);
          renderPortalView();
        })
        .catch(function (err) {
          showInlineStatus(statusBox, 'تعذر الاستعادة: ' + (err.message || ''), true);
        });
    });
    backupBox.appendChild(restoreDefaultsBtn);

    card.appendChild(statusBox);
    card.appendChild(backupBox);
    return card;
  }

  function renderAuthScreen() {
    clearNode(adminRoot);
    var wrapper = el('div', 'admin-auth-wrap');
    var card = el('div', 'admin-auth-card');

    if (!authReady || (!currentUser && !bootstrapChecked)) {
      card.appendChild(el('h1', 'admin-auth-title', 'جارٍ التحقق من حالة البوابة...'));
      wrapper.appendChild(card);
      adminRoot.appendChild(wrapper);
      return;
    }

    if (currentUser && !currentRole) {
      card.appendChild(el('h1', 'admin-auth-title', 'الحساب غير مفعّل'));
      card.appendChild(
        el(
          'p',
          'panel-subheading',
          'تم إيقاف صلاحية هذا الحساب أو لا يملك صلاحية دخول إلى لوحة الإدارة.'
        )
      );
      var unauthActions = el('div', 'admin-auth-actions');
      var signOutBtn = el('button', 'btn btn-primary', 'تسجيل الخروج');
      signOutBtn.type = 'button';
      signOutBtn.addEventListener('click', function () {
        window.GRANTS_FIREBASE.logOut();
      });
      var backBtn1 = el('button', 'btn btn-secondary', 'العودة للحاسبة');
      backBtn1.type = 'button';
      backBtn1.addEventListener('click', exitToPublicCalculator);
      unauthActions.appendChild(signOutBtn);
      unauthActions.appendChild(backBtn1);
      card.appendChild(unauthActions);
      wrapper.appendChild(card);
      adminRoot.appendChild(wrapper);
      return;
    }

    // الإعداد الأولي لحساب السوبر أدمن عند أول دخول على الإطلاق
    if (!isBootstrapped) {
      card.appendChild(el('h1', 'admin-auth-title', 'تجهيز حساب السوبر أدمن لأول مرة'));
      card.appendChild(
        el(
          'p',
          'panel-subheading',
          'أنشئ اسم المستخدم وكلمة المرور الخاصة بالسوبر أدمن. بعد الحفظ يتم إغلاق شاشة التجهيز تلقائياً.'
        )
      );

      var setupForm = el('form', 'calc-form');
      var setupUserIn = el('input', 'field-control');
      setupUserIn.type = 'text';
      setupUserIn.autocomplete = 'username';
      setupUserIn.placeholder = 'مثال: lajneh_super';

      var setupPassIn = el('input', 'field-control');
      setupPassIn.type = 'password';
      setupPassIn.autocomplete = 'new-password';
      setupPassIn.placeholder = '8 أحرف أو أرقام على الأقل';

      var setupPassConfirmIn = el('input', 'field-control');
      setupPassConfirmIn.type = 'password';
      setupPassConfirmIn.autocomplete = 'new-password';
      setupPassConfirmIn.placeholder = 'أعد إدخال كلمة المرور';

      var setupErr = el('p', 'field-error is-hidden');
      var setupBtn = el('button', 'btn btn-primary', 'إنشاء حساب السوبر أدمن والدخول');
      setupBtn.type = 'submit';

      var backBtnSetup = el('button', 'btn btn-secondary', 'العودة للحاسبة');
      backBtnSetup.type = 'button';
      backBtnSetup.addEventListener('click', exitToPublicCalculator);

      setupForm.appendChild(
        makeFieldGroup(
          'اسم مستخدم السوبر أدمن',
          setupUserIn,
          'أحرف إنجليزية وأرقام أو (. _ -) بدون مسافات.'
        )
      );
      setupForm.appendChild(makeFieldGroup('كلمة المرور', setupPassIn));
      setupForm.appendChild(makeFieldGroup('تأكيد كلمة المرور', setupPassConfirmIn));
      setupForm.appendChild(setupErr);

      var setupActions = el('div', 'admin-auth-actions');
      setupActions.appendChild(setupBtn);
      setupActions.appendChild(backBtnSetup);
      setupForm.appendChild(setupActions);

      setupForm.addEventListener('submit', function (e) {
        e.preventDefault();
        setupErr.classList.add('is-hidden');
        if (setupPassIn.value !== setupPassConfirmIn.value) {
          setupErr.textContent = 'كلمتا المرور غير متطابقتين.';
          setupErr.classList.remove('is-hidden');
          return;
        }
        setupBtn.disabled = true;
        isBootstrappingNow = true;
        window.GRANTS_FIREBASE.bootstrapFirstSuperAdmin(setupUserIn.value, setupPassIn.value)
          .then(function (profile) {
            isBootstrappingNow = false;
            isBootstrapped = true;
            bootstrapChecked = true;
            authReady = true;
            currentRole = profile.role;
            currentUsername = profile.username;
            renderPortalView();
          })
          .catch(function (err) {
            isBootstrappingNow = false;
            setupBtn.disabled = false;
            setupErr.textContent = window.GRANTS_FIREBASE.formatAuthErrorArabic(err);
            setupErr.classList.remove('is-hidden');
          });
      });

      card.appendChild(setupForm);
      wrapper.appendChild(card);
      adminRoot.appendChild(wrapper);
      return;
    }

    // شاشة تسجيل الدخول باسم المستخدم وكلمة المرور (أدمن أو سوبر أدمن)
    card.appendChild(el('h1', 'admin-auth-title', 'الدخول إلى بوابة الإدارة'));
    card.appendChild(
      el(
        'p',
        'panel-subheading',
        'أدخل اسم المستخدم وكلمة المرور لفتح لوحة الأدمن أو السوبر أدمن.'
      )
    );

    var loginForm = el('form', 'calc-form');
    var userIn = el('input', 'field-control');
    userIn.type = 'text';
    userIn.autocomplete = 'username';
    userIn.placeholder = 'اسم المستخدم';

    var passIn = el('input', 'field-control');
    passIn.type = 'password';
    passIn.autocomplete = 'current-password';
    passIn.placeholder = 'كلمة المرور';

    var loginErr = el('p', 'field-error is-hidden');
    var loginBtn = el('button', 'btn btn-primary', 'تسجيل الدخول');
    loginBtn.type = 'submit';

    var backLinkBtn = el('button', 'btn btn-secondary', 'العودة للحاسبة');
    backLinkBtn.type = 'button';
    backLinkBtn.addEventListener('click', exitToPublicCalculator);

    loginForm.appendChild(makeFieldGroup('اسم المستخدم', userIn));
    loginForm.appendChild(makeFieldGroup('كلمة المرور', passIn));
    loginForm.appendChild(loginErr);

    var loginActions = el('div', 'admin-auth-actions');
    loginActions.appendChild(loginBtn);
    loginActions.appendChild(backLinkBtn);
    loginForm.appendChild(loginActions);

    loginForm.addEventListener('submit', function (e) {
      e.preventDefault();
      loginErr.classList.add('is-hidden');
      loginBtn.disabled = true;
      window.GRANTS_FIREBASE.signInWithUsernamePassword(userIn.value, passIn.value).catch(function (err) {
        loginBtn.disabled = false;
        loginErr.textContent = window.GRANTS_FIREBASE.formatAuthErrorArabic(err);
        loginErr.classList.remove('is-hidden');
      });
    });

    card.appendChild(loginForm);
    wrapper.appendChild(card);
    adminRoot.appendChild(wrapper);
  }

  function renderPortalView() {
    if (!authReady || !currentUser || !currentRole) {
      renderAuthScreen();
      return;
    }

    clearNode(adminRoot);
    var isSuper = currentRole === 'super_admin';

    var header = el('header', 'site-header');
    var headerInner = el('div', 'header-inner admin-header-row');

    var titleWrap = el('div');
    titleWrap.appendChild(
      el(
        'h1',
        'site-title',
        isSuper ? 'لوحة السوبر أدمن — التحليلات والتحكم الكامل' : 'لوحة الأدمن — التحليلات العامة'
      )
    );
    titleWrap.appendChild(
      el(
        'p',
        'site-subtitle',
        'الحساب: ' +
          (currentUsername || (currentUser.email ? currentUser.email.split('@')[0] : '')) +
          ' · ' +
          (isSuper
            ? 'صلاحيات كاملة لتعديل القواعد والمؤسسات وإدارة الحسابات.'
            : 'عرض الإحصائيات العامة للزيارات والعمليات الحسابية فقط.')
      )
    );

    var headerActions = el('div', 'admin-header-actions');
    var calcBtn = el('button', 'btn btn-gold', 'فتح الحاسبة');
    calcBtn.type = 'button';
    calcBtn.addEventListener('click', exitToPublicCalculator);

    var logoutBtn = el('button', 'btn btn-secondary', 'تسجيل الخروج');
    logoutBtn.type = 'button';
    logoutBtn.addEventListener('click', function () {
      window.GRANTS_FIREBASE.logOut();
    });

    headerActions.appendChild(calcBtn);
    headerActions.appendChild(logoutBtn);
    headerInner.appendChild(titleWrap);
    headerInner.appendChild(headerActions);
    header.appendChild(headerInner);
    adminRoot.appendChild(header);

    var main = el('main', 'page-container');

    if (isSuper) {
      var tabsBar = el('nav', 'admin-tabs');
      var tabs = [
        { id: 'analytics', label: 'التحليلات العامة' },
        { id: 'texts', label: 'النصوص والتنويهات' },
        { id: 'scoring', label: 'المعادلات والنقاط' },
        { id: 'institutions', label: 'المؤسسات والفروع' },
        { id: 'conditions', label: 'الشروط والألوية' },
        { id: 'staff', label: 'الحسابات والنسخ الاحتياطي' },
      ];

      tabs.forEach(function (tab) {
        var btn = el(
          'button',
          activeTab === tab.id ? 'admin-tab is-active' : 'admin-tab',
          tab.label
        );
        btn.type = 'button';
        btn.addEventListener('click', function () {
          activeTab = tab.id;
          renderPortalView();
        });
        tabsBar.appendChild(btn);
      });
      main.appendChild(tabsBar);

      if (activeTab === 'analytics') {
        main.appendChild(buildAnalyticsSection(true));
      } else if (activeTab === 'texts') {
        main.appendChild(buildTextsEditorTab());
      } else if (activeTab === 'scoring') {
        main.appendChild(buildScoringEditorTab());
      } else if (activeTab === 'institutions') {
        main.appendChild(buildInstitutionsEditorTab());
      } else if (activeTab === 'conditions') {
        main.appendChild(buildConditionsAndRegionsTab());
      } else if (activeTab === 'staff') {
        main.appendChild(buildStaffAndBackupTab());
      }
    } else {
      // الأدمن العادي: التحليلات العامة فقط
      main.appendChild(buildAnalyticsSection(false));
    }

    adminRoot.appendChild(main);
  }

  function ensureBootstrapChecked() {
    if (!window.GRANTS_FIREBASE || bootstrapChecked) {
      return;
    }
    window.GRANTS_FIREBASE.isSystemBootstrapped()
      .then(function (flag) {
        isBootstrapped = Boolean(flag);
        bootstrapChecked = true;
        if (isPortalRoute()) {
          renderPortalView();
        }
      })
      .catch(function () {
        isBootstrapped = true;
        bootstrapChecked = true;
        if (isPortalRoute()) {
          renderPortalView();
        }
      });
  }

  function syncPortalVisibility() {
    if (isPortalRoute()) {
      publicShell.classList.add('is-hidden');
      adminRoot.classList.remove('is-hidden');
      ensureBootstrapChecked();
      renderPortalView();
    } else {
      adminRoot.classList.add('is-hidden');
      publicShell.classList.remove('is-hidden');
    }
  }

  if (window.GRANTS_FIREBASE) {
    window.GRANTS_FIREBASE.subscribeAuth(function (user) {
      currentUser = user;
      if (!user) {
        authReady = true;
        currentRole = null;
        currentUsername = '';
        if (isPortalRoute()) {
          ensureBootstrapChecked();
          renderPortalView();
        }
        return;
      }
      if (isBootstrappingNow) {
        return;
      }
      authReady = false;
      if (isPortalRoute()) {
        renderPortalView();
      }
      window.GRANTS_FIREBASE.resolveUserProfile(user)
        .then(function (profile) {
          authReady = true;
          currentRole = profile ? profile.role : null;
          currentUsername = profile ? profile.username : '';
          isBootstrapped = true;
          bootstrapChecked = true;
          if (isPortalRoute()) {
            renderPortalView();
          }
        })
        .catch(function () {
          authReady = true;
          currentRole = null;
          currentUsername = '';
          if (isPortalRoute()) {
            renderPortalView();
          }
        });
    });
  } else {
    authReady = true;
    bootstrapChecked = true;
  }

  window.addEventListener('hashchange', syncPortalVisibility);
  syncPortalVisibility();
})();
