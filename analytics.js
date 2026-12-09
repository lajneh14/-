(function () {
  'use strict';

  var ANALYTICS_KEY = 'gc_analytics_v1';
  var VISITOR_KEY = 'gc_visitor_id_v1';
  var SESSION_KEY = 'gc_session_id_v1';
  var OVERRIDES_KEY = 'gc_config_overrides_v1';

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // حفظ نسخة أصلية قبل تطبيق أي تعديلات للسوبر أدمن
  if (window.GRANTS_CALCULATOR_DATA && !window.GRANTS_DEFAULT_DATA) {
    window.GRANTS_DEFAULT_DATA = deepClone(window.GRANTS_CALCULATOR_DATA);
  }

  function applyConfigOverrides() {
    if (!window.GRANTS_DEFAULT_DATA) {
      return;
    }
    var base = deepClone(window.GRANTS_DEFAULT_DATA);
    try {
      var raw = localStorage.getItem(OVERRIDES_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.meta) base.meta = Object.assign({}, base.meta, parsed.meta);
          if (typeof parsed.foreignGeoPoints !== 'undefined') base.foreignGeoPoints = parsed.foreignGeoPoints;
          if (parsed.foreignIncompleteMessage) base.foreignIncompleteMessage = parsed.foreignIncompleteMessage;
          if (Array.isArray(parsed.regions)) base.regions = parsed.regions;
          if (Array.isArray(parsed.institutions)) base.institutions = parsed.institutions;
          if (parsed.scoring) base.scoring = parsed.scoring;
          if (Array.isArray(parsed.eligibilityConditions)) base.eligibilityConditions = parsed.eligibilityConditions;
        }
      }
    } catch (e) {
      // تجاهل أي بيانات تالفة والاعتماد على النسخة الافتراضية
    }
    window.GRANTS_CALCULATOR_DATA = base;
  }

  function saveConfigOverrides(newData) {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(newData));
    applyConfigOverrides();
  }

  function clearConfigOverrides() {
    localStorage.removeItem(OVERRIDES_KEY);
    applyConfigOverrides();
  }

  function createEmptyStats() {
    return {
      totalVisits: 0,
      uniqueVisitorIds: {},
      uniqueVisitorsCount: 0,
      sessionsCount: 0,
      devices: { mobile: 0, desktop: 0 },
      totalCalculateClicks: 0,
      successfulCalculations: 0,
      failedCalculations: 0,
      byCertificate: { jordanian: 0, non_jordanian: 0 },
      byInstitutionType: { university: 0, college: 0 },
      byInstitution: {},
      byBranch: {},
      byStudentStatus: { freshman: 0, continuing: 0 },
      byMajor: { medicine_dentistry: 0, other: 0 },
      byDistrict: {},
      byGovernorate: {},
      byRegion: {},
      bySiblings: { none: 0, '1': 0, '2': 0, '3plus': 0 },
      byAid: { yes: 0, no: 0 },
      byHumanitarian: {},
      scoreStats: {
        sum: 0,
        count: 0,
        min: null,
        max: null,
        buckets: {
          under400: 0,
          from400to599: 0,
          from600to799: 0,
          from800to1000: 0,
          above1000: 0,
        },
      },
      actions: {
        print: 0,
        download: 0,
        reset: 0,
        eligibility: 0,
      },
      daily: {},
      recentLogs: [],
    };
  }

  function loadStats() {
    try {
      var raw = localStorage.getItem(ANALYTICS_KEY);
      if (!raw) {
        return createEmptyStats();
      }
      var parsed = JSON.parse(raw);
      return Object.assign(createEmptyStats(), parsed || {});
    } catch (e) {
      return createEmptyStats();
    }
  }

  function saveStats(stats) {
    try {
      localStorage.setItem(ANALYTICS_KEY, JSON.stringify(stats));
    } catch (e) {
      // تجاوز أخطاء المساحة إن وجدت
    }
  }

  function todayKey() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function ensureDay(stats, key) {
    if (!stats.daily[key]) {
      stats.daily[key] = { visits: 0, calculations: 0 };
    }
  }

  function incMap(mapObj, key) {
    if (!key) return;
    mapObj[key] = (mapObj[key] || 0) + 1;
  }

  function generateVisitorId() {
    if (window.crypto && window.crypto.getRandomValues) {
      var arr = new Uint32Array(4);
      window.crypto.getRandomValues(arr);
      return Array.from(arr, function (n) {
        return n.toString(16);
      }).join('');
    }
    return String(Date.now()) + '_' + Math.random().toString(16).slice(2);
  }

  function trackVisit() {
    var stats = loadStats();
    stats.totalVisits += 1;

    var visitorId = localStorage.getItem(VISITOR_KEY);
    if (!visitorId) {
      visitorId = generateVisitorId();
      localStorage.setItem(VISITOR_KEY, visitorId);
    }
    if (!stats.uniqueVisitorIds[visitorId]) {
      stats.uniqueVisitorIds[visitorId] = true;
      stats.uniqueVisitorsCount = Object.keys(stats.uniqueVisitorIds).length;
    }

    if (!sessionStorage.getItem(SESSION_KEY)) {
      sessionStorage.setItem(SESSION_KEY, '1');
      stats.sessionsCount += 1;
    }

    if (window.innerWidth < 768) {
      stats.devices.mobile += 1;
    } else {
      stats.devices.desktop += 1;
    }

    var day = todayKey();
    ensureDay(stats, day);
    stats.daily[day].visits += 1;

    saveStats(stats);
  }

  function trackCalculateStart() {
    var stats = loadStats();
    stats.totalCalculateClicks += 1;
    saveStats(stats);
  }

  function trackCalculateError() {
    var stats = loadStats();
    stats.failedCalculations += 1;
    saveStats(stats);
  }

  function trackCalculateSuccess(input, result) {
    var stats = loadStats();
    stats.successfulCalculations += 1;

    var day = todayKey();
    ensureDay(stats, day);
    stats.daily[day].calculations += 1;

    if (input.certificateType === 'jordanian') {
      stats.byCertificate.jordanian += 1;
    } else {
      stats.byCertificate.non_jordanian += 1;
    }

    if (input.institutionType === 'university') {
      stats.byInstitutionType.university += 1;
    } else {
      stats.byInstitutionType.college += 1;
    }

    if (input.institution) {
      incMap(stats.byInstitution, input.institution.name);
    }
    if (input.branch) {
      incMap(stats.byBranch, input.branch.name);
    }

    if (input.studentStatus === 'freshman') {
      stats.byStudentStatus.freshman += 1;
    } else {
      stats.byStudentStatus.continuing += 1;
    }

    if (input.studentStatus === 'continuing' && input.institutionType === 'university') {
      if (input.majorType === 'medicine_dentistry') {
        stats.byMajor.medicine_dentistry += 1;
      } else {
        stats.byMajor.other += 1;
      }
    }

    if (input.schoolDistrictObj) {
      incMap(stats.byDistrict, input.schoolDistrictObj.district);
      incMap(stats.byGovernorate, input.schoolDistrictObj.governorate);
      incMap(stats.byRegion, input.schoolDistrictObj.region);
    }

    if (input.hasSiblings === 'no') {
      stats.bySiblings.none += 1;
    } else if (input.siblingsOption) {
      incMap(stats.bySiblings, input.siblingsOption.value);
    }

    if (input.hasAid === 'yes') {
      stats.byAid.yes += 1;
    } else {
      stats.byAid.no += 1;
    }

    if (input.humanitarian) {
      incMap(stats.byHumanitarian, input.humanitarian.label);
    }

    var trackedScore = result.isGeoMissing ? result.knownSubtotal : result.grandTotal;
    if (typeof trackedScore === 'number' && !result.isGeoMissing) {
      stats.scoreStats.sum += trackedScore;
      stats.scoreStats.count += 1;
      stats.scoreStats.min =
        stats.scoreStats.min === null ? trackedScore : Math.min(stats.scoreStats.min, trackedScore);
      stats.scoreStats.max =
        stats.scoreStats.max === null ? trackedScore : Math.max(stats.scoreStats.max, trackedScore);

      if (trackedScore < 400) {
        stats.scoreStats.buckets.under400 += 1;
      } else if (trackedScore < 600) {
        stats.scoreStats.buckets.from400to599 += 1;
      } else if (trackedScore < 800) {
        stats.scoreStats.buckets.from600to799 += 1;
      } else if (trackedScore <= 1000) {
        stats.scoreStats.buckets.from800to1000 += 1;
      } else {
        stats.scoreStats.buckets.above1000 += 1;
      }
    }

    stats.recentLogs.unshift({
      timestamp: new Date().toISOString(),
      certificateType: input.certificateType,
      district: input.schoolDistrictObj ? input.schoolDistrictObj.district : 'لواء اعتباري',
      institutionName: input.institution ? input.institution.name : '',
      branchName: input.branch ? input.branch.name : '',
      studentStatus: input.studentStatus,
      gpa: input.gpa,
      total: result.isGeoMissing ? result.knownSubtotal : result.grandTotal,
      baseTotal: result.baseTotal,
      hasHumanitarian: result.hasHumanitarian,
      isGeoMissing: result.isGeoMissing,
    });
    if (stats.recentLogs.length > 60) {
      stats.recentLogs = stats.recentLogs.slice(0, 60);
    }

    saveStats(stats);
  }

  function trackAction(actionName) {
    var stats = loadStats();
    if (typeof stats.actions[actionName] === 'number') {
      stats.actions[actionName] += 1;
      saveStats(stats);
    }
  }

  function resetStats() {
    saveStats(createEmptyStats());
  }

  applyConfigOverrides();

  window.GRANTS_ANALYTICS = {
    trackVisit: trackVisit,
    trackCalculateStart: trackCalculateStart,
    trackCalculateError: trackCalculateError,
    trackCalculateSuccess: trackCalculateSuccess,
    trackAction: trackAction,
    getStats: loadStats,
    resetStats: resetStats,
  };

  window.GRANTS_CONFIG_STORE = {
    applyOverrides: applyConfigOverrides,
    saveOverrides: saveConfigOverrides,
    clearOverrides: clearConfigOverrides,
  };
})();
