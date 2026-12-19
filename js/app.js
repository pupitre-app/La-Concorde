import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs,
  query, where, onSnapshot, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {
  getStorage, ref, uploadBytes, getBytes, deleteObject,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';
import { firebaseConfig } from './firebase-config.js';
import { ASSO } from './config.js';

const app = document.getElementById('app');

// ---------------------------------------------------------------- utilitaires
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parOrdre = (a, b) => (a.ordre ?? 999) - (b.ordre ?? 999) || String(a.nom ?? a.titre ?? '').localeCompare(String(b.nom ?? b.titre ?? ''), 'fr');

function toast(message) {
  const t = document.getElementById('toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3500);
}

function erreur(e) {
  console.error(e);
  const code = e?.code || '';
  if (code.includes('permission-denied') || code.includes('unauthorized')) return toast("Accès refusé. Vérifiez que votre compte a bien été validé.");
  if (code.includes('popup-closed')) return;
  toast("Une erreur est survenue. Réessayez dans un instant.");
}

const ICONES = {
  agenda: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  partitions: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  programmes: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  infos: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  bureau: '<path d="M12 3l8 4v5c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V7l8-4z"/><path d="M9 12l2 2 4-4"/>',
  compte: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  retour: '<path d="M15 18l-6-6 6-6"/>',
  externe: '<path d="M7 17L17 7M9 7h8v8"/>',
  horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  google: '<circle cx="12" cy="12" r="9"/><path d="M12 12h7M16 8.5A5 5 0 1 0 17 14"/>',
};
const icone = (nom, taille = 24, couleur = 'currentColor') =>
  `<svg width="${taille}" height="${taille}" viewBox="0 0 24 24" fill="none" stroke="${couleur}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nom]}</svg>`;

function logoHtml() {
  return `<img class="logo" src="${esc(ASSO.logo)}" alt="Logo de ${esc(ASSO.nom)}" onerror="this.outerHTML='<div class=&quot;logo-fallback&quot; aria-hidden=&quot;true&quot;>C</div>'">`;
}

function page(titre, contenu, retour = '#/') {
  return `<div class="page">
    <header class="topbar">
      <a class="back" href="${retour}" aria-label="Retour">${icone('retour')}</a>
      <h1>${esc(titre)}</h1>
    </header>
    <main class="content">${contenu}</main>
  </div>`;
}

// ---------------------------------------------------------------- configuration manquante
const configOk = !Object.values(firebaseConfig).some((v) => !v || v === 'A_REMPLIR');
if (!configOk) {
  app.innerHTML = `<div class="dark-screen"><div class="dark-inner">
    <div class="brand">${logoHtml()}<div><h1>${esc(ASSO.nom)}</h1><p>Installation en cours</p></div></div>
    <div class="notice">${icone('infos', 22, '#E2C277')}<div>L'appli n'est pas encore reliée à son projet Firebase. Le bureau doit compléter le fichier <strong>js/firebase-config.js</strong> (voir le fichier README du dépôt).</div></div>
  </div></div>`;
  throw new Error('Configuration Firebase manquante');
}

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = getFirestore(fb);
const storage = getStorage(fb);

// ---------------------------------------------------------------- état
const etat = {
  user: null,
  profil: null,
  pupitres: [],
  carnets: [],
  ongletBureau: 'demandes',
  desabonner: null,
};
const estAdmin = () => etat.profil?.status === 'approved' && etat.profil?.role === 'admin';
const nomPupitre = (id) => etat.pupitres.find((p) => p.id === id)?.nom ?? 'Pupitre retiré';
const nomCarnet = (id) => etat.carnets.find((c) => c.id === id)?.nom ?? 'Hors carnet';

async function chargerReferentiels() {
  const [p, c] = await Promise.all([getDocs(collection(db, 'pupitres')), getDocs(collection(db, 'carnets'))]);
  etat.pupitres = p.docs.map((d) => ({ id: d.id, ...d.data() })).sort(parOrdre);
  etat.carnets = c.docs.map((d) => ({ id: d.id, ...d.data() })).sort(parOrdre);
}

// ---------------------------------------------------------------- connexion
async function connexionGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
    } else {
      erreur(e);
    }
  }
}

