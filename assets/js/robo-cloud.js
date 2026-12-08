import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  setDoc,
  onSnapshot,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-storage.js';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBt77mpmpK308DBw4SsQ4uf20fM2wycD-o',
  authDomain: 'duapp-ea6a8.firebaseapp.com',
  databaseURL: 'https://duapp-ea6a8-default-rtdb.firebaseio.com',
  projectId: 'duapp-ea6a8',
  storageBucket: 'duapp-ea6a8.firebasestorage.app',
  messagingSenderId: '899938665434',
  appId: '1:899938665434:web:65e6c61d81ffe37ae7b6e3'
};

const COLLECTION_NAME = 'robostorm_categorias';
const STORAGE_ROOT = 'robostorm';

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

const state = {
  status: 'connecting', // connecting | synced | syncing | auth-needed | error
  user: null,
  lastSync: '',
  errorCode: '',
  errorMessage: '',
  remoteCount: 0,
  unsubSnapshot: null,
  saveTimer: 0,
  pendingData: null,
  ignoreSnapshotUntil: 0,
  seededOnce: false
};

function nowTimeStr() {
  return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function safeFileName(name) {
  return String(name || 'arquivo')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'arquivo';
}

function sanitizeUrlList(list) {
  if (!Array.isArray(list)) return undefined;
  const cleaned = list
    .filter((item) => item && typeof item.url === 'string' && !item.url.startsWith('blob:'))
    .map((item) => Object.assign({}, item));
  return cleaned.length ? cleaned : undefined;
}

function sanitizeCategoryForCloud(cat, orderIdx) {
  const clone = JSON.parse(JSON.stringify(cat));
  clone.order = orderIdx;
  if (Array.isArray(clone.robos)) {
    clone.robos = clone.robos.map((r) => {
      if (!r || typeof r !== 'object') return r;
      const stlClean = sanitizeUrlList(r.stlFiles);
      if (stlClean) r.stlFiles = stlClean;
      else if (Array.isArray(r.stlFiles)) delete r.stlFiles;

      const fotosClean = sanitizeUrlList(r.fotos);
      if (fotosClean) r.fotos = fotosClean;
      else if (Array.isArray(r.fotos)) delete r.fotos;
      return r;
    });
  }
  return clone;
}

function updateCloudUI() {
  const btn = document.getElementById('btnCloudStatus');
  const foot = document.getElementById('footerSyncStatus');
  const badge = document.getElementById('cloudDlgBadge');
  const userEl = document.getElementById('cloudDlgUser');
  const metaEl = document.getElementById('cloudDlgMeta');
  const errEl = document.getElementById('cloudDlgErr');
  const rulesDet = document.getElementById('cloudRulesDetails');
  const btnGoogle = document.getElementById('btnCloudGoogle');
  const btnSignOut = document.getElementById('btnCloudSignOut');

  let shortLabel = '☁ Conectando...';
  let statusText = 'Conectando ao Firebase (duapp-ea6a8)...';
  let pillClass = '';

  if (state.status === 'synced') {
    shortLabel = state.user ? '☁ Sincronizado' : '☁ Nuvem ativa';
    statusText = 'Sincronizado com Firestore & Storage' + (state.lastSync ? ' · ' + state.lastSync : '');
    pillClass = 'ok';
  } else if (state.status === 'syncing') {
    shortLabel = '☁ Salvando...';
    statusText = 'Enviando alterações para a nuvem...';
    pillClass = 'busy';
  } else if (state.status === 'auth-needed') {
    shortLabel = '☁ Nuvem (entrar/regras)';
    statusText = 'Leitura/escrita bloqueada pelas regras do duapp-ea6a8. Faça login com Google ou adicione as regras isoladas abaixo.';
    pillClass = 'warn';
  } else if (state.status === 'error') {
    shortLabel = '☁ Modo local';
    statusText = 'Erro na nuvem (' + (state.errorCode || 'rede') + '). Salvando localmente no navegador.';
    pillClass = 'warn';
  }

  if (btn) {
    btn.textContent = shortLabel;
    btn.classList.remove('ok', 'busy', 'warn');
    if (pillClass) btn.classList.add(pillClass);
    btn.title = statusText;
  }

  if (foot) {
    foot.textContent = 'Firebase · duapp-ea6a8' + (state.status === 'synced' ? ' · sincronizado' : ' · fallback local');
  }

  if (badge) {
    badge.textContent = statusText;
    badge.classList.remove('ok', 'busy', 'warn');
    if (pillClass) badge.classList.add(pillClass);
  }

  if (userEl) {
    userEl.textContent = state.user
      ? (state.user.displayName || state.user.email || state.user.uid) + (state.user.email ? ' (' + state.user.email + ')' : '')
      : 'Não autenticado (acesso anônimo)';
  }

  if (metaEl) {
    metaEl.textContent = 'Coleção: ' + COLLECTION_NAME + ' (' + state.remoteCount + ' docs) · Bucket: ' + FIREBASE_CONFIG.storageBucket;
  }

  if (errEl) {
    if (state.errorMessage && (state.status === 'auth-needed' || state.status === 'error')) {
      errEl.hidden = false;
      errEl.textContent = (state.errorCode ? '[' + state.errorCode + '] ' : '') + state.errorMessage;
    } else {
      errEl.hidden = true;
      errEl.textContent = '';
    }
  }

  if (rulesDet && state.status === 'auth-needed') {
    rulesDet.open = true;
  }

  if (btnGoogle) btnGoogle.hidden = Boolean(state.user);
  if (btnSignOut) btnSignOut.hidden = !state.user;
}

function handleCloudError(err, contextLabel) {
  const code = (err && err.code) ? String(err.code) : '';
  const msg = (err && err.message) ? String(err.message) : String(err || 'Erro desconhecido');
  state.errorCode = code;
  state.errorMessage = contextLabel + ': ' + msg;
  if (code.includes('permission-denied') || code.includes('unauthorized') || code.includes('unauthenticated')) {
    state.status = 'auth-needed';
  } else {
    state.status = 'error';
  }
  updateCloudUI();
}

function docsToCategories(snapshot) {
  const arr = [];
  snapshot.forEach((snapDoc) => {
    const data = snapDoc.data();
    if (!data || !data.id) return;
    const clean = Object.assign({}, data);
    delete clean.updatedAt;
    arr.push(clean);
  });
  arr.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  arr.forEach((c) => { delete c.order; });
  return arr;
}

async function pushCategoriesToFirestore(categorias) {
  if (!Array.isArray(categorias)) return false;
  state.status = 'syncing';
  updateCloudUI();
  state.ignoreSnapshotUntil = Date.now() + 2500;
  try {
    const writes = categorias.map((cat, idx) => {
      const payload = sanitizeCategoryForCloud(cat, idx);
      payload.updatedAt = serverTimestamp();
      return setDoc(doc(db, COLLECTION_NAME, String(cat.id)), payload, { merge: true });
    });
    await Promise.all(writes);
    state.remoteCount = categorias.length;
    state.status = 'synced';
    state.lastSync = nowTimeStr();
    state.errorCode = '';
    state.errorMessage = '';
    updateCloudUI();
    return true;
  } catch (err) {
    handleCloudError(err, 'Gravação Firestore');
    return false;
  }
}

async function startRealtimeSync() {
  if (state.unsubSnapshot) {
    state.unsubSnapshot();
    state.unsubSnapshot = null;
  }

  state.status = 'connecting';
  updateCloudUI();

  try {
    const colRef = collection(db, COLLECTION_NAME);
    const snap = await getDocs(colRef);
    state.remoteCount = snap.size;

    if (snap.empty) {
      if (!state.seededOnce && window.__rsPortalBridge) {
        state.seededOnce = true;
        const localCats = window.__rsPortalBridge.getCategorias();
        await pushCategoriesToFirestore(localCats);
      } else {
        state.status = 'synced';
        state.lastSync = nowTimeStr();
        updateCloudUI();
      }
    } else {
      const remoteCats = docsToCategories(snap);
      if (remoteCats.length && window.__rsPortalBridge) {
        window.__rsPortalBridge.applyRemoteCategorias(remoteCats);
      }
      state.status = 'synced';
      state.lastSync = nowTimeStr();
      state.errorCode = '';
      state.errorMessage = '';
      updateCloudUI();
    }

    state.unsubSnapshot = onSnapshot(colRef, (liveSnap) => {
      state.remoteCount = liveSnap.size;
      if (liveSnap.metadata && liveSnap.metadata.hasPendingWrites) return;
      if (Date.now() < state.ignoreSnapshotUntil) {
        state.status = 'synced';
        state.lastSync = nowTimeStr();
        updateCloudUI();
        return;
      }
      const liveCats = docsToCategories(liveSnap);
      if (liveCats.length && window.__rsPortalBridge) {
        window.__rsPortalBridge.applyRemoteCategorias(liveCats);
      }
      state.status = 'synced';
      state.lastSync = nowTimeStr();
      updateCloudUI();
    }, (err) => {
      handleCloudError(err, 'Listener Firestore');
    });
  } catch (err) {
    handleCloudError(err, 'Leitura Firestore');
  }
}

function syncSave(categorias) {
  if (!Array.isArray(categorias)) return;
  state.pendingData = categorias;
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    const dataToPush = state.pendingData;
    state.pendingData = null;
    if (dataToPush) pushCategoriesToFirestore(dataToPush);
  }, 600);
}

