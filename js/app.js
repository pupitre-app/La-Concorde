import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
import { SUPABASE } from './supabase-config.js';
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
  const code = String(e?.code ?? e?.statusCode ?? '');
  if (code === '23503') return toast('Impossible : des parties y sont encore rattachées. Supprimez-les d\'abord.');
  if (code === '42501' || code === '403' || /row-level security|not authorized|unauthorized/i.test(e?.message || '')) {
    return toast('Accès refusé. Vérifiez que votre compte a bien été validé.');
  }
  toast('Une erreur est survenue. Réessayez dans un instant.');
}

// Les appels Supabase renvoient { data, error } : on transforme l'erreur en exception.
function ok({ data, error }) {
  if (error) throw error;
  return data;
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
const configOk = Object.values(SUPABASE).every((v) => v && v !== 'A_REMPLIR');
if (!configOk) {
  app.innerHTML = `<div class="dark-screen"><div class="dark-inner">
    <div class="brand">${logoHtml()}<div><h1>${esc(ASSO.nom)}</h1><p>Installation en cours</p></div></div>
    <div class="notice">${icone('infos', 22, '#E2C277')}<div>L'appli n'est pas encore reliée à sa base de données. Le bureau doit compléter le fichier <strong>js/supabase-config.js</strong> (voir le fichier README du dépôt).</div></div>
  </div></div>`;
  throw new Error('Configuration Supabase manquante');
}

const sb = createClient(SUPABASE.url, SUPABASE.cle, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});
const BUCKET = 'partitions';

// ---------------------------------------------------------------- état
const etat = {
  user: null,
  profil: null,
  pupitres: [],
  carnets: [],
  ongletBureau: 'demandes',
  attente: null,
};
const estValide = () => etat.profil?.statut === 'valide';
const estBureau = () => estValide() && etat.profil?.role === 'bureau'; // administrateur : tous les droits
const DROITS = {
  membres: 'Valider les demandes et gérer les musiciens',
  agenda: "Gérer l'agenda",
  partitions: 'Déposer les partitions, gérer pupitres et carnets',
  programmes: 'Écrire les programmes',
  infos: 'Écrire les infos pratiques',
};
const aDroit = (d) => estBureau() || (estValide() && (etat.profil?.droits || []).includes(d));
const accesBureau = () => estBureau() || (estValide() && (etat.profil?.droits || []).length > 0);
const nomPupitre = (id) => etat.pupitres.find((p) => p.id === id)?.nom ?? 'Pupitre retiré';
const nomCarnet = (id) => etat.carnets.find((c) => c.id === id)?.nom ?? 'Hors carnet';
const mesPupitres = () => (etat.profil?.pupitres || []).filter((id) => etat.pupitres.some((p) => p.id === id));

async function chargerReferentiels() {
  const [p, c] = await Promise.all([sb.from('pupitres').select('*'), sb.from('carnets').select('*')]);
  etat.pupitres = ok(p).sort(parOrdre);
  etat.carnets = ok(c).sort(parOrdre);
}

async function chargerProfil() {
  // Le profil est créé par la base à la première connexion : on lui laisse un instant si besoin.
  for (let essai = 0; essai < 4; essai++) {
    const res = await sb.from('profils').select('*').eq('id', etat.user.id).maybeSingle();
    const profil = ok(res);
    if (profil) return profil;
    await new Promise((r) => setTimeout(r, 800));
  }
  return null;
}

// ---------------------------------------------------------------- connexion
async function connexionGoogle() {
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
  });
  if (error) erreur(error);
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
  document.getElementById('btn-sortir').onclick = deconnexion;
}

async function deconnexion() {
  await sb.auth.signOut();
  location.hash = '';
}

function arreterAttente() {
  clearInterval(etat.attente);
  etat.attente = null;
}

async function ouvrirSession(session) {
  arreterAttente();
  if (!session) {
    etat.user = null; etat.profil = null;
    return ecranConnexion();
  }
  if (etat.user?.id === session.user.id && etat.profil) return; // simple rafraîchissement du jeton
  etat.user = session.user;
  try {
    etat.profil = await chargerProfil();
  } catch (e) { erreur(e); }
  await appliquerProfil();
}

async function appliquerProfil() {
  if (!estValide()) {
    ecranAttente(etat.profil?.statut === 'refuse');
    if (etat.profil?.statut !== 'refuse' && !etat.attente) {
      // Vérifie toutes les 20 secondes si le bureau a validé la demande.
      etat.attente = setInterval(async () => {
        try {
          etat.profil = await chargerProfil();
          if (estValide()) { arreterAttente(); await appliquerProfil(); }
        } catch { /* nouvel essai au prochain passage */ }
      }, 20000);
    }
    return;
  }
  try { await chargerReferentiels(); } catch (e) { erreur(e); }
  afficher();
}