function ecranConnexion() {
  app.innerHTML = `<div class="dark-screen"><div class="dark-inner">
    <div class="brand">${logoHtml()}<div><h1>La Concorde<br>de Desvres</h1><p>Espace réservé aux musiciens et bénévoles</p></div></div>
    <button class="btn-google" id="btn-google">${icone('google', 20)} Continuer avec Google</button>
    <div class="steps">
      <div class="eyebrow">Comment ça marche</div>
      <div class="step"><span class="step-num">1</span><span>Vous vous connectez avec votre compte Google.</span></div>
      <div class="step"><span class="step-num">2</span><span>Le bureau valide votre demande et vous attribue votre pupitre.</span></div>
      <div class="step"><span class="step-num">3</span><span>Vos partitions et l'agenda s'ouvrent.</span></div>
    </div>
  </div></div>`;
  document.getElementById('btn-google').onclick = connexionGoogle;
}

function ecranAttente(refuse = false) {
  app.innerHTML = `<div class="dark-screen"><div class="dark-inner">
    <div class="brand">${logoHtml()}<div><h1>La Concorde<br>de Desvres</h1><p>${esc(etat.user?.email)}</p></div></div>
    <div class="notice">${icone('horloge', 22, '#E2C277')}<div>${refuse
      ? "Votre accès n'est pas actif. Si c'est une erreur, contactez le bureau de La Concorde."
      : "Demande envoyée : en attente de validation par le bureau. Cette page s'ouvrira d'elle-même dès que votre accès sera validé."}</div></div>
    <button class="link-light" id="btn-sortir">Se déconnecter</button>
  </div></div>`;
  document.getElementById('btn-sortir').onclick = () => signOut(auth);
}

onAuthStateChanged(auth, async (user) => {
  etat.desabonner?.();
  etat.desabonner = null;
  etat.user = user;
  etat.profil = null;
  if (!user) return ecranConnexion();

  const refProfil = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(refProfil);
    if (!snap.exists()) {
      await setDoc(refProfil, {
        nom: user.displayName || user.email,
        email: user.email,
        photoURL: user.photoURL || '',
        status: 'pending',
        role: 'musicien',
        pupitres: [],
        createdAt: serverTimestamp(),
      });
    }
  } catch (e) {
    erreur(e);
  }

  etat.desabonner = onSnapshot(refProfil, async (snap) => {
    const avant = etat.profil?.status;
    etat.profil = snap.exists() ? snap.data() : null;
    if (etat.profil?.status !== 'approved') return ecranAttente(etat.profil?.status === 'refused');
    if (avant !== 'approved' || !etat.pupitres.length) {
      try { await chargerReferentiels(); } catch (e) { erreur(e); }
    }
    afficher();
  }, erreur);
});

// ---------------------------------------------------------------- routeur
window.addEventListener('hashchange', () => afficher());

