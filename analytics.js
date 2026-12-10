(function () {
  'use strict';

  var VISITOR_KEY = 'gc_visitor_id_v1';
  var OVERRIDES_KEY = 'gc_config_overrides_v1';

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  if (window.GRANTS_CALCULATOR_DATA && !window.GRANTS_DEFAULT_DATA) {
    window.GRANTS_DEFAULT_DATA = deepClone(window.GRANTS_CALCULATOR_DATA);
  }

  function applyConfigObject(parsed) {
    if (!window.GRANTS_DEFAULT_DATA) {
      return;
    }
    var base = deepClone(window.GRANTS_DEFAULT_DATA);
    if (parsed && typeof parsed === 'object') {
      if (parsed.meta) base.meta = Object.assign({}, base.meta, parsed.meta);
      if (typeof parsed.foreignGeoPoints !== 'undefined') base.foreignGeoPoints = parsed.foreignGeoPoints;
      if (parsed.foreignIncompleteMessage) base.foreignIncompleteMessage = parsed.foreignIncompleteMessage;
      if (Array.isArray(parsed.regions)) base.regions = parsed.regions;
      if (Array.isArray(parsed.institutions)) base.institutions = parsed.institutions;
      if (parsed.scoring) base.scoring = parsed.scoring;
      if (Array.isArray(parsed.eligibilityConditions)) base.eligibilityConditions = parsed.eligibilityConditions;
      if (Array.isArray(parsed.socialLinks)) base.socialLinks = parsed.socialLinks;
      if (parsed.layout && typeof parsed.layout === 'object') {
        base.layout = Object.assign({}, base.layout || {}, parsed.layout);
      }
    }
    window.GRANTS_CALCULATOR_DATA = base;
  }

  function applyLocalCacheOverrides() {
    try {
      var raw = localStorage.getItem(OVERRIDES_KEY);
      if (raw) {
        applyConfigObject(JSON.parse(raw));
      } else {
        applyConfigObject(null);
      }
    } catch (e) {
      applyConfigObject(null);
    }
  }

  async function syncRemoteConfigOnBoot() {
    if (!window.GRANTS_FIREBASE) return;
    try {
      var results = await Promise.all([
        window.GRANTS_FIREBASE.loadRemoteCalculatorConfig(),
        typeof window.GRANTS_FIREBASE.loadEmergencyState === 'function'
          ? window.GRANTS_FIREBASE.loadEmergencyState()
          : Promise.resolve(null),
      ]);
      var remoteData = results[0];
      var emergencyState = results[1];

      if (emergencyState && typeof window.APPLY_MAINTENANCE_STATE === 'function') {
        window.APPLY_MAINTENANCE_STATE(emergencyState);
      }

      if (remoteData) {
        applyConfigObject(remoteData);
        try {
          localStorage.setItem(OVERRIDES_KEY, JSON.stringify(window.GRANTS_CALCULATOR_DATA));
        } catch (e) {}
        if (typeof window.REBUILD_CALCULATOR_UI === 'function') {
          window.REBUILD_CALCULATOR_UI();
        }
      }
    } catch (e) {
      // الاعتماد على النسخة الافتراضية أو المحلية عند تعذر الاتصال
    }
  }

  async function saveConfigOverrides(newData, auditMeta) {
    var previousConfig = deepClone(window.GRANTS_CALCULATOR_DATA);
    var isRootActor = Boolean(auditMeta && auditMeta.isRootActor);
    var safeData = deepClone(newData);
    if (!isRootActor && previousConfig && previousConfig.layout) {
      safeData.layout = deepClone(previousConfig.layout);
    }
    applyConfigObject(safeData);
    try {
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(window.GRANTS_CALCULATOR_DATA));
    } catch (e) {}
    if (window.GRANTS_FIREBASE) {
      if (typeof window.GRANTS_FIREBASE.saveConfigWithSnapshotAndAudit === 'function') {
        await window.GRANTS_FIREBASE.saveConfigWithSnapshotAndAudit({
          previousConfig: previousConfig,
          nextConfig: window.GRANTS_CALCULATOR_DATA,
          actionType: (auditMeta && auditMeta.actionType) || 'config_update',
          section: (auditMeta && auditMeta.section) || 'إعدادات الحاسبة',
          summary: (auditMeta && auditMeta.summary) || 'تعديل إعدادات الحاسبة',
          isRootActor: isRootActor,
        });
      } else {
        await window.GRANTS_FIREBASE.saveRemoteCalculatorConfig(window.GRANTS_CALCULATOR_DATA);
      }
    }
  }

  async function clearConfigOverrides(auditMeta) {
    var previousConfig = deepClone(window.GRANTS_CALCULATOR_DATA);
    var isRootActor = Boolean(auditMeta && auditMeta.isRootActor);
    try {
      localStorage.removeItem(OVERRIDES_KEY);
    } catch (e) {}
    applyConfigObject(null);
    if (!isRootActor && previousConfig && previousConfig.layout) {
      window.GRANTS_CALCULATOR_DATA.layout = deepClone(previousConfig.layout);
      try {
        localStorage.setItem(OVERRIDES_KEY, JSON.stringify(window.GRANTS_CALCULATOR_DATA));
      } catch (e) {}
    }
    if (window.GRANTS_FIREBASE) {
      if (typeof window.GRANTS_FIREBASE.saveConfigWithSnapshotAndAudit === 'function') {
        await window.GRANTS_FIREBASE.saveConfigWithSnapshotAndAudit({
          previousConfig: previousConfig,
          nextConfig: window.GRANTS_CALCULATOR_DATA,
          actionType: 'config_reset_defaults',
          section: (auditMeta && auditMeta.section) || 'النسخ الاحتياطي',
          summary: (auditMeta && auditMeta.summary) || 'استعادة الإعدادات الافتراضية للحاسبة',
          isRootActor: isRootActor,
        });
      } else {
        await window.GRANTS_FIREBASE.saveRemoteCalculatorConfig(window.GRANTS_CALCULATOR_DATA);
      }
    }
  }

  function getOrCreateVisitorKey() {
    try {
      var existing = localStorage.getItem(VISITOR_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        return existing;
      }
      var id = '';
      if (window.crypto && window.crypto.getRandomValues) {
        var arr = new Uint32Array(2);
        window.crypto.getRandomValues(arr);
        id = ('v_' + arr[0].toString(36) + arr[1].toString(36) + '00000000').slice(0, 24);
      } else {
        id = ('v_' + Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 24);
      }
      localStorage.setItem(VISITOR_KEY, id);
      return id;
    } catch (e) {
      return 'v_anon_session_01';
    }
  }

  function getDeviceKind() {
    return window.innerWidth < 768 ? 'mobile' : 'desktop';
  }

  function sendEvent(payload) {
    if (!window.GRANTS_FIREBASE) return;
    var full = Object.assign(
      {
        device: getDeviceKind(),
        visitorKey: getOrCreateVisitorKey(),
      },
      payload
    );
    window.GRANTS_FIREBASE.recordAnalyticsEvent(full).catch(function () {
      // عدم تعطيل واجهة الطالب عند أي خطأ شبكي عابر
    });
  }

  function trackVisit() {
    sendEvent({ eventType: 'visit' });
  }

  function trackCalculateStart() {
    sendEvent({ eventType: 'calc_start' });
  }

  function trackCalculateError() {
    sendEvent({ eventType: 'calc_error' });
  }

  function trackCalculateSuccess(input, result) {
    sendEvent({
      eventType: 'calc_success',
      certificateType: input.certificateType,
      institutionType: input.institutionType,
      institutionName: input.institution ? input.institution.name : '',
      branchName: input.branch ? input.branch.name : '',
      studentStatus: input.studentStatus,
      majorType:
        input.studentStatus === 'continuing' && input.institutionType === 'university'
          ? input.majorType || 'other'
          : 'none',
      district: input.schoolDistrictObj ? input.schoolDistrictObj.district : 'لواء اعتباري',
      governorate: input.schoolDistrictObj ? input.schoolDistrictObj.governorate : 'غير محدد',
      region: input.schoolDistrictObj ? input.schoolDistrictObj.region : 'غير محدد',
      siblingsCount:
        input.hasSiblings === 'no'
          ? 'none'
          : input.siblingsOption
          ? input.siblingsOption.value
          : 'none',
      hasAid: input.hasAid,
      humanitarianLabel: input.humanitarian ? input.humanitarian.label : 'لا يوجد',
      gpa: input.gpa,
      totalScore: result.isGeoMissing ? result.knownSubtotal : result.grandTotal,
      baseScore: typeof result.baseTotal === 'number' ? result.baseTotal : result.knownSubtotal,
      isGeoMissing: Boolean(result.isGeoMissing),
    });
  }

  function trackAction(actionName) {
    var allowed = { print: true, download: true, reset: true, eligibility: true };
    if (!allowed[actionName]) return;
    sendEvent({ eventType: actionName });
  }

  applyLocalCacheOverrides();
  syncRemoteConfigOnBoot();

  window.GRANTS_ANALYTICS = {
    trackVisit: trackVisit,
    trackCalculateStart: trackCalculateStart,
    trackCalculateError: trackCalculateError,
    trackCalculateSuccess: trackCalculateSuccess,
    trackAction: trackAction,
  };

  window.GRANTS_CONFIG_STORE = {
    applyOverrides: applyLocalCacheOverrides,
    syncRemoteConfig: syncRemoteConfigOnBoot,
    saveOverrides: saveConfigOverrides,
    clearOverrides: clearConfigOverrides,
  };
})();