sb.auth.onAuthStateChange((evenement, session) => {
  if (evenement === 'TOKEN_REFRESHED' || evenement === 'USER_UPDATED') return;
  // Les appels à Supabase se font hors du rappel, comme le recommande la bibliothèque.
  setTimeout(() => ouvrirSession(session), 0);
});

// ---------------------------------------------------------------- routeur
window.addEventListener('hashchange', () => afficher());

function afficher() {
  if (!estValide()) return;
  const route = location.hash.replace(/^#\/?/, '').split('/')[0] || 'accueil';
  window.scrollTo(0, 0);
  const vues = { accueil: vueAccueil, agenda: vueAgenda, partitions: vuePartitions, programmes: vueProgrammes, infos: vueInfos, compte: vueCompte, bureau: vueBureau };
  (vues[route] || vueAccueil)();
}

// ---------------------------------------------------------------- accueil
function vueAccueil() {
  const prenom = (etat.profil.nom || '').split(' ')[0];
  const pupitres = mesPupitres().map(nomPupitre).join(' · ') || 'Aucun pupitre';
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
      <a class="prochaine" id="prochaine" href="#/agenda" hidden></a>
      <nav class="tiles" aria-label="Menu">
        ${tuile('#/agenda', 'agenda', 'Agenda', 'Répétitions et sorties')}
        ${tuile('#/partitions', 'partitions', 'Partitions', 'Mes carnets à imprimer')}
        ${tuile('#/programmes', 'programmes', 'Programmes', 'Ordre des morceaux')}
        ${tuile('#/infos', 'infos', 'Infos pratiques', 'Tenues, lieux, contacts')}
        ${accesBureau() ? `<a class="tile wide" href="#/bureau">${icone('bureau', 26, '#E2C277')}<span><span class="tile-title">Espace bureau</span><span class="tile-sub" id="sous-bureau">Gestion de l'appli</span></span></a>` : ''}
      </nav>
      ${social ? `<div class="stack"><div class="section-title">Suivez-nous</div><div class="social">${social}</div></div>` : ''}
    </div></div>
  </div>`;

  // Photo de fond : affichée seulement si le fichier existe.
  const img = new Image();
  img.onload = () => { const h = document.getElementById('hero'); if (h) h.style.backgroundImage = `url("${ASSO.photo}")`; };
  img.src = ASSO.photo;

  // Prochaine date qui concerne ce musicien, mise en avant en haut de l'accueil.
  chargerSeances().then((liste) => {
    const s = liste.find((x) => concerne(x));
    const el = document.getElementById('prochaine');
    if (!s || !el) return;
    const ordonnance = (etat.profil.famille === 'ordonnance' || etat.profil.famille === 'les_deux') && s.type === 'repetition' && s.ordonnance;
    el.innerHTML = `${icone('agenda', 22, '#E2C277')}<span><span class="eyebrow">${ordonnance ? "Instruments d'ordonnance : vous êtes attendus" : 'Votre prochaine date'}</span>
      <strong>${esc(s.titre || TYPES[s.type])}</strong><span>${esc(dateLongue(s.jour))}${s.heure ? ' · ' + esc(s.heure) : ''}${s.lieu ? ' · ' + esc(s.lieu) : ''}</span></span>`;
    el.hidden = false;
  }).catch(() => {});

  if (aDroit('membres')) {
    sb.from('profils').select('id', { count: 'exact', head: true }).eq('statut', 'en_attente').then(({ count }) => {
      const el = document.getElementById('sous-bureau');
      if (el && count) el.innerHTML = `${count} demande${count > 1 ? 's' : ''} en attente<span class="badge">${count}</span>`;
    });
  }
}

// ---------------------------------------------------------------- agenda
const TYPES = {
  repetition: 'Répétition',
  pupitre: 'Répétition de pupitre',
  generale: 'Générale',
  sortie: 'Sortie',
};
const FAMILLES = { harmonie: 'Harmonie', ordonnance: "Instruments d'ordonnance", les_deux: "Harmonie et instruments d'ordonnance" };
const aujourdhui = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-JJ, heure locale
const dateLongue = (jour) => new Date(`${jour}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const moisAnnee = (jour) => new Date(`${jour}T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

// Qui est convoqué : l'harmonie à chaque répétition, les instruments d'ordonnance quand ils sont
// ajoutés, tout le monde pour une générale ou une sortie, les pupitres cochés pour une répétition de pupitre.
function convocation(s) {
  if (s.type === 'generale' || s.type === 'sortie') return 'Tout le monde';
  if (s.type === 'pupitre') return `Pupitres : ${(s.pupitres || []).map(nomPupitre).join(', ') || 'à préciser'}`;
  return s.ordonnance ? "Harmonie + instruments d'ordonnance" : 'Harmonie';
}

function concerne(s, profil = etat.profil) {
  const famille = profil.famille || 'harmonie';
  if (s.type === 'generale' || s.type === 'sortie') return true;
  if (s.type === 'pupitre') return (s.pupitres || []).some((id) => (profil.pupitres || []).includes(id));
  if (famille === 'ordonnance') return !!s.ordonnance;
  return true;
}

async function chargerSeances() {
  const liste = ok(await sb.from('seances').select('*').gte('jour', aujourdhui()).order('jour'));
  return liste.sort((x, y) => x.jour.localeCompare(y.jour) || String(x.heure).localeCompare(String(y.heure)));
}

function carteSeance(s, { bureau = false } = {}) {
  const pourMoi = concerne(s);
  const morceaux = (s.morceaux || []).filter(Boolean);
  const plein = s.type === 'sortie' || s.type === 'generale';
  return `<div class="card seance ${esc(s.type)}${plein ? ' plein' : ''}${!pourMoi && !bureau ? ' pas-pour-moi' : ''}">
    <div class="row">
      <div class="row-main">
        <div class="seance-date">${esc(dateLongue(s.jour))}${s.heure ? ' · ' + esc(s.heure) : ''}</div>
        <h2>${esc(s.titre || TYPES[s.type])}</h2>
      </div>
      ${bureau ? '' : `<span class="statut ${pourMoi ? 'oui' : 'non'}">${pourMoi ? 'Vous êtes attendu' : 'Pas convoqué'}</span>`}
    </div>
    <div class="meta">${esc(s.titre ? TYPES[s.type] + ' · ' : '')}${esc(convocation(s))}</div>
    ${s.lieu ? `<div class="meta">Lieu : ${esc(s.lieu)}</div>` : ''}
    ${s.tenue ? `<div class="meta">Tenue : ${esc(s.tenue)}</div>` : ''}
    ${morceaux.length ? `<div class="meta">Au programme :</div><ol class="morceaux">${morceaux.map((m) => `<li>${esc(m)}</li>`).join('')}</ol>` : ''}
    ${s.remarques ? `<div class="prose meta">${esc(s.remarques)}</div>` : ''}
  </div>`;
}

async function vueAgenda() {
  app.innerHTML = page('Agenda', '<div class="empty">Chargement…</div>');
  let liste = [];
  try { liste = await chargerSeances(); } catch (e) { erreur(e); }
  let mois = '';
  const blocs = liste.map((s) => {
    const m = moisAnnee(s.jour);
    const titre = m !== mois ? `<div class="section-title">${esc(m)}</div>` : '';
    mois = m;
    return titre + carteSeance(s);
  }).join('');
  const google = ASSO.agendaEmbed
    ? `<a class="btn btn-ghost" href="${esc(ASSO.agendaEmbed.replace('/embed?', '/r?'))}" target="_blank" rel="noopener">Ouvrir aussi le Google Agenda ${icone('externe', 14)}</a>`
    : '';
  app.querySelector('.content').innerHTML = (blocs || '<div class="empty">Aucune date à venir pour l\'instant.</div>') + google;
}

// ---------------------------------------------------------------- partitions
function trierPartitions(liste) {
  return liste.sort((a, b) => (Number(a.numero) || 9999) - (Number(b.numero) || 9999) || String(a.titre).localeCompare(String(b.titre), 'fr'));
}

function grouperParCarnet(liste) {
  const groupes = new Map();
  for (const c of etat.carnets) groupes.set(c.id, { nom: c.nom, items: [] });
  groupes.set('', { nom: 'Hors carnet', items: [] });
  for (const p of liste) (groupes.get(p.carnet_id || '') || groupes.get('')).items.push(p);
  return [...groupes.values()].filter((g) => g.items.length);
}

function nomFichier(p) {
  return `${p.numero ? p.numero + ' - ' : ''}${p.titre} - ${nomPupitre(p.pupitre_id)}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ');
}

async function preparerPdf(p) {
  const { filigraner } = await import('./watermark.js');
  const fichier = ok(await sb.storage.from(BUCKET).download(p.chemin));
  const signe = await filigraner(await fichier.arrayBuffer(), { nom: etat.profil.nom || etat.user.email, asso: ASSO.nom });
  return URL.createObjectURL(new Blob([signe], { type: 'application/pdf' }));
}

async function vuePartitions() {
  app.innerHTML = page('Partitions', '<div class="empty">Chargement…</div>');
  const mes = mesPupitres();
  let liste = [];
  if (mes.length) {
    try { liste = trierPartitions(ok(await sb.from('partitions').select('*').in('pupitre_id', mes))); } catch (e) { erreur(e); }
  }
  const groupes = grouperParCarnet(liste);
  const contenu = !mes.length
    ? '<div class="empty">Aucun pupitre ne vous est encore attribué. Le bureau s\'en occupe.</div>'
    : !groupes.length
      ? '<div class="empty">Aucune partition pour votre pupitre pour l\'instant.</div>'
      : `<p class="hint">Chaque partie porte votre nom en filigrane. Merci de la garder pour votre usage au sein de La Concorde.</p>` +
        groupes.map((g) => `<div class="section-title">${esc(g.nom)}</div>` + g.items.map((p) => `
          <div class="card"><div class="row">
            <div class="row-main"><div class="part-title">${p.numero ? esc(p.numero) + ' · ' : ''}${esc(p.titre)}</div><div class="meta">${esc(nomPupitre(p.pupitre_id))}</div></div>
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
    ${p.date_texte || p.lieu ? `<div class="meta">${esc([p.date_texte, p.lieu].filter(Boolean).join(' · '))}</div>` : ''}
    ${morceaux.length ? `<ol class="morceaux">${morceaux.map((m) => `<li>${esc(m)}</li>`).join('')}</ol>` : '<div class="meta">Programme à venir.</div>'}
    ${p.remarques ? `<div class="prose meta">${esc(p.remarques)}</div>` : ''}
  </div>`;
}

async function vueProgrammes() {
  app.innerHTML = page('Programmes', '<div class="empty">Chargement…</div>');
  let liste = [];
  try { liste = ok(await sb.from('programmes').select('*').eq('publie', true).order('ordre')); } catch (e) { erreur(e); }
  app.querySelector('.content').innerHTML = liste.length ? liste.map(carteProgramme).join('') : '<div class="empty">Aucun programme publié pour l\'instant.</div>';
}

// ---------------------------------------------------------------- infos pratiques
async function lireInfos() {
  const ligne = ok(await sb.from('infos').select('texte').eq('id', 'pratiques').maybeSingle());
  return ligne?.texte || '';
}

async function vueInfos() {
  app.innerHTML = page('Infos pratiques', '<div class="empty">Chargement…</div>');
  let texte = '';
  try { texte = await lireInfos(); } catch (e) { erreur(e); }
  app.querySelector('.content').innerHTML = texte ? `<div class="card"><div class="prose">${esc(texte)}</div></div>` : '<div class="empty">Aucune information pour l\'instant.</div>';
}

// ---------------------------------------------------------------- compte
function vueCompte() {
  const p = etat.profil;
  app.innerHTML = page('Mon compte', `<div class="card">
    <h2>${esc(p.nom)}</h2>
    <div class="meta">${esc(p.email)}</div>
    <div class="meta">Pupitre : ${esc(mesPupitres().map(nomPupitre).join(', ') || 'aucun')}</div>
    <div class="meta">${esc(FAMILLES[p.famille || 'harmonie'])}</div>
    ${p.fonction ? `<div class="meta">${esc(p.fonction)}</div>` : ''}
    ${estBureau() ? '<div class="meta">Administrateur de l\'appli</div>' : (p.droits || []).length ? `<div class="meta">Droits : ${esc(p.droits.map((d) => DROITS[d]).join(', '))}</div>` : ''}
  </div>
  <button class="btn btn-ghost" id="btn-sortir">Se déconnecter</button>`);
  document.getElementById('btn-sortir').onclick = deconnexion;
}

// ================================================================ ESPACE BUREAU
const ONGLETS = [
  ['demandes', 'Demandes', 'membres'], ['agenda', 'Agenda', 'agenda'], ['musiciens', 'Musiciens', 'membres'],
  ['partitions', 'Partitions', 'partitions'], ['programmes', 'Programmes', 'programmes'],
  ['infos', 'Infos pratiques', 'infos'], ['pupitres', 'Pupitres et carnets', 'partitions'],
];

function cochesPupitres(nom, choisis = []) {
  if (!etat.pupitres.length) return '<p class="hint">Créez d\'abord les pupitres (onglet « Pupitres et carnets »).</p>';
  return `<div class="checks">${etat.pupitres.map((p) => `<label class="check"><input type="checkbox" name="${nom}" value="${esc(p.id)}" ${choisis.includes(p.id) ? 'checked' : ''}>${esc(p.nom)}</label>`).join('')}</div>`;
}
const choixFamille = (actuelle = 'harmonie') =>
  `<label class="field">Famille<select name="famille">${Object.entries(FAMILLES).map(([k, v]) => `<option value="${k}" ${k === actuelle ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
const cochesValeurs = (racine, nom) => [...racine.querySelectorAll(`input[name="${nom}"]:checked`)].map((i) => i.value);

async function majProfil(id, champs) {
  const lignes = ok(await sb.from('profils').update(champs).eq('id', id).select('id'));
  if (!lignes?.length) throw Object.assign(new Error('Modification refusée'), { code: '42501' });
  if (id === etat.user.id) etat.profil = { ...etat.profil, ...champs };
}

async function vueBureau() {
  if (!accesBureau()) { location.hash = ''; return; }
  const onglets = ONGLETS.filter(([, , droit]) => aDroit(droit));
  if (!onglets.some(([id]) => id === etat.ongletBureau)) etat.ongletBureau = onglets[0][0];
  app.innerHTML = page('Espace bureau', `
    <div class="tabs" role="tablist">${onglets.map(([id, nom]) => `<button class="tab" role="tab" data-onglet="${id}" aria-selected="${etat.ongletBureau === id}">${nom}</button>`).join('')}</div>
    <div id="bureau" class="stack"><div class="empty">Chargement…</div></div>`);
  app.querySelectorAll('[data-onglet]').forEach((b) => b.onclick = () => { etat.ongletBureau = b.dataset.onglet; vueBureau(); });
  const zone = document.getElementById('bureau');
  try {
    await chargerReferentiels();
    await ({ demandes: bDemandes, agenda: bAgenda, musiciens: bMusiciens, partitions: bPartitions, programmes: bProgrammes, infos: bInfos, pupitres: bPupitres })[etat.ongletBureau](zone);
  } catch (e) { erreur(e); zone.innerHTML = '<div class="empty">Impossible de charger cette partie.</div>'; }
}

// ---- demandes en attente
async function bDemandes(zone) {
  const liste = ok(await sb.from('profils').select('*').eq('statut', 'en_attente').order('cree_le'));
  if (!liste.length) { zone.innerHTML = '<div class="empty">Aucune demande en attente.</div>'; return; }
  zone.innerHTML = liste.map((u) => `<form class="card stack" data-id="${esc(u.id)}">
    <div><h3>${esc(u.nom)}</h3><div class="meta">${esc(u.email)}</div></div>
    <div class="section-title" style="margin:0">Pupitre(s)</div>
    ${cochesPupitres('pupitre')}
    ${choixFamille()}
    <label class="field">Fonction dans l'association (facultatif)<input type="text" name="fonction" placeholder="ex. Trésorier adjoint"></label>
    <div class="btns"><button class="btn btn-primary" type="submit">Valider l'accès</button><button class="btn btn-danger" type="button" data-refuser>Refuser</button></div>
  </form>`).join('');
  zone.querySelectorAll('form').forEach((f) => {
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const pupitres = cochesValeurs(f, 'pupitre');
      if (!pupitres.length) return toast('Choisissez au moins un pupitre.');
      try { await majProfil(f.dataset.id, { statut: 'valide', pupitres, famille: f.elements.famille.value, fonction: f.elements.fonction.value.trim() }); toast('Accès validé.'); vueBureau(); } catch (e) { erreur(e); }
    };
    f.querySelector('[data-refuser]').onclick = async () => {
      if (!confirm('Refuser cette demande ?')) return;
      try { await majProfil(f.dataset.id, { statut: 'refuse' }); toast('Demande refusée.'); vueBureau(); } catch (e) { erreur(e); }
    };
  });
}

// ---- agenda
async function bAgenda(zone) {
  const liste = await chargerSeances();
  const options = Object.entries(TYPES).map(([k, v]) => [k, v]);
  const formulaire = (s = {}) => `<form class="card stack" data-id="${esc(s.id || '')}">
    <h2>${s.id ? 'Modifier' : 'Nouvelle date'}</h2>
    <label class="field">Type<select name="type">${options.map(([k, v]) => `<option value="${k}" ${k === (s.type || 'repetition') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="field">Intitulé (facultatif, ex. « Exercice de défilé », « Concert de printemps »)<input type="text" name="titre" value="${esc(s.titre || '')}"></label>
    <div class="row" style="align-items:flex-end">
      <label class="field" style="flex:1;min-width:150px">Date<input type="date" name="jour" required value="${esc(s.jour || '')}"></label>
      <label class="field" style="flex:1;min-width:120px">Heure<input type="text" name="heure" placeholder="ex. 20h30" value="${esc(s.heure || '')}"></label>
    </div>
    <label class="field">Lieu<input type="text" name="lieu" value="${esc(s.lieu || '')}"></label>
    <div data-pour="repetition"><label class="check"><input type="checkbox" name="ordonnance" ${s.ordonnance ? 'checked' : ''}>Instruments d'ordonnance attendus</label>
      <p class="hint" style="margin-top:6px">L'harmonie est toujours convoquée. Cochez quand les instruments d'ordonnance doivent venir aussi.</p></div>
    <div data-pour="pupitre"><div class="section-title" style="margin:0 0 8px">Pupitres convoqués</div>${cochesPupitres('pupitre', s.pupitres || [])}</div>
    <label class="field">Morceaux travaillés ou joués (un par ligne)<textarea name="morceaux" style="min-height:100px">${esc((s.morceaux || []).join('\n'))}</textarea></label>
    <label class="field">Tenue<input type="text" name="tenue" value="${esc(s.tenue || '')}"></label>
    <label class="field">Remarques<textarea name="remarques" style="min-height:70px">${esc(s.remarques || '')}</textarea></label>
    <div class="btns"><button class="btn btn-primary" type="submit">Enregistrer</button>${s.id ? '<button class="btn btn-danger" type="button" data-suppr>Supprimer</button>' : ''}</div>
  </form>`;
  zone.innerHTML = formulaire() + (liste.length ? `<div class="section-title">Dates à venir</div>` + liste.map((s) => `
    <div class="stack">${carteSeance(s, { bureau: true })}<details class="card"><summary>Modifier cette date</summary>${formulaire(s)}</details></div>`).join('') : '');

  zone.querySelectorAll('form').forEach((f) => {
    const el = f.elements;
    const montrer = () => f.querySelectorAll('[data-pour]').forEach((d) => { d.hidden = d.dataset.pour !== el.type.value; });
    el.type.onchange = montrer; montrer();
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const type = el.type.value;
      const data = {
        type, titre: el.titre.value.trim(), jour: el.jour.value, heure: el.heure.value.trim(), lieu: el.lieu.value.trim(),
        morceaux: el.morceaux.value.split('\n').map((m) => m.trim()).filter(Boolean),
        ordonnance: type === 'repetition' && el.ordonnance.checked,
        pupitres: type === 'pupitre' ? cochesValeurs(f, 'pupitre') : [],
        tenue: el.tenue.value.trim(), remarques: el.remarques.value.trim(),
      };
      if (type === 'pupitre' && !data.pupitres.length) return toast('Cochez au moins un pupitre.');
      try {
        if (f.dataset.id) ok(await sb.from('seances').update(data).eq('id', f.dataset.id));
        else ok(await sb.from('seances').insert(data));
        toast('Date enregistrée.'); vueBureau();
      } catch (e) { erreur(e); }
    };
    const suppr = f.querySelector('[data-suppr]');
    if (suppr) suppr.onclick = async () => {
      if (!confirm('Supprimer cette date ?')) return;
      try { ok(await sb.from('seances').delete().eq('id', f.dataset.id)); toast('Date supprimée.'); vueBureau(); } catch (e) { erreur(e); }
    };
  });
}

// ---- musiciens
async function bMusiciens(zone) {
  const tous = ok(await sb.from('profils').select('*').neq('statut', 'en_attente').order('nom'));
  if (!tous.length) { zone.innerHTML = '<div class="empty">Aucun musicien pour l\'instant.</div>'; return; }
  const moi = etat.user.id;
  const admin = estBureau();
  const carte = (u) => {
    const protege = u.role === 'bureau' && !admin; // seul un administrateur modifie un autre administrateur
    if (protege) return `<div class="card"><h3>${esc(u.nom)}</h3><div class="meta">${esc(u.email)}</div>
      ${u.fonction ? `<div class="meta">${esc(u.fonction)}</div>` : ''}<div class="meta">Administrateur de l'appli</div></div>`;
    return `<form class="card stack" data-id="${esc(u.id)}">
    <div class="meta">${esc(u.email)}${u.statut === 'refuse' ? ' · <strong>accès désactivé</strong>' : ''}</div>
    <label class="field">Nom<input type="text" name="nom" value="${esc(u.nom)}" required></label>
    <label class="field">Fonction dans l'association<input type="text" name="fonction" value="${esc(u.fonction || '')}" placeholder="ex. Président, Trésorier adjoint, Bibliothécaire"></label>
    ${cochesPupitres('pupitre', u.pupitres || [])}
    ${choixFamille(u.famille)}
    ${admin ? `<div class="section-title" style="margin:0">Accès à l'espace bureau</div>
      <label class="check" style="align-self:flex-start"><input type="checkbox" name="admin" ${u.role === 'bureau' ? 'checked' : ''} ${u.id === moi ? 'disabled' : ''}>Administrateur (tous les droits)</label>
      <div class="checks" data-droits>${Object.entries(DROITS).map(([k, v]) => `<label class="check"><input type="checkbox" name="droit" value="${k}" ${(u.droits || []).includes(k) ? 'checked' : ''}>${v}</label>`).join('')}</div>` : ''}
    <div class="btns">
      <button class="btn btn-primary" type="submit">Enregistrer</button>
      ${u.id === moi ? '' : u.statut === 'refuse'
        ? '<button class="btn btn-ghost" type="button" data-reactiver>Réactiver l\'accès</button>'
        : '<button class="btn btn-danger" type="button" data-retirer>Retirer l\'accès</button>'}
    </div>
  </form>`;
  };
  zone.innerHTML = `<p class="hint">Le nom ci-dessous est celui imprimé en filigrane sur les partitions.${admin ? ' Un administrateur a tous les droits ; sinon, cochez seulement ce que la personne doit pouvoir gérer.' : ''}</p>` + tous.map(carte).join('');
  zone.querySelectorAll('form').forEach((f) => {
    const id = f.dataset.id;
    const el = f.elements;
    const caseAdmin = el.admin;
    const majDroits = () => { const d = f.querySelector('[data-droits]'); if (d && caseAdmin) d.hidden = caseAdmin.checked; };
    if (caseAdmin) { caseAdmin.onchange = majDroits; majDroits(); }
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const maj = { nom: el.nom.value.trim(), fonction: el.fonction.value.trim(), pupitres: cochesValeurs(f, 'pupitre'), famille: el.famille.value };
      if (admin && id !== moi) {
        maj.role = caseAdmin.checked ? 'bureau' : 'musicien';
        maj.droits = caseAdmin.checked ? [] : cochesValeurs(f, 'droit');
      }
      try { await majProfil(id, maj); toast('Enregistré.'); } catch (e) { erreur(e); }
    };
    const retirer = f.querySelector('[data-retirer]');
    if (retirer) retirer.onclick = async () => {
      if (!confirm('Retirer l\'accès à ce compte ? Il ne verra plus aucune partition.')) return;
      const champs = admin ? { statut: 'refuse', role: 'musicien', droits: [] } : { statut: 'refuse' };
      try { await majProfil(id, champs); toast('Accès retiré.'); vueBureau(); } catch (e) { erreur(e); }
    };
    const reactiver = f.querySelector('[data-reactiver]');
    if (reactiver) reactiver.onclick = async () => {
      try { await majProfil(id, { statut: 'valide' }); toast('Accès réactivé.'); vueBureau(); } catch (e) { erreur(e); }
    };
  });
}

// ---- partitions
async function bPartitions(zone) {
  const toutes = trierPartitions(ok(await sb.from('partitions').select('*')));
  const filtre = etat.filtrePupitre ?? '';
  const visibles = filtre ? toutes.filter((p) => p.pupitre_id === filtre) : toutes;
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
    <select id="filtre" style="max-width:220px" aria-label="Filtrer par pupitre">${options(etat.pupitres, filtre, 'Tous les pupitres')}</select></div>
  ${visibles.length ? visibles.map((p) => `<div class="card"><div class="row">
      <div class="row-main"><div class="part-title">${p.numero ? esc(p.numero) + ' · ' : ''}${esc(p.titre)}</div><div class="meta">${esc(nomPupitre(p.pupitre_id))} · ${esc(nomCarnet(p.carnet_id))}</div></div>
      <button class="btn btn-danger" data-suppr="${esc(p.id)}">Supprimer</button>
    </div></div>`).join('') : '<div class="empty">Aucune partie.</div>'}`;

  document.getElementById('filtre').onchange = (e) => { etat.filtrePupitre = e.target.value; vueBureau(); };
  const f = document.getElementById('ajout');
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const fichier = f.elements.fichier.files[0];
    if (!fichier) return;
    if (fichier.type && fichier.type !== 'application/pdf') return toast('Le fichier doit être un PDF.');
    const bouton = f.querySelector('button[type="submit"]');
    bouton.disabled = true; bouton.textContent = 'Envoi…';
    const pupitreId = f.elements.pupitre.value;
    const propre = fichier.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-');
    const chemin = `${pupitreId}/${Date.now()}-${propre}`;
    const champs = { titre: f.elements.titre.value.trim(), numero: f.elements.numero.value.trim(), carnet: f.elements.carnet.value };
    try {
      ok(await sb.storage.from(BUCKET).upload(chemin, fichier, { contentType: 'application/pdf' }));
      try {
        ok(await sb.from('partitions').insert({
          titre: champs.titre, numero: champs.numero, carnet_id: champs.carnet || null, pupitre_id: pupitreId, chemin,
        }));
      } catch (e) {
        await sb.storage.from(BUCKET).remove([chemin]); // pas de fichier orphelin
        throw e;
      }
      etat.dernierAjout = champs;
      toast(`Partie ajoutée pour ${nomPupitre(pupitreId)}.`);
      vueBureau();
    } catch (e) { erreur(e); bouton.disabled = false; bouton.textContent = 'Envoyer'; }
  };
  const parId = new Map(toutes.map((p) => [p.id, p]));
  zone.querySelectorAll('[data-suppr]').forEach((b) => b.onclick = async () => {
    const p = parId.get(b.dataset.suppr);
    if (!confirm(`Supprimer « ${p.titre} » (${nomPupitre(p.pupitre_id)}) ?`)) return;
    try {
      ok(await sb.storage.from(BUCKET).remove([p.chemin]));
      ok(await sb.from('partitions').delete().eq('id', p.id));
      toast('Partie supprimée.'); vueBureau();
    } catch (e) { erreur(e); }
  });
}

// ---- programmes
async function bProgrammes(zone) {
  const liste = ok(await sb.from('programmes').select('*').order('ordre'));
  const formulaire = (p = {}) => `<form class="card stack" data-id="${esc(p.id || '')}">
    <h2>${p.id ? 'Modifier' : 'Nouveau programme'}</h2>
    <label class="field">Titre (ex. nom du concert)<input type="text" name="titre" required value="${esc(p.titre || '')}"></label>
    <label class="field">Date (texte libre)<input type="text" name="date_texte" value="${esc(p.date_texte || '')}"></label>
    <label class="field">Lieu<input type="text" name="lieu" value="${esc(p.lieu || '')}"></label>
    <label class="field">Morceaux, dans l'ordre (un par ligne)<textarea name="morceaux">${esc((p.morceaux || []).join('\n'))}</textarea></label>
    <label class="field">Remarques (tenue, rendez-vous…)<textarea name="remarques" style="min-height:80px">${esc(p.remarques || '')}</textarea></label>
    <label class="field">Position dans la liste<input type="number" name="ordre" value="${esc(p.ordre ?? 0)}"></label>
    <label class="check" style="align-self:flex-start"><input type="checkbox" name="publie" ${p.publie ? 'checked' : ''}>Visible par les musiciens</label>
    <div class="btns"><button class="btn btn-primary" type="submit">Enregistrer</button>${p.id ? '<button class="btn btn-danger" type="button" data-suppr>Supprimer</button>' : ''}</div>
  </form>`;
  zone.innerHTML = formulaire() + (liste.length ? `<div class="section-title">Programmes existants</div>` + liste.map(formulaire).join('') : '');
  zone.querySelectorAll('form').forEach((f) => {
    const el = f.elements;
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const data = {
        titre: el.titre.value.trim(), date_texte: el.date_texte.value.trim(), lieu: el.lieu.value.trim(),
        morceaux: el.morceaux.value.split('\n').map((m) => m.trim()).filter(Boolean),
        remarques: el.remarques.value.trim(), ordre: Number(el.ordre.value) || 0, publie: el.publie.checked,
      };
      try {
        if (f.dataset.id) ok(await sb.from('programmes').update(data).eq('id', f.dataset.id));
        else ok(await sb.from('programmes').insert(data));
        toast('Programme enregistré.'); vueBureau();
      } catch (e) { erreur(e); }
    };
    const suppr = f.querySelector('[data-suppr]');
    if (suppr) suppr.onclick = async () => {
      if (!confirm('Supprimer ce programme ?')) return;
      try { ok(await sb.from('programmes').delete().eq('id', f.dataset.id)); toast('Programme supprimé.'); vueBureau(); } catch (e) { erreur(e); }
    };
  });
}

// ---- infos pratiques
async function bInfos(zone) {
  const texte = await lireInfos();
  zone.innerHTML = `<form class="card stack" id="infos">
    <h2>Infos pratiques</h2>
    <p class="hint">Texte affiché à tous les musiciens validés : tenues, lieux de répétition, contacts du bureau…</p>
    <textarea name="texte" style="min-height:280px" aria-label="Infos pratiques">${esc(texte)}</textarea>
    <button class="btn btn-primary" type="submit">Enregistrer</button>
  </form>`;
  const f = document.getElementById('infos');
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    try { ok(await sb.from('infos').upsert({ id: 'pratiques', texte: f.elements.texte.value })); toast('Infos enregistrées.'); } catch (e) { erreur(e); }
  };
}

// ---- pupitres et carnets
async function bPupitres(zone) {
  const bloc = (type, titre, liste, aide) => `<div class="card stack">
    <h2>${titre}</h2><p class="hint">${aide}</p>
    ${liste.map((x) => `<div class="row"><span>${esc(x.nom)}</span><button class="btn btn-danger" data-suppr="${type}" data-id="${esc(x.id)}">Supprimer</button></div>`).join('') || '<div class="meta">Aucun pour l\'instant.</div>'}
    <form class="row" data-ajout="${type}"><input type="text" name="nom" placeholder="Nom" aria-label="Nom" required style="flex:1;min-width:160px"><button class="btn btn-primary" type="submit">Ajouter</button></form>
  </div>`;
  zone.innerHTML =
    bloc('pupitres', 'Pupitres', etat.pupitres, 'Chaque musicien ne voit que les parties des pupitres qui lui sont attribués.') +
    bloc('carnets', 'Carnets', etat.carnets, 'Par exemple : carnet patriotique, carnet d\'animation, carnet de Noël.');

  zone.querySelectorAll('[data-ajout]').forEach((f) => f.onsubmit = async (ev) => {
    ev.preventDefault();
    const table = f.dataset.ajout;
    const liste = table === 'pupitres' ? etat.pupitres : etat.carnets;
    try { ok(await sb.from(table).insert({ nom: f.elements.nom.value.trim(), ordre: liste.length })); vueBureau(); } catch (e) { erreur(e); }
  });
  zone.querySelectorAll('[data-suppr]').forEach((b) => b.onclick = async () => {
    const table = b.dataset.suppr;
    const msg = table === 'pupitres'
      ? 'Supprimer ce pupitre ? Il faut d\'abord avoir supprimé ses parties.'
      : 'Supprimer ce carnet ? Ses parties passeront dans « Hors carnet ».';
    if (!confirm(msg)) return;
    try { ok(await sb.from(table).delete().eq('id', b.dataset.id)); vueBureau(); } catch (e) { erreur(e); }
  });
}