function afficher() {
  if (etat.profil?.status !== 'approved') return;
  const route = location.hash.replace(/^#\/?/, '').split('/')[0] || 'accueil';
  window.scrollTo(0, 0);
  const vues = { accueil: vueAccueil, agenda: vueAgenda, partitions: vuePartitions, programmes: vueProgrammes, infos: vueInfos, compte: vueCompte, bureau: vueBureau };
  (vues[route] || vueAccueil)();
}

// ---------------------------------------------------------------- accueil
function vueAccueil() {
  const prenom = (etat.profil.nom || '').split(' ')[0];
  const pupitres = (etat.profil.pupitres || []).map(nomPupitre).join(' · ') || 'Aucun pupitre';
  const tuile = (href, ic, titre, sous) => `<a class="tile" href="${href}">${icone(ic, 26, '#9A7A2E')}<span><span class="tile-title">${titre}</span><span class="tile-sub">${sous}</span></span></a>`;
  const social = [
    ASSO.facebook && `<a href="${esc(ASSO.facebook)}" target="_blank" rel="noopener">Facebook ${icone('externe', 14)}</a>`,
    ASSO.instagram && `<a href="${esc(ASSO.instagram)}" target="_blank" rel="noopener">Instagram ${icone('externe', 14)}</a>`,
  ].filter(Boolean).join('');

  app.innerHTML = `<div class="home">
    <div class="hero" id="hero">
      <div class="hero-top">${logoHtml()}<a class="icon-btn" href="#/compte" aria-label="Mon compte">${icone('compte', 20)}</a></div>
      <div class="hero-title"><div class="eyebrow">${esc(ASSO.sousTitre)}</div><h1>La Concorde<br>de Desvres</h1></div>
    </div>
    <div class="sheet"><div class="sheet-inner">
      <div class="hello"><strong>Bonjour ${esc(prenom)}</strong><span class="chip">${esc(pupitres)}</span></div>
      <nav class="tiles" aria-label="Menu">
        ${tuile('#/agenda', 'agenda', 'Agenda', 'Répétitions et sorties')}
        ${tuile('#/partitions', 'partitions', 'Partitions', 'Mes carnets à imprimer')}
        ${tuile('#/programmes', 'programmes', 'Programmes', 'Ordre des morceaux')}
        ${tuile('#/infos', 'infos', 'Infos pratiques', 'Tenues, lieux, contacts')}
        ${estAdmin() ? `<a class="tile wide" href="#/bureau">${icone('bureau', 26, '#E2C277')}<span><span class="tile-title">Espace bureau</span><span class="tile-sub" id="sous-bureau">Demandes, musiciens, partitions</span></span></a>` : ''}
      </nav>
      ${social ? `<div class="stack"><div class="section-title">Suivez-nous</div><div class="social">${social}</div></div>` : ''}
    </div></div>
  </div>`;

  // Photo de fond : affichée seulement si le fichier existe.
  const img = new Image();
  img.onload = () => { const h = document.getElementById('hero'); if (h) h.style.backgroundImage = `url("${ASSO.photo}")`; };
  img.src = ASSO.photo;

  if (estAdmin()) {
    getDocs(query(collection(db, 'users'), where('status', '==', 'pending'))).then((s) => {
      const el = document.getElementById('sous-bureau');
      if (el && s.size) el.innerHTML = `${s.size} demande${s.size > 1 ? 's' : ''} en attente<span class="badge">${s.size}</span>`;
    }).catch(() => {});
  }
}

// ---------------------------------------------------------------- agenda
function vueAgenda() {
  const contenu = ASSO.agendaEmbed
    ? `<iframe class="agenda-frame" src="${esc(ASSO.agendaEmbed)}" title="Agenda de La Concorde" loading="lazy"></iframe>
       <a class="btn btn-ghost" href="${esc(ASSO.agendaEmbed.replace('/embed?', '/r?'))}" target="_blank" rel="noopener">Ouvrir dans Google Agenda ${icone('externe', 14)}</a>`
    : `<div class="empty">L'agenda n'est pas encore relié à l'appli.<br>Le bureau doit renseigner le lien du Google Agenda partagé.</div>`;
  app.innerHTML = page('Agenda', contenu);
}

// ---------------------------------------------------------------- partitions
async function chargerMesPartitions() {
  // Une requête par pupitre : les règles de sécurité peuvent ainsi vérifier chaque demande.
  const mes = etat.profil.pupitres || [];
  const reponses = await Promise.all(mes.map((id) => getDocs(query(collection(db, 'partitions'), where('pupitreId', '==', id)))));
  return reponses.flatMap((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })));
}

function trierPartitions(liste) {
  return liste.sort((a, b) => (Number(a.numero) || 9999) - (Number(b.numero) || 9999) || String(a.titre).localeCompare(String(b.titre), 'fr'));
}

function grouperParCarnet(liste) {
  const groupes = new Map();
  for (const c of etat.carnets) groupes.set(c.id, { nom: c.nom, items: [] });
  groupes.set('', { nom: 'Hors carnet', items: [] });
  for (const p of liste) (groupes.get(p.carnetId || '') || groupes.get('')).items.push(p);
  return [...groupes.values()].filter((g) => g.items.length);
}