async function syncNow() {
  if (state.pendingData) {
    clearTimeout(state.saveTimer);
    const dataToPush = state.pendingData;
    state.pendingData = null;
    await pushCategoriesToFirestore(dataToPush);
  }
  await startRealtimeSync();
}

async function uploadStl(file, catId) {
  if (!file) return null;
  const safeCat = safeFileName(catId || 'geral');
  const path = `${STORAGE_ROOT}/stl/${safeCat}/${Date.now()}_${safeFileName(file.name)}`;
  const fileRef = storageRef(storage, path);
  await uploadBytes(fileRef, file, { contentType: 'application/octet-stream' });
  const url = await getDownloadURL(fileRef);
  return { label: 'Chassi', file: file.name, url, storagePath: path };
}

async function uploadPhoto(blob, filename, catId) {
  if (!blob) return null;
  const safeCat = safeFileName(catId || 'geral');
  const path = `${STORAGE_ROOT}/fotos/${safeCat}/${Date.now()}_${safeFileName(filename || 'foto.jpg')}`;
  const fileRef = storageRef(storage, path);
  await uploadBytes(fileRef, blob, { contentType: 'image/jpeg' });
  const url = await getDownloadURL(fileRef);
  return { label: filename || 'foto.jpg', file: filename || 'foto.jpg', url, storagePath: path };
}

