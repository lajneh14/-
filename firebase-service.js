import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  collection,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  getCountFromServer,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from './firebase-applet-config.json';

var BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'lajneh14@gmail.com';

var app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export var db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export var auth = getAuth(app);
export var googleProvider = new GoogleAuthProvider();

export var OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  var user = auth.currentUser;
  var errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user ? user.uid : null,
      email: user ? user.email : null,
      emailVerified: user ? user.emailVerified : null,
      isAnonymous: user ? user.isAnonymous : null,
      tenantId: user ? user.tenantId : null,
      providerInfo:
        user && Array.isArray(user.providerData)
          ? user.providerData.map(function (p) {
              return { providerId: p.providerId, email: p.email };
            })
          : [],
    },
    operationType: operationType,
    path: path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}

function generateDocId(prefix) {
  var rand = '';
  if (window.crypto && window.crypto.getRandomValues) {
    var arr = new Uint32Array(2);
    window.crypto.getRandomValues(arr);
    rand = arr[0].toString(36) + arr[1].toString(36);
  } else {
    rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  return (prefix + '_' + Date.now().toString(36) + '_' + rand).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function logOut() {
  return signOut(auth);
}

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function loadRemoteCalculatorConfig() {
  var path = 'config/calculator';
  try {
    var snap = await getDoc(doc(db, 'config', 'calculator'));
    if (snap.exists()) {
      return snap.data();
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveRemoteCalculatorConfig(configData) {
  var user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required');
  }
  var path = 'config/calculator';
  var payload = {
    meta: configData.meta,
    foreignGeoPoints:
      typeof configData.foreignGeoPoints === 'number' ? configData.foreignGeoPoints : null,
    foreignIncompleteMessage: String(configData.foreignIncompleteMessage || '').slice(0, 300),
    regions: Array.isArray(configData.regions) ? configData.regions.slice(0, 10) : [],
    institutions: Array.isArray(configData.institutions)
      ? configData.institutions.slice(0, 100)
      : [],
    scoring: configData.scoring,
    eligibilityConditions: Array.isArray(configData.eligibilityConditions)
      ? configData.eligibilityConditions.slice(0, 40)
      : [],
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'config', 'calculator'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordAnalyticsEvent(eventPayload) {
  var eventId = generateDocId('ev');
  var path = 'analytics_events/' + eventId;
  var cleanPayload = {
    eventType: eventPayload.eventType,
    device: eventPayload.device,
    visitorKey: String(eventPayload.visitorKey || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
    createdAt: serverTimestamp(),
  };

  if (cleanPayload.visitorKey.length < 8) {
    cleanPayload.visitorKey = (cleanPayload.visitorKey + 'visitor00').slice(0, 16);
  }

  var strFields = [
    'certificateType',
    'institutionType',
    'institutionName',
    'branchName',
    'studentStatus',
    'majorType',
    'district',
    'governorate',
    'region',
    'siblingsCount',
    'hasAid',
    'humanitarianLabel',
  ];

  strFields.forEach(function (f) {
    if (typeof eventPayload[f] === 'string' && eventPayload[f].length > 0) {
      var limitLen = f === 'district' || f === 'governorate' || f === 'region' ? 100 : 200;
      cleanPayload[f] = eventPayload[f].slice(0, limitLen);
    }
  });

  if (typeof eventPayload.gpa === 'number' && Number.isFinite(eventPayload.gpa)) {
    cleanPayload.gpa = eventPayload.gpa;
  }
  if (typeof eventPayload.totalScore === 'number' && Number.isFinite(eventPayload.totalScore)) {
    cleanPayload.totalScore = eventPayload.totalScore;
  }
  if (typeof eventPayload.baseScore === 'number' && Number.isFinite(eventPayload.baseScore)) {
    cleanPayload.baseScore = eventPayload.baseScore;
  }
  if (typeof eventPayload.isGeoMissing === 'boolean') {
    cleanPayload.isGeoMissing = eventPayload.isGeoMissing;
  }

  try {
    await setDoc(doc(db, 'analytics_events', eventId), cleanPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function countByField(field, value) {
  var path = 'analytics_events';
  try {
    var q = query(collection(db, path), where(field, '==', value));
    var snap = await getCountFromServer(q);
    return snap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdminAnalytics() {
  var path = 'analytics_events';
  try {
    var counts = await Promise.all([
      countByField('eventType', 'visit'),
      countByField('eventType', 'calc_start'),
      countByField('eventType', 'calc_success'),
      countByField('eventType', 'calc_error'),
      countByField('eventType', 'print'),
      countByField('eventType', 'download'),
      countByField('eventType', 'reset'),
      countByField('eventType', 'eligibility'),
      countByField('institutionType', 'university'),
      countByField('institutionType', 'college'),
      countByField('studentStatus', 'freshman'),
      countByField('studentStatus', 'continuing'),
      countByField('certificateType', 'jordanian'),
      countByField('certificateType', 'non_jordanian'),
      countByField('hasAid', 'yes'),
      countByField('hasAid', 'no'),
      countByField('siblingsCount', 'none'),
      countByField('siblingsCount', '1'),
      countByField('siblingsCount', '2'),
      countByField('siblingsCount', '3plus'),
    ]);

    var recentQ = query(collection(db, path), orderBy('createdAt', 'desc'), limit(350));
    var recentSnap = await getDocs(recentQ);

    var uniqueVisitors = {};
    var devices = { mobile: 0, desktop: 0 };
    var byInstitution = {};
    var byGovernorate = {};
    var byHumanitarian = {};
    var scoreStats = {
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
    };
    var recentLogs = [];

    recentSnap.docs.forEach(function (d) {
      var data = d.data();
      if (data.visitorKey) {
        uniqueVisitors[data.visitorKey] = true;
      }
      if (data.eventType === 'visit') {
        if (data.device === 'mobile') devices.mobile += 1;
        else if (data.device === 'desktop') devices.desktop += 1;
      }
      if (data.eventType === 'calc_success') {
        if (data.institutionName) {
          byInstitution[data.institutionName] = (byInstitution[data.institutionName] || 0) + 1;
        }
        if (data.governorate) {
          byGovernorate[data.governorate] = (byGovernorate[data.governorate] || 0) + 1;
        }
        if (data.humanitarianLabel) {
          byHumanitarian[data.humanitarianLabel] =
            (byHumanitarian[data.humanitarianLabel] || 0) + 1;
        }
        if (typeof data.totalScore === 'number' && !data.isGeoMissing) {
          var s = data.totalScore;
          scoreStats.sum += s;
          scoreStats.count += 1;
          scoreStats.min = scoreStats.min === null ? s : Math.min(scoreStats.min, s);
          scoreStats.max = scoreStats.max === null ? s : Math.max(scoreStats.max, s);
          if (s < 400) scoreStats.buckets.under400 += 1;
          else if (s < 600) scoreStats.buckets.from400to599 += 1;
          else if (s < 800) scoreStats.buckets.from600to799 += 1;
          else if (s <= 1000) scoreStats.buckets.from800to1000 += 1;
          else scoreStats.buckets.above1000 += 1;
        }
        if (recentLogs.length < 25) {
          var tsIso =
            data.createdAt && typeof data.createdAt.toDate === 'function'
              ? data.createdAt.toDate().toISOString()
              : new Date().toISOString();
          recentLogs.push({
            timestamp: tsIso,
            district: data.district || 'لواء اعتباري',
            institutionName: data.institutionName || '',
            studentStatus: data.studentStatus || 'freshman',
            gpa: typeof data.gpa === 'number' ? data.gpa : 0,
            total: typeof data.totalScore === 'number' ? data.totalScore : 0,
            isGeoMissing: Boolean(data.isGeoMissing),
          });
        }
      }
    });

    return {
      totalVisits: counts[0],
      uniqueVisitorsCount: Object.keys(uniqueVisitors).length,
      sessionsCount: counts[0],
      devices: devices,
      totalCalculateClicks: counts[1],
      successfulCalculations: counts[2],
      failedCalculations: counts[3],
      actions: {
        print: counts[4],
        download: counts[5],
        reset: counts[6],
        eligibility: counts[7],
      },
      byInstitutionType: { university: counts[8], college: counts[9] },
      byStudentStatus: { freshman: counts[10], continuing: counts[11] },
      byCertificate: { jordanian: counts[12], non_jordanian: counts[13] },
      byAid: { yes: counts[14], no: counts[15] },
      bySiblings: {
        none: counts[16],
        '1': counts[17],
        '2': counts[18],
        '3plus': counts[19],
      },
      byInstitution: byInstitution,
      byGovernorate: byGovernorate,
      byHumanitarian: byHumanitarian,
      scoreStats: scoreStats,
      recentLogs: recentLogs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function clearRemoteAnalyticsBatch() {
  var path = 'analytics_events';
  try {
    var snap = await getDocs(query(collection(db, path), limit(200)));
    if (snap.empty) return 0;
    var batch = writeBatch(db);
    snap.docs.forEach(function (d) {
      batch.delete(d.ref);
    });
    await batch.commit();
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function resolveUserRole(user) {
  if (!user || !user.email || !user.emailVerified) {
    return null;
  }
  var normalizedEmail = user.email.trim().toLowerCase();
  if (normalizedEmail === BOOTSTRAPPED_SUPER_ADMIN_EMAIL) {
    return 'super_admin';
  }

  var adminDocPath = 'admins/' + user.uid;
  try {
    var adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      return adminSnap.data().role || null;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminDocPath);
  }

  var invitePath = 'admin_invites';
  try {
    var invQuery = query(
      collection(db, invitePath),
      where('email', '==', normalizedEmail),
      limit(5)
    );
    var invSnap = await getDocs(invQuery);
    var matchedInvite = null;
    invSnap.docs.forEach(function (d) {
      var data = d.data();
      if (data && data.active === true && !matchedInvite) {
        matchedInvite = { id: d.id, role: data.role };
      }
    });

    if (matchedInvite) {
      await setDoc(doc(db, 'admins', user.uid), {
        uid: user.uid,
        email: normalizedEmail,
        role: matchedInvite.role,
        inviteId: matchedInvite.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return matchedInvite.role;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, invitePath);
  }

  return null;
}

export async function listStaffAndInvites() {
  try {
    var adminsSnap = await getDocs(query(collection(db, 'admins'), limit(50)));
    var invitesSnap = await getDocs(query(collection(db, 'admin_invites'), limit(50)));
    return {
      admins: adminsSnap.docs.map(function (d) {
        return d.data();
      }),
      invites: invitesSnap.docs.map(function (d) {
        return Object.assign({ id: d.id }, d.data());
      }),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function createStaffInvite(email, role) {
  var user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  var inviteId = generateDocId('inv');
  var path = 'admin_invites/' + inviteId;
  try {
    await setDoc(doc(db, 'admin_invites', inviteId), {
      email: email.trim().toLowerCase().slice(0, 200),
      role: role === 'super_admin' ? 'super_admin' : 'admin',
      active: true,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStaffRole(uid, role) {
  var path = 'admins/' + uid;
  try {
    await updateDoc(doc(db, 'admins', uid), {
      role: role === 'super_admin' ? 'super_admin' : 'admin',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeStaffMember(uid) {
  var path = 'admins/' + uid;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteStaffInvite(inviteId) {
  var path = 'admin_invites/' + inviteId;
  try {
    await deleteDoc(doc(db, 'admin_invites', inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

if (typeof window !== 'undefined') {
  window.GRANTS_FIREBASE = {
    OperationType: OperationType,
    handleFirestoreError: handleFirestoreError,
    signInWithGoogle: signInWithGoogle,
    logOut: logOut,
    subscribeAuth: subscribeAuth,
    loadRemoteCalculatorConfig: loadRemoteCalculatorConfig,
    saveRemoteCalculatorConfig: saveRemoteCalculatorConfig,
    recordAnalyticsEvent: recordAnalyticsEvent,
    fetchAdminAnalytics: fetchAdminAnalytics,
    clearRemoteAnalyticsBatch: clearRemoteAnalyticsBatch,
    resolveUserRole: resolveUserRole,
    listStaffAndInvites: listStaffAndInvites,
    createStaffInvite: createStaffInvite,
    updateStaffRole: updateStaffRole,
    revokeStaffMember: revokeStaffMember,
    deleteStaffInvite: deleteStaffInvite,
  };
}