function nomFichier(p) {
  return `${p.numero ? p.numero + ' - ' : ''}${p.titre} - ${nomPupitre(p.pupitreId)}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ');
}

async function preparerPdf(p) {
  const { filigraner } = await import('./watermark.js');
  const octets = await getBytes(ref(storage, p.storagePath));
  const signe = await filigraner(octets, { nom: etat.profil.nom || etat.user.email, asso: ASSO.nom });
  return URL.createObjectURL(new Blob([signe], { type: 'application/pdf' }));
}

async function vuePartitions() {
  app.innerHTML = page('Partitions', '<div class="empty">Chargement…</div>');
  let liste;
  try { liste = trierPartitions(await chargerMesPartitions()); } catch (e) { erreur(e); liste = []; }
  const groupes = grouperParCarnet(liste);
  const contenu = !(etat.profil.pupitres || []).length
    ? '<div class="empty">Aucun pupitre ne vous est encore attribué. Le bureau s\'en occupe.</div>'
    : !groupes.length
      ? '<div class="empty">Aucune partition pour votre pupitre pour l\'instant.</div>'
      : `<p class="hint">Chaque partie porte votre nom en filigrane. Merci de la garder pour votre usage au sein de La Concorde.</p>` +
        groupes.map((g) => `<div class="section-title">${esc(g.nom)}</div>` + g.items.map((p) => `
          <div class="card"><div class="row">
            <div class="row-main"><div class="part-title">${p.numero ? esc(p.numero) + ' · ' : ''}${esc(p.titre)}</div><div class="meta">${esc(nomPupitre(p.pupitreId))}</div></div>
            <div class="btns">
              <button class="btn btn-primary" data-ouvrir="${esc(p.id)}">Ouvrir</button>
              <button class="btn btn-ghost" data-telecharger="${esc(p.id)}">Télécharger</button>
            </div>
          </div></div>`).join('')).join('');
  app.querySelector('.content').innerHTML = contenu;

  const parId = new Map(liste.map((p) => [p.id, p]));
  app.querySelectorAll('[data-ouvrir]').forEach((b) => b.onclick = async () => {
    const fenetre = window.open('', '_blank');
    b.disabled = true; b.textContent = 'Préparation…';
    try {
      const url = await preparerPdf(parId.get(b.dataset.ouvrir));
      if (fenetre) fenetre.location.href = url; else location.href = url;
    } catch (e) { fenetre?.close(); erreur(e); }
    b.disabled = false; b.textContent = 'Ouvrir';
  });
  app.querySelectorAll('[data-telecharger]').forEach((b) => b.onclick = async () => {
    b.disabled = true; b.textContent = 'Préparation…';
    try {
      const p = parId.get(b.dataset.telecharger);
      const url = await preparerPdf(p);
      const a = document.createElement('a');
      a.href = url; a.download = nomFichier(p);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { erreur(e); }
    b.disabled = false; b.textContent = 'Télécharger';
  });
}

// ---------------------------------------------------------------- programmes
function carteProgramme(p) {
  const morceaux = (p.morceaux || []).filter(Boolean);
  return `<div class="card">
    <h2>${esc(p.titre)}</h2>
    ${p.date || p.lieu ? `<div class="meta">${esc([p.date, p.lieu].filter(Boolean).join(' · '))}</div>` : ''}
    ${morceaux.length ? `<ol class="morceaux">${morceaux.map((m) => `<li>${esc(m)}</li>`).join('')}</ol>` : '<div class="meta">Programme à venir.</div>'}
    ${p.remarques ? `<div class="prose meta">${esc(p.remarques)}</div>` : ''}
  </div>`;
}

async function vueProgrammes() {
  app.innerHTML = page('Programmes', '<div class="empty">Chargement…</div>');
  let liste = [];
  try {
    const s = await getDocs(query(collection(db, 'programmes'), where('publie', '==', true)));
    liste = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  } catch (e) { erreur(e); }
  app.querySelector('.content').innerHTML = liste.length ? liste.map(carteProgramme).join('') : '<div class="empty">Aucun programme publié pour l\'instant.</div>';
}

// ---------------------------------------------------------------- infos pratiques
async function vueInfos() {
  app.innerHTML = page('Infos pratiques', '<div class="empty">Chargement…</div>');
  let texte = '';
  try { const s = await getDoc(doc(db, 'infos', 'pratiques')); texte = s.exists() ? s.data().texte : ''; } catch (e) { erreur(e); }
  app.querySelector('.content').innerHTML = texte ? `<div class="card"><div class="prose">${esc(texte)}</div></div>` : '<div class="empty">Aucune information pour l\'instant.</div>';
}

// ---------------------------------------------------------------- compte
function vueCompte() {
  const p = etat.profil;
  app.innerHTML = page('Mon compte', `<div class="card">
    <h2>${esc(p.nom)}</h2>
    <div class="meta">${esc(p.email)}</div>
    <div class="meta">Pupitre : ${esc((p.pupitres || []).map(nomPupitre).join(', ') || 'aucun')}</div>
    ${estAdmin() ? '<div class="meta">Membre du bureau</div>' : ''}
  </div>
  <button class="btn btn-ghost" id="btn-sortir">Se déconnecter</button>`);
  document.getElementById('btn-sortir').onclick = () => signOut(auth).then(() => { location.hash = ''; });
}

// ================================================================ ESPACE BUREAU
const ONGLETS = [
  ['demandes', 'Demandes'], ['musiciens', 'Musiciens'], ['partitions', 'Partitions'],
  ['programmes', 'Programmes'], ['infos', 'Infos pratiques'], ['pupitres', 'Pupitres et carnets'],
];

function cochesPupitres(nom, choisis = []) {
  if (!etat.pupitres.length) return '<p class="hint">Créez d\'abord les pupitres (onglet « Pupitres et carnets »).</p>';
  return `<div class="checks">${etat.pupitres.map((p) => `<label class="check"><input type="checkbox" name="${nom}" value="${esc(p.id)}" ${choisis.includes(p.id) ? 'checked' : ''}>${esc(p.nom)}</label>`).join('')}</div>`;
}
const cochesValeurs = (racine, nom) => [...racine.querySelectorAll(`input[name="${nom}"]:checked`)].map((i) => i.value);

async function vueBureau() {
  if (!estAdmin()) { location.hash = ''; return; }
  app.innerHTML = page('Espace bureau', `
    <div class="tabs" role="tablist">${ONGLETS.map(([id, nom]) => `<button class="tab" role="tab" data-onglet="${id}" aria-selected="${etat.ongletBureau === id}">${nom}</button>`).join('')}</div>
    <div id="bureau" class="stack"><div class="empty">Chargement…</div></div>`);
  app.querySelectorAll('[data-onglet]').forEach((b) => b.onclick = () => { etat.ongletBureau = b.dataset.onglet; vueBureau(); });
  const zone = document.getElementById('bureau');
  try {
    await chargerReferentiels();
    await ({ demandes: bDemandes, musiciens: bMusiciens, partitions: bPartitions, programmes: bProgrammes, infos: bInfos, pupitres: bPupitres })[etat.ongletBureau](zone);
  } catch (e) { erreur(e); zone.innerHTML = '<div class="empty">Impossible de charger cette partie.</div>'; }
}

// ---- demandes en attente
async function bDemandes(zone) {
  const s = await getDocs(query(collection(db, 'users'), where('status', '==', 'pending')));
  const liste = s.docs.map((d) => ({ uid: d.id, ...d.data() }));
  if (!liste.length) { zone.innerHTML = '<div class="empty">Aucune demande en attente.</div>'; return; }
  zone.innerHTML = liste.map((u) => `<form class="card stack" data-uid="${esc(u.uid)}">
    <div><h3>${esc(u.nom)}</h3><div class="meta">${esc(u.email)}</div></div>
    <div class="section-title" style="margin:0">Pupitre(s)</div>
    ${cochesPupitres('pupitre')}
    <div class="btns"><button class="btn btn-primary" type="submit">Valider l'accès</button><button class="btn btn-danger" type="button" data-refuser>Refuser</button></div>
  </form>`).join('');
  zone.querySelectorAll('form').forEach((f) => {
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const pupitres = cochesValeurs(f, 'pupitre');
      if (!pupitres.length) return toast('Choisissez au moins un pupitre.');
      try { await updateDoc(doc(db, 'users', f.dataset.uid), { status: 'approved', pupitres }); toast('Accès validé.'); vueBureau(); } catch (e) { erreur(e); }
    };
    f.querySelector('[data-refuser]').onclick = async () => {
      if (!confirm('Refuser cette demande ?')) return;
      try { await updateDoc(doc(db, 'users', f.dataset.uid), { status: 'refused' }); toast('Demande refusée.'); vueBureau(); } catch (e) { erreur(e); }
    };
  });
}

// ---- musiciens
async function bMusiciens(zone) {
  const s = await getDocs(collection(db, 'users'));
  const tous = s.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((u) => u.status !== 'pending').sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'));
  if (!tous.length) { zone.innerHTML = '<div class="empty">Aucun musicien pour l\'instant.</div>'; return; }
  zone.innerHTML = `<p class="hint">Le nom ci-dessous est celui imprimé en filigrane sur les partitions.</p>` + tous.map((u) => `<form class="card stack" data-uid="${esc(u.uid)}">
    <div class="meta">${esc(u.email)}${u.status === 'refused' ? ' · <strong>accès désactivé</strong>' : ''}</div>
    <label class="field">Nom<input type="text" name="nom" value="${esc(u.nom)}" required></label>
    ${cochesPupitres('pupitre', u.pupitres || [])}
    <label class="check" style="align-self:flex-start"><input type="checkbox" name="admin" ${u.role === 'admin' ? 'checked' : ''} ${u.uid === etat.user.uid ? 'disabled' : ''}>Membre du bureau (gère l'appli)</label>
    <div class="btns">
      <button class="btn btn-primary" type="submit">Enregistrer</button>
      ${u.uid === etat.user.uid ? '' : u.status === 'refused'
        ? '<button class="btn btn-ghost" type="button" data-reactiver>Réactiver l\'accès</button>'
        : '<button class="btn btn-danger" type="button" data-retirer>Retirer l\'accès</button>'}
    </div>
  </form>`).join('');
  zone.querySelectorAll('form').forEach((f) => {
    const uid = f.dataset.uid;
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const maj = { nom: f.nom.value.trim(), pupitres: cochesValeurs(f, 'pupitre') };
      if (uid !== etat.user.uid) maj.role = f.admin.checked ? 'admin' : 'musicien';
      try { await updateDoc(doc(db, 'users', uid), maj); toast('Enregistré.'); } catch (e) { erreur(e); }
    };
    const retirer = f.querySelector('[data-retirer]');
    if (retirer) retirer.onclick = async () => {
      if (!confirm('Retirer l\'accès à ce compte ? Il ne verra plus aucune partition.')) return;
      try { await updateDoc(doc(db, 'users', uid), { status: 'refused', role: 'musicien' }); toast('Accès retiré.'); vueBureau(); } catch (e) { erreur(e); }
    };
    const reactiver = f.querySelector('[data-reactiver]');
    if (reactiver) reactiver.onclick = async () => {
      try { await updateDoc(doc(db, 'users', uid), { status: 'approved' }); toast('Accès réactivé.'); vueBureau(); } catch (e) { erreur(e); }
    };
  });
}

// ---- partitions
async function bPartitions(zone) {
  const s = await getDocs(collection(db, 'partitions'));
  const toutes = trierPartitions(s.docs.map((d) => ({ id: d.id, ...d.data() })));
  const filtre = etat.filtrePupitre ?? '';
  const visibles = filtre ? toutes.filter((p) => p.pupitreId === filtre) : toutes;
  const options = (liste, choix, vide) => `${vide ? `<option value="">${vide}</option>` : ''}${liste.map((x) => `<option value="${esc(x.id)}" ${x.id === choix ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}`;
  const dernier = etat.dernierAjout || {};

  zone.innerHTML = `<form class="card stack" id="ajout">
    <h2>Ajouter une partie</h2>
    <p class="hint">Un fichier PDF par pupitre. Après l'envoi, le titre et le carnet restent remplis pour enchaîner les autres pupitres du même morceau.</p>
    <label class="field">Titre du morceau<input type="text" name="titre" required value="${esc(dernier.titre || '')}"></label>
    <label class="field">Numéro dans le carnet (facultatif)<input type="text" name="numero" value="${esc(dernier.numero || '')}"></label>
    <label class="field">Carnet<select name="carnet">${options(etat.carnets, dernier.carnet || '', 'Hors carnet')}</select></label>
    <label class="field">Pupitre<select name="pupitre" required>${options(etat.pupitres, '', 'Choisir…')}</select></label>
    <label class="field">Fichier PDF<input type="file" name="fichier" accept="application/pdf" required></label>
    <button class="btn btn-primary" type="submit">Envoyer</button>
  </form>
  <div class="row"><div class="section-title">Parties en ligne (${visibles.length})</div>
    <select id="filtre" style="max-width:220px">${options(etat.pupitres, filtre, 'Tous les pupitres')}</select></div>
  ${visibles.length ? visibles.map((p) => `<div class="card"><div class="row">
      <div class="row-main"><div class="part-title">${p.numero ? esc(p.numero) + ' · ' : ''}${esc(p.titre)}</div><div class="meta">${esc(nomPupitre(p.pupitreId))} · ${esc(nomCarnet(p.carnetId))}</div></div>
      <button class="btn btn-danger" data-suppr="${esc(p.id)}">Supprimer</button>
    </div></div>`).join('') : '<div class="empty">Aucune partie.</div>'}`;

  document.getElementById('filtre').onchange = (e) => { etat.filtrePupitre = e.target.value; vueBureau(); };
  const f = document.getElementById('ajout');
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const fichier = f.fichier.files[0];
    if (!fichier) return;
    if (fichier.type && fichier.type !== 'application/pdf') return toast('Le fichier doit être un PDF.');
    const bouton = f.querySelector('button[type="submit"]');
    bouton.disabled = true; bouton.textContent = 'Envoi…';
    try {
      const pupitreId = f.pupitre.value;
      const propre = fichier.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-');
      const chemin = `partitions/${pupitreId}/${Date.now()}-${propre}`;
      await uploadBytes(ref(storage, chemin), fichier, { contentType: 'application/pdf' });
      await addDoc(collection(db, 'partitions'), {
        titre: f.titre.value.trim(), numero: f.numero.value.trim(), carnetId: f.carnet.value,
        pupitreId, storagePath: chemin, createdAt: serverTimestamp(),
      });
      etat.dernierAjout = { titre: f.titre.value.trim(), numero: f.numero.value.trim(), carnet: f.carnet.value };
      toast(`Partie ajoutée pour ${nomPupitre(pupitreId)}.`);
      vueBureau();
    } catch (e) { erreur(e); bouton.disabled = false; bouton.textContent = 'Envoyer'; }
  };
  const parId = new Map(toutes.map((p) => [p.id, p]));
  zone.querySelectorAll('[data-suppr]').forEach((b) => b.onclick = async () => {
    const p = parId.get(b.dataset.suppr);
    if (!confirm(`Supprimer « ${p.titre} » (${nomPupitre(p.pupitreId)}) ?`)) return;
    try {
      await deleteObject(ref(storage, p.storagePath)).catch((e) => { if (e?.code !== 'storage/object-not-found') throw e; });
      await deleteDoc(doc(db, 'partitions', p.id));
      toast('Partie supprimée.'); vueBureau();
    } catch (e) { erreur(e); }
  });
}

// ---- programmes
async function bProgrammes(zone) {
  const s = await getDocs(collection(db, 'programmes'));
  const liste = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  const formulaire = (p = {}) => `<form class="card stack" data-id="${esc(p.id || '')}">
    <h2>${p.id ? 'Modifier' : 'Nouveau programme'}</h2>
    <label class="field">Titre (ex. nom du concert)<input type="text" name="titre" required value="${esc(p.titre || '')}"></label>
    <label class="field">Date (texte libre)<input type="text" name="date" value="${esc(p.date || '')}"></label>
    <label class="field">Lieu<input type="text" name="lieu" value="${esc(p.lieu || '')}"></label>
    <label class="field">Morceaux, dans l'ordre (un par ligne)<textarea name="morceaux">${esc((p.morceaux || []).join('\n'))}</textarea></label>
    <label class="field">Remarques (tenue, rendez-vous…)<textarea name="remarques" style="min-height:80px">${esc(p.remarques || '')}</textarea></label>
    <label class="field">Position dans la liste<input type="number" name="ordre" value="${esc(p.ordre ?? 0)}"></label>
    <label class="check" style="align-self:flex-start"><input type="checkbox" name="publie" ${p.publie ? 'checked' : ''}>Visible par les musiciens</label>
    <div class="btns"><button class="btn btn-primary" type="submit">Enregistrer</button>${p.id ? '<button class="btn btn-danger" type="button" data-suppr>Supprimer</button>' : ''}</div>
  </form>`;
  zone.innerHTML = formulaire() + (liste.length ? `<div class="section-title">Programmes existants</div>` + liste.map(formulaire).join('') : '');
  zone.querySelectorAll('form').forEach((f) => {
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const data = {
        titre: f.titre.value.trim(), date: f.date.value.trim(), lieu: f.lieu.value.trim(),
        morceaux: f.morceaux.value.split('\n').map((m) => m.trim()).filter(Boolean),
        remarques: f.remarques.value.trim(), ordre: Number(f.ordre.value) || 0, publie: f.publie.checked,
      };
      try {
        if (f.dataset.id) await setDoc(doc(db, 'programmes', f.dataset.id), data);
        else await addDoc(collection(db, 'programmes'), data);
        toast('Programme enregistré.'); vueBureau();
      } catch (e) { erreur(e); }
    };
    const suppr = f.querySelector('[data-suppr]');
    if (suppr) suppr.onclick = async () => {
      if (!confirm('Supprimer ce programme ?')) return;
      try { await deleteDoc(doc(db, 'programmes', f.dataset.id)); toast('Programme supprimé.'); vueBureau(); } catch (e) { erreur(e); }
    };
  });
}

// ---- infos pratiques
async function bInfos(zone) {
  const s = await getDoc(doc(db, 'infos', 'pratiques'));
  zone.innerHTML = `<form class="card stack" id="infos">
    <h2>Infos pratiques</h2>
    <p class="hint">Texte affiché à tous les musiciens validés : tenues, lieux de répétition, contacts du bureau…</p>
    <textarea name="texte" style="min-height:280px">${esc(s.exists() ? s.data().texte : '')}</textarea>
    <button class="btn btn-primary" type="submit">Enregistrer</button>
  </form>`;
  const f = document.getElementById('infos');
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    try { await setDoc(doc(db, 'infos', 'pratiques'), { texte: f.texte.value }); toast('Infos enregistrées.'); } catch (e) { erreur(e); }
  };
}

