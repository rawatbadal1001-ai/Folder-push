/**
 * storage-firebase.js
 * ---------------------------------------------------------------
 * Drop-in replacement for the Claude-artifact `window.storage` API,
 * backed by Firebase Firestore, so the SAME app code
 * (window.storage.get/set/delete/list) works outside Claude too.
 *
 * SETUP (one time):
 * 1. Create a free Firebase project: https://console.firebase.google.com
 * 2. Enable "Firestore Database" (production mode) and
 *    "Authentication" -> Sign-in method -> Anonymous (enable it).
 * 3. Project settings -> General -> "Your apps" -> Web app -> copy the
 *    firebaseConfig object and paste it below.
 * 4. In Firestore -> Rules, use something like:
 *
 *    rules_version = '2';
 *    service cloud.firestore {
 *      match /databases/{database}/documents {
 *        match /shared/{doc} {
 *          allow read: if true;
 *          allow write: if request.auth != null;
 *        }
 *        match /users/{uid}/{doc} {
 *          allow read, write: if request.auth != null && request.auth.uid == uid;
 *        }
 *      }
 *    }
 *
 * That's it — index.html already includes this file and calls
 * initStorage() before the app boots.
 * ---------------------------------------------------------------
 */

// TODO: paste your Firebase project config here
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

let _db = null;
let _uid = null;
let _ready = null;

function _loadFirebaseSdk() {
  return new Promise((resolve, reject) => {
    if (window.firebase) return resolve();
    const s1 = document.createElement('script');
    s1.src = 'https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js';
    s1.onload = () => {
      const s2 = document.createElement('script');
      s2.src = 'https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore-compat.js';
      s2.onload = () => {
        const s3 = document.createElement('script');
        s3.src = 'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth-compat.js';
        s3.onload = resolve;
        s3.onerror = reject;
        document.head.appendChild(s3);
      };
      s2.onerror = reject;
      document.head.appendChild(s2);
    };
    s1.onerror = reject;
    document.head.appendChild(s1);
  });
}

async function initStorage() {
  if (_ready) return _ready;
  _ready = (async () => {
    await _loadFirebaseSdk();
    firebase.initializeApp(firebaseConfig);
    _db = firebase.firestore();
    await new Promise((resolve, reject) => {
      firebase.auth().onAuthStateChanged((user) => {
        if (user) { _uid = user.uid; resolve(); }
      });
      firebase.auth().signInAnonymously().catch(reject);
    });
  })();
  return _ready;
}

function _docRef(key, shared) {
  const safeKey = key.replace(/\//g, '__');
  return shared
    ? _db.collection('shared').doc(safeKey)
    : _db.collection('users').doc(_uid).collection('data').doc(safeKey);
}

window.storage = {
  async get(key, shared = false) {
    await initStorage();
    const snap = await _docRef(key, shared).get();
    if (!snap.exists) throw new Error('Key not found: ' + key);
    const data = snap.data();
    return { key, value: data.value, shared };
  },

  async set(key, value, shared = false) {
    await initStorage();
    await _docRef(key, shared).set({ value, updatedAt: Date.now() });
    return { key, value, shared };
  },

  async delete(key, shared = false) {
    await initStorage();
    await _docRef(key, shared).delete();
    return { key, deleted: true, shared };
  },

  async list(prefix = '', shared = false) {
    await initStorage();
    const col = shared ? _db.collection('shared') : _db.collection('users').doc(_uid).collection('data');
    const snap = await col.get();
    const keys = snap.docs.map((d) => d.id.replace(/__/g, '/')).filter((k) => k.startsWith(prefix));
    return { keys, prefix, shared };
  }
};