async function signInGoogle() {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
    await startRealtimeSync();
  } catch (err) {
    handleCloudError(err, 'Login Google');
  }
}

async function signOutUser() {
  try {
    await signOut(auth);
    await startRealtimeSync();
  } catch (err) {
    handleCloudError(err, 'Logout');
  }
}

function exportJson() {
  const data = window.__rsPortalBridge ? window.__rsPortalBridge.getCategorias() : [];
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'robostorm_acervo_' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 400);
}

function importJson(file) {
  if (!file) return;
  const rd = new FileReader();
  rd.onload = async () => {
    try {
      const parsed = JSON.parse(String(rd.result || '[]'));
      if (!Array.isArray(parsed)) throw new Error('JSON inválido (esperado array de categorias)');
      if (window.__rsPortalBridge) {
        window.__rsPortalBridge.applyRemoteCategorias(parsed, true);
        await pushCategoriesToFirestore(window.__rsPortalBridge.getCategorias());
      }
    } catch (err) {
      handleCloudError(err, 'Importar JSON');
    }
  };
  rd.readAsText(file);
}

function bindCloudDialog() {
  const dlg = document.getElementById('dlgCloud');
  const btnOpen = document.getElementById('btnCloudStatus');
  const btnOpenCat = document.getElementById('btnCloudStatusCat');
  const btnClose = document.getElementById('fecharCloud');
  const btnGoogle = document.getElementById('btnCloudGoogle');
  const btnSignOut = document.getElementById('btnCloudSignOut');
  const btnSync = document.getElementById('btnCloudSyncNow');
  const btnExport = document.getElementById('btnCloudExport');
  const btnImport = document.getElementById('btnCloudImport');
  const inpImport = document.getElementById('inpCloudImport');
  const btnCopyRules = document.getElementById('btnCloudCopyRules');
  const rulesPre = document.getElementById('cloudRulesCode');

  const openModal = () => {
    updateCloudUI();
    if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
  };

  if (btnOpen) btnOpen.addEventListener('click', openModal);
  if (btnOpenCat) btnOpenCat.addEventListener('click', openModal);
  if (btnClose && dlg) btnClose.addEventListener('click', () => dlg.close());
  if (dlg) {
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }
  if (btnGoogle) btnGoogle.addEventListener('click', () => signInGoogle());
  if (btnSignOut) btnSignOut.addEventListener('click', () => signOutUser());
  if (btnSync) {
    btnSync.addEventListener('click', async () => {
      await syncNow();
    });
  }
  if (btnExport) btnExport.addEventListener('click', () => exportJson());
  if (btnImport && inpImport) btnImport.addEventListener('click', () => inpImport.click());
  if (inpImport) {
    inpImport.addEventListener('change', function () {
      const f = this.files && this.files[0];
      if (f) importJson(f);
      this.value = '';
    });
  }
  if (btnCopyRules && rulesPre) {
    btnCopyRules.addEventListener('click', () => {
      navigator.clipboard.writeText(rulesPre.textContent).then(() => {
        const prev = btnCopyRules.textContent;
        btnCopyRules.textContent = '✓ Regras copiadas!';
        setTimeout(() => { btnCopyRules.textContent = prev; }, 1600);
      });
    });
  }
}

window.RoboStormCloud = {
  syncSave,
  syncNow,
  uploadStl,
  uploadPhoto,
  signInGoogle,
  signOutUser,
  exportJson,
  importJson,
  getStatus: () => ({
    state: state.status,
    userEmail: state.user ? state.user.email : null,
    lastSync: state.lastSync,
    errorCode: state.errorCode,
    projectId: FIREBASE_CONFIG.projectId,
    bucket: FIREBASE_CONFIG.storageBucket
  })
};

bindCloudDialog();
onAuthStateChanged(auth, (user) => {
  state.user = user || null;
  updateCloudUI();
  startRealtimeSync();
});