// ---- pupitres et carnets
async function bPupitres(zone) {
  const bloc = (type, titre, liste, aide) => `<div class="card stack">
    <h2>${titre}</h2><p class="hint">${aide}</p>
    ${liste.map((x) => `<div class="row"><span>${esc(x.nom)}</span><button class="btn btn-danger" data-suppr-${type}="${esc(x.id)}">Supprimer</button></div>`).join('') || '<div class="meta">Aucun pour l\'instant.</div>'}
    <form class="row" data-ajout="${type}"><input type="text" name="nom" placeholder="Nom" required style="flex:1;min-width:160px"><button class="btn btn-primary" type="submit">Ajouter</button></form>
  </div>`;
  zone.innerHTML =
    bloc('pupitre', 'Pupitres', etat.pupitres, 'Chaque musicien ne voit que les parties des pupitres qui lui sont attribués.') +
    bloc('carnet', 'Carnets', etat.carnets, 'Par exemple : carnet patriotique, carnet d\'animation, carnet de Noël.');

  zone.querySelectorAll('[data-ajout]').forEach((f) => f.onsubmit = async (ev) => {
    ev.preventDefault();
    const type = f.dataset.ajout;
    const liste = type === 'pupitre' ? etat.pupitres : etat.carnets;
    try {
      await addDoc(collection(db, type === 'pupitre' ? 'pupitres' : 'carnets'), { nom: f.nom.value.trim(), ordre: liste.length });
      vueBureau();
    } catch (e) { erreur(e); }
  });
  zone.querySelectorAll('[data-suppr-pupitre],[data-suppr-carnet]').forEach((b) => b.onclick = async () => {
    const estPupitre = b.hasAttribute('data-suppr-pupitre');
    const id = estPupitre ? b.dataset.supprPupitre : b.dataset.supprCarnet;
    const msg = estPupitre
      ? 'Supprimer ce pupitre ? Les musiciens qui l\'avaient ne verront plus ses parties.'
      : 'Supprimer ce carnet ? Ses parties passeront dans « Hors carnet ».';
    if (!confirm(msg)) return;
    try { await deleteDoc(doc(db, estPupitre ? 'pupitres' : 'carnets', id)); vueBureau(); } catch (e) { erreur(e); }
  });
}
