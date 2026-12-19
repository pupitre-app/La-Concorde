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
  presences: 'Pointer les présences',
  materiel: 'Gérer le matériel et les prêts',
  medailles: 'Suivre les médailles',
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
      <div class="anniv" id="anniv" hidden></div>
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

  // Anniversaires du jour.
  sb.rpc('anniversaires', { jours: 0 }).then(({ data }) => {
    const el = document.getElementById('anniv');
    if (!el || !data?.length) return;
    const moi = data.some((a) => a.nom === etat.profil.nom && a.jour === etat.profil.anniv_jour && a.mois === etat.profil.anniv_mois);
    const autres = data.filter((a) => !(a.nom === etat.profil.nom && moi)).map((a) => a.nom);
    el.innerHTML = moi
      ? `Joyeux anniversaire, ${esc(prenom)} ! Toute La Concorde vous le souhaite.${autres.length ? `<br><span class="meta">C'est aussi l'anniversaire de ${esc(autres.join(', '))}.</span>` : ''}`
      : `Aujourd'hui, c'est l'anniversaire de <strong>${esc(autres.join(', '))}</strong>. Pensez à le lui souhaiter !`;
    el.hidden = false;
  });

  // Prochaine date qui concerne ce musicien, mise en avant en haut de l'accueil.
  Promise.all([chargerSeances(), mesReponses()]).then(([liste, reponses]) => {
    const s = liste.find((x) => concerne(x));
    const el = document.getElementById('prochaine');
    if (!s || !el) return;
    const ordonnance = (etat.profil.famille === 'ordonnance' || etat.profil.famille === 'les_deux') && s.type === 'repetition' && s.ordonnance;
    el.innerHTML = `${icone('agenda', 22, '#E2C277')}<span><span class="eyebrow">${ordonnance ? "Instruments d'ordonnance : vous êtes attendus" : 'Votre prochaine date'}</span>
      <strong>${esc(s.titre || TYPES[s.type])}</strong><span>${esc(dateLongue(s.jour))}${s.heure ? ' · ' + esc(s.heure) : ''}${s.lieu ? ' · ' + esc(s.lieu) : ''}</span>
      <span class="a-repondre">${reponses[s.id] ? `Votre réponse : ${esc(REPONSES[reponses[s.id]])}` : 'Pas encore répondu : dites si vous venez'}</span></span>`;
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
// Types et couleurs repris de la feuille de route des musiciens (planning 2026-2027, version 20).
const TYPES = {
  repetition: 'Répétition',
  defile: 'Exercice de défilé',
  pupitre: 'Répétition de pupitre',
  generale: 'Générale',
  concert: 'Concert',
  ceremonie: 'Cérémonie',
  animation: 'Animation',
  sortie: 'Autre sortie',
  vie_asso: 'Vie associative',
  repos: 'Repos',
};
const LEGENDE = {
  repetition: 'séance de travail ordinaire',
  defile: 'travail de la marche, carnet patriotique',
  generale: 'mise au point avant une sortie, tout le monde',
  concert: 'concert ou prestation scénique',
  ceremonie: 'cérémonie patriotique ou religieuse',
  animation: 'marché de Noël, brocante, parade',
  vie_asso: 'AG, repas, pas de répétition',
  repos: 'vacances scolaires, trêve',
};
// Ces types convoquent tout le monde ; les sorties ressortent en couleur pleine.
const POUR_TOUS = ['generale', 'concert', 'ceremonie', 'animation', 'sortie', 'vie_asso'];
const SORTIES = ['concert', 'ceremonie', 'animation', 'sortie'];
const FAMILLES = { harmonie: 'Harmonie', ordonnance: "Instruments d'ordonnance", les_deux: "Harmonie et instruments d'ordonnance" };
const aujourdhui = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-JJ, heure locale
const dateLongue = (jour) => new Date(`${jour}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dateCourte = (jour) => new Date(`${jour}T12:00:00`).toLocaleDateString('fr-FR');
const ajouterJours = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const moisAnnee = (jour) => new Date(`${jour}T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

// Qui est convoqué : l'harmonie à chaque répétition, les instruments d'ordonnance quand ils sont
// ajoutés, tout le monde pour une générale ou une sortie, les pupitres cochés pour une répétition de pupitre.
function convocation(s) {
  if (s.type === 'repos') return 'Pas de répétition';
  if (s.type === 'defile') return "Harmonie + instruments d'ordonnance";
  if (POUR_TOUS.includes(s.type)) return 'Tout le monde';
  if (s.type === 'pupitre') return `Pupitres : ${(s.pupitres || []).map(nomPupitre).join(', ') || 'à préciser'}`;
  return s.ordonnance ? "Harmonie + instruments d'ordonnance" : 'Harmonie';
}

function concerne(s, profil = etat.profil) {
  const famille = profil.famille || 'harmonie';
  if (s.type === 'repos') return false;
  if (s.type === 'defile' || POUR_TOUS.includes(s.type)) return true;
  if (s.type === 'pupitre') return (s.pupitres || []).some((id) => (profil.pupitres || []).includes(id));
  if (famille === 'ordonnance') return !!s.ordonnance;
  return true;
}

async function chargerSeances() {
  const liste = ok(await sb.from('seances').select('*').gte('jour', aujourdhui()).order('jour'));
  return liste.sort((x, y) => x.jour.localeCompare(y.jour) || (!x.heure - !y.heure) || String(x.heure).localeCompare(String(y.heure)));
}

const REPONSES = { oui: 'Je viens', peut_etre: 'Peut-être', non: 'Absent' };

function boutonsReponse(s, actuelle) {
  return `<div class="reponses" role="group" aria-label="Votre réponse">${Object.entries(REPONSES).map(([k, v]) =>
    `<button class="rep rep-${k}" data-rep="${k}" data-seance="${esc(s.id)}" aria-pressed="${actuelle === k}">${v}</button>`).join('')}</div>`;
}

function carteSeance(s, { bureau = false, reponse = null, extra = '' } = {}) {
  const pourMoi = concerne(s);
  const morceaux = (s.morceaux || []).filter(Boolean);
  const plein = SORTIES.includes(s.type);
  const repos = s.type === 'repos';
  return `<div class="card seance ${esc(s.type)}${plein ? ' plein' : ''}${!pourMoi && !bureau ? ' pas-pour-moi' : ''}">
    <div class="row">
      <div class="row-main">
        <div class="seance-date">${esc(dateLongue(s.jour))}${s.heure ? ' · ' + esc(s.heure) : ''}</div>
        <h2>${esc(s.titre || TYPES[s.type])}</h2>
      </div>
      ${bureau || repos ? '' : `<span class="statut ${pourMoi ? 'oui' : 'non'}">${pourMoi ? 'Vous êtes attendu' : 'Pas convoqué'}</span>`}
    </div>
    <div class="meta">${esc(s.titre ? TYPES[s.type] + ' · ' : '')}${esc(convocation(s))}</div>
    ${s.statut ? `<div class="incertain">${esc(s.statut)}</div>` : ''}
    ${s.lieu ? `<div class="meta">Lieu : ${esc(s.lieu)}</div>` : ''}
    ${s.a_apporter ? `<div class="apporter">À apporter : ${esc(s.a_apporter)}</div>` : ''}
    ${s.tenue ? `<div class="apporter">Tenue : ${esc(s.tenue)}</div>` : ''}
    ${morceaux.length ? `<div class="meta">Au programme :</div><ol class="morceaux">${morceaux.map((m) => `<li>${esc(m)}</li>`).join('')}</ol>` : ''}
    ${s.remarques ? `<div class="prose meta">${esc(s.remarques)}</div>` : ''}
    ${!bureau && pourMoi ? boutonsReponse(s, reponse) : ''}
    ${extra}
  </div>`;
}

async function mesReponses() {
  const lignes = ok(await sb.from('reponses').select('seance_id, reponse').eq('profil_id', etat.user.id));
  return Object.fromEntries(lignes.map((r) => [r.seance_id, r.reponse]));
}

// Branche les boutons « Je viens / Peut-être / Absent » d'une page.
function brancherReponses(racine) {
  racine.querySelectorAll('[data-rep]').forEach((b) => b.onclick = async () => {
    const groupe = b.closest('.reponses');
    groupe.querySelectorAll('[data-rep]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    try {
      ok(await sb.from('reponses').upsert(
        { seance_id: b.dataset.seance, profil_id: etat.user.id, reponse: b.dataset.rep, maj_le: new Date().toISOString() },
        { onConflict: 'seance_id,profil_id' },
      ));
      toast('Réponse enregistrée, merci !');
    } catch (e) { erreur(e); b.setAttribute('aria-pressed', 'false'); }
  });
}

async function vueAgenda() {
  app.innerHTML = page('Agenda', '<div class="empty">Chargement…</div>');
  let liste = [];
  let reponses = {};
  try { [liste, reponses] = await Promise.all([chargerSeances(), mesReponses()]); } catch (e) { erreur(e); }
  let mois = '';
  const blocs = liste.map((s) => {
    const m = moisAnnee(s.jour);
    const titre = m !== mois ? `<div class="section-title">${esc(m)}</div>` : '';
    mois = m;
    return titre + carteSeance(s, { reponse: reponses[s.id] });
  }).join('');
  const google = ASSO.agendaEmbed
    ? `<a class="btn btn-ghost" href="${esc(ASSO.agendaEmbed.replace('/embed?', '/r?'))}" target="_blank" rel="noopener">Ouvrir aussi le Google Agenda ${icone('externe', 14)}</a>`
    : '';
  const zone = app.querySelector('.content');
  const legende = `<details class="legende-bloc"><summary class="legende" aria-label="Légende des couleurs">${['concert', 'ceremonie', 'animation', 'generale', 'defile', 'repetition', 'vie_asso', 'repos'].map((t) => `<span><i class="pastille ${t}"></i>${TYPES[t]}</span>`).join('')}</summary>
    <div class="meta" style="margin-top:8px">${Object.entries(LEGENDE).map(([t, d]) => `<div><strong>${TYPES[t]}</strong> : ${d}</div>`).join('')}</div></details>`;
  zone.innerHTML = (blocs ? legende + '<p class="hint">Indiquez pour chaque date si vous venez : le bureau sait ainsi qui sera là.</p>' + blocs : '<div class="empty">Aucune date à venir pour l\'instant.</div>') + google;
  brancherReponses(zone);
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
  <form class="card stack" id="mon-anniv">
    <h3>Mon anniversaire</h3>
    <p class="hint">Facultatif. Seuls le jour et le mois sont gardés, pour que La Concorde puisse vous le souhaiter.</p>
    <div class="row" style="align-items:flex-end">
      <label class="field" style="flex:1;min-width:90px">Jour<input type="number" name="jour" min="1" max="31" value="${esc(p.anniv_jour ?? '')}"></label>
      <label class="field" style="flex:2;min-width:140px">Mois<select name="mois"><option value="">—</option>${MOIS.map((m, i) => `<option value="${i + 1}" ${p.anniv_mois === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <button class="btn btn-primary" type="submit">Enregistrer</button>
    </div>
  </form>
  <div id="mes-medailles"></div>
  <div class="section-title">Matériel qui m'est prêté</div>
  <div id="mon-materiel"><div class="meta">Chargement…</div></div>
  <button class="btn btn-ghost" id="btn-sortir">Se déconnecter</button>`);
  document.getElementById('btn-sortir').onclick = deconnexion;
  const fa = document.getElementById('mon-anniv');
  fa.onsubmit = async (ev) => {
    ev.preventDefault();
    const jour = Number(fa.elements.jour.value) || null;
    const mois = Number(fa.elements.mois.value) || null;
    if ((jour === null) !== (mois === null)) return toast('Indiquez le jour et le mois, ou laissez les deux vides.');
    if (jour && new Date(2024, mois - 1, jour).getDate() !== jour) return toast('Cette date n\'existe pas.');
    try {
      ok(await sb.rpc('definir_anniversaire', { jour, mois }));
      etat.profil = { ...etat.profil, anniv_jour: jour, anniv_mois: mois };
      toast('Anniversaire enregistré.');
    } catch (e) { erreur(e); }
  };
  Promise.all([
    sb.from('anciennete').select('*').eq('profil_id', etat.user.id).maybeSingle().then(ok),
    sb.from('medailles').select('*').eq('profil_id', etat.user.id).then(ok),
  ]).then(([anc, meds]) => {
    const zone = document.getElementById('mes-medailles');
    if (!zone || (!anc?.debut && !meds.length)) return;
    const b = bilanMedailles(anc, meds);
    zone.innerHTML = `<div class="section-title">Médailles</div><div class="card">
      ${b.anciennete !== null ? `<div>Ancienneté retenue : <strong>${b.anciennete} ans</strong> au 31 décembre ${b.annee}</div>` : ''}
      ${b.derniere ? `<div class="meta">Dernière distinction : ${esc(b.derniere.nom)} (${esc(b.derniereAnnee)})</div>` : ''}
      ${b.prochaine ? `<div class="meta">Prochaine : ${esc(b.prochaine.nom)}, ${b.aDemander ? 'à demander cette année' : `en ${b.anneeProchaine}`}</div>` : ''}
    </div>`;
  }).catch(() => {});
  sb.from('prets').select('debut, materiel(nom, reference, taille, categorie)').eq('profil_id', etat.user.id).is('fin', null).then((res) => {
    const zone = document.getElementById('mon-materiel');
    if (!zone) return;
    const liste = res.error ? [] : res.data.filter((x) => x.materiel);
    zone.innerHTML = liste.length
      ? `<div class="card">${liste.map((x) => `<div class="row"><span>${esc(x.materiel.nom)}${x.materiel.reference ? ' · n° ' + esc(x.materiel.reference) : ''}${x.materiel.taille ? ' · taille ' + esc(x.materiel.taille) : ''}</span><span class="meta">depuis le ${esc(dateCourte(x.debut))}</span></div>`).join('')}</div>`
      : '<div class="meta" style="padding:0 4px">Aucun.</div>';
  });
}

// ================================================================ ESPACE BUREAU
const ONGLETS = [
  ['demandes', 'Demandes', 'membres'], ['agenda', 'Agenda', 'agenda'], ['musiciens', 'Musiciens', 'membres'],
  ['partitions', 'Partitions', 'partitions'], ['programmes', 'Programmes', 'programmes'],
  ['presences', 'Présences', 'presences'], ['materiel', 'Matériel', 'materiel'], ['medailles', 'Médailles', 'medailles'],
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
    await ({ demandes: bDemandes, agenda: bAgenda, presences: bPresences, materiel: bMateriel, medailles: bMedailles, musiciens: bMusiciens, partitions: bPartitions, programmes: bProgrammes, infos: bInfos, pupitres: bPupitres })[etat.ongletBureau](zone);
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
async function chargerMusiciens() {
  return ok(await sb.from('profils').select('id, nom, pupitres, famille, statut').eq('statut', 'valide').order('nom'));
}

const nomsAvecPupitre = (liste) => liste.map((p) => `${esc(p.nom)}${(p.pupitres || []).length ? ` <span class="meta">(${esc(p.pupitres.map(nomPupitre).join(', '))})</span>` : ''}`).join('<br>') || '<span class="meta">Personne</span>';

function bilanReponses(s, musiciens, reponses) {
  const convoques = musiciens.filter((m) => concerne(s, m));
  const rep = (m) => reponses.find((r) => r.seance_id === s.id && r.profil_id === m.id)?.reponse;
  const groupes = { oui: [], peut_etre: [], non: [], sans: [] };
  convoques.forEach((m) => groupes[rep(m) || 'sans'].push(m));
  musiciens.filter((m) => !concerne(s, m) && rep(m) === 'oui').forEach((m) => groupes.oui.push(m));
  return `<details class="bilan"><summary><strong>${groupes.oui.length}</strong> viennent · <strong>${groupes.peut_etre.length}</strong> peut-être · <strong>${groupes.non.length}</strong> absents · <strong>${groupes.sans.length}</strong> sans réponse</summary>
    <div class="bilan-grille">
      <div><div class="section-title">Viennent</div>${nomsAvecPupitre(groupes.oui)}</div>
      <div><div class="section-title">Peut-être</div>${nomsAvecPupitre(groupes.peut_etre)}</div>
      <div><div class="section-title">Absents</div>${nomsAvecPupitre(groupes.non)}</div>
      <div><div class="section-title">Sans réponse</div>${nomsAvecPupitre(groupes.sans)}</div>
    </div></details>`;
}

async function bAgenda(zone) {
  const liste = await chargerSeances();
  const [musiciens, reponses] = await Promise.all([
    chargerMusiciens(),
    liste.length ? sb.from('reponses').select('seance_id, profil_id, reponse').in('seance_id', liste.map((s) => s.id)).then(ok) : [],
  ]);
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
    <label class="field">À apporter (carnets, programme…)<input type="text" name="a_apporter" value="${esc(s.a_apporter || '')}"></label>
    <label class="field">Tenue<input type="text" name="tenue" value="${esc(s.tenue || '')}"></label>
    <label class="field">Statut (laisser vide si c'est acquis ; sinon « à confirmer », « horaire inconnu »…)<input type="text" name="statut" value="${esc(s.statut || '')}"></label>
    <label class="field">Remarques<textarea name="remarques" style="min-height:70px">${esc(s.remarques || '')}</textarea></label>
    <div class="btns"><button class="btn btn-primary" type="submit">Enregistrer</button>${s.id ? '<button class="btn btn-danger" type="button" data-suppr>Supprimer</button>' : ''}</div>
  </form>`;
  zone.innerHTML = formulaire() + (liste.length ? `<div class="section-title">Dates à venir</div>` + liste.map((s) => `
    <div class="stack">${carteSeance(s, { bureau: true, extra: bilanReponses(s, musiciens, reponses) })}<details class="card"><summary>Modifier cette date</summary>${formulaire(s)}</details></div>`).join('') : '');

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
        ordonnance: type === 'defile' || (type === 'repetition' && el.ordonnance.checked),
        pupitres: type === 'pupitre' ? cochesValeurs(f, 'pupitre') : [],
        tenue: el.tenue.value.trim(), remarques: el.remarques.value.trim(),
        a_apporter: el.a_apporter.value.trim(), statut: el.statut.value.trim(),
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

// ---- présences
function debutSaison() {
  const d = new Date();
  const annee = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; // la saison commence en septembre
  return `${annee}-09-01`;
}

async function bPresences(zone) {
  const seances = ok(await sb.from('seances').select('*').gte('jour', ajouterJours(-60)).lte('jour', ajouterJours(7)).order('jour', { ascending: false }));
  if (!seances.length) { zone.innerHTML = '<div class="empty">Aucune date récente dans l\'agenda.</div>'; return; }
  const auj = aujourdhui();
  if (!seances.some((s) => s.id === etat.seancePointee)) {
    etat.seancePointee = (seances.find((s) => s.jour <= auj) || seances[seances.length - 1]).id;
  }
  const s = seances.find((x) => x.id === etat.seancePointee);
  const [musiciens, presences, reponses] = await Promise.all([
    chargerMusiciens(),
    sb.from('presences').select('profil_id, present').eq('seance_id', s.id).then(ok),
    sb.from('reponses').select('profil_id, reponse').eq('seance_id', s.id).then(ok),
  ]);
  const presents = new Set(presences.filter((p) => p.present).map((p) => p.profil_id));
  const annonce = Object.fromEntries(reponses.map((r) => [r.profil_id, r.reponse]));
  const convoques = musiciens.filter((m) => concerne(s, m));
  const autres = musiciens.filter((m) => !concerne(s, m));
  const ligne = (m) => `<button class="pointage" data-profil="${esc(m.id)}" aria-pressed="${presents.has(m.id)}">
      <span class="coche" aria-hidden="true"></span>
      <span class="row-main"><span class="part-title">${esc(m.nom)}</span><span class="meta"> ${esc((m.pupitres || []).map(nomPupitre).join(', '))}</span></span>
      ${annonce[m.id] ? `<span class="meta">${esc(REPONSES[annonce[m.id]])}</span>` : ''}
    </button>`;

  zone.innerHTML = `<label class="field">Date<select id="choix-seance">${seances.map((x) => `<option value="${esc(x.id)}" ${x.id === s.id ? 'selected' : ''}>${esc(dateCourte(x.jour))} · ${esc(x.titre || TYPES[x.type])}</option>`).join('')}</select></label>
    <div class="card"><div class="row"><div class="row-main"><h2>${esc(s.titre || TYPES[s.type])}</h2><div class="meta">${esc(dateLongue(s.jour))} · ${esc(convocation(s))}</div></div>
      <span class="statut oui" id="compteur">${[...presents].filter((id) => convoques.some((m) => m.id === id)).length} / ${convoques.length}</span></div></div>
    <p class="hint">Touchez un nom pour le pointer présent ; touchez à nouveau pour annuler.</p>
    <div class="stack" id="liste-pointage">${convoques.map(ligne).join('') || '<div class="meta">Aucun musicien convoqué.</div>'}</div>
    ${autres.length ? `<details class="card"><summary>Autres musiciens (non convoqués)</summary><div class="stack" style="margin-top:10px">${autres.map(ligne).join('')}</div></details>` : ''}
    <div class="section-title">Assiduité depuis le ${esc(dateCourte(debutSaison()))}</div>
    <div id="assiduite"><div class="meta">Calcul…</div></div>`;

  document.getElementById('choix-seance').onchange = (e) => { etat.seancePointee = e.target.value; vueBureau(); };
  const compteur = document.getElementById('compteur');
  zone.querySelectorAll('[data-profil]').forEach((b) => b.onclick = async () => {
    const id = b.dataset.profil;
    const devient = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(devient));
    try {
      if (devient) ok(await sb.from('presences').upsert({ seance_id: s.id, profil_id: id, present: true }, { onConflict: 'seance_id,profil_id' }));
      else ok(await sb.from('presences').delete().eq('seance_id', s.id).eq('profil_id', id));
      if (devient) presents.add(id); else presents.delete(id);
      compteur.textContent = `${[...presents].filter((x) => convoques.some((m) => m.id === x)).length} / ${convoques.length}`;
      calculerAssiduite();
    } catch (e) { erreur(e); b.setAttribute('aria-pressed', String(!devient)); }
  });

  // Assiduité : présences / convocations, sur les dates passées de la saison.
  const calculerAssiduite = async () => { try {
    const passees = ok(await sb.from('seances').select('*').gte('jour', debutSaison()).lte('jour', auj));
    const toutes = passees.length ? ok(await sb.from('presences').select('seance_id, profil_id').in('seance_id', passees.map((x) => x.id)).eq('present', true)) : [];
    const lignes = musiciens.map((m) => {
      const conv = passees.filter((x) => concerne(x, m));
      const pres = conv.filter((x) => toutes.some((p) => p.seance_id === x.id && p.profil_id === m.id)).length;
      return { m, conv: conv.length, pres };
    }).filter((l) => l.conv > 0).sort((a, b) => a.pres / a.conv - b.pres / b.conv);
    document.getElementById('assiduite').innerHTML = lignes.length
      ? `<div class="card"><div class="tableau" role="table">${lignes.map((l) => `<div class="row" role="row"><span role="cell">${esc(l.m.nom)}</span><span class="meta" role="cell">${l.pres} / ${l.conv} · ${Math.round((100 * l.pres) / l.conv)} %</span></div>`).join('')}</div></div>`
      : '<div class="meta">Pas encore de date passée cette saison.</div>';
  } catch (e) { erreur(e); } };
  calculerAssiduite();
}

// ---- médailles
// Barème des médailles fédérales « musiciens » de la FRSM Hauts-de-France (années de présence
// dans une société musicale fédérée). Sources : frsm-hautsdefrance.fr (pages Médailles, Étoiles
// fédérales, Grandes médailles) et grille tarifaire FRSM 2026. À revérifier si la fédération change son barème.
const BAREME = [
  { code: 'f5', ans: 5, nom: 'Médaille argentée' },
  { code: 'f10', ans: 10, nom: 'Médaille dorée' },
  { code: 'f15', ans: 15, nom: "Médaille d'honneur" },
  { code: 'f20', ans: 20, nom: "Médaille d'honneur bronzée" },
  { code: 'f30', ans: 30, nom: "Médaille d'honneur argentée" },
  { code: 'f40', ans: 40, nom: "Médaille d'honneur dorée" },
  { code: 'f50', ans: 50, nom: 'Étoile fédérale dorée' },
  { code: 'f60', ans: 60, nom: 'Étoile fédérale dorée en cravate' },
  { code: 'f65', ans: 65, nom: 'Grande médaille bronze en collier' },
  { code: 'f70', ans: 70, nom: 'Grande médaille argent en collier' },
  { code: 'f75', ans: 75, nom: 'Grande médaille or en collier' },
];

// Ancienneté comptée en années civiles : année en cours − année de début − années d'interruption.
function bilanMedailles(anc, meds, annee = new Date().getFullYear()) {
  const obtenues = BAREME.filter((b) => meds.some((m) => m.code === b.code));
  const derniere = obtenues[obtenues.length - 1] || null;
  const derniereAnnee = derniere ? meds.find((m) => m.code === derniere.code).annee : null;
  if (!anc?.debut) return { anciennete: null, derniere, derniereAnnee, prochaine: null, annee };
  const debut = Number(anc.debut.slice(0, 4)) + (anc.annees_retirees || 0);
  const anciennete = annee - debut;
  const audessus = BAREME.filter((b) => !derniere || b.ans > derniere.ans);
  const atteintes = audessus.filter((b) => b.ans <= anciennete);
  // Si plusieurs paliers sont atteints sans avoir été demandés, on propose le plus élevé et on signale les autres.
  const prochaine = atteintes[atteintes.length - 1] || audessus[0] || null;
  return {
    anciennete, derniere, derniereAnnee, annee, prochaine,
    aDemander: !!atteintes.length,
    oubliees: atteintes.slice(0, -1),
    anneeProchaine: prochaine ? debut + prochaine.ans : null,
  };
}

async function bMedailles(zone) {
  const [musiciens, anciennetes, medailles] = await Promise.all([
    chargerMusiciens(),
    sb.from('anciennete').select('*').then(ok),
    sb.from('medailles').select('*').then(ok),
  ]);
  const annee = new Date().getFullYear();
  const lignes = musiciens.map((m) => {
    const anc = anciennetes.find((a) => a.profil_id === m.id) || null;
    const meds = medailles.filter((x) => x.profil_id === m.id);
    return { m, anc, meds, b: bilanMedailles(anc, meds, annee) };
  });
  const aDemander = lignes.filter((l) => l.b.aDemander);
  const anProchain = lignes.filter((l) => !l.b.aDemander && l.b.anneeProchaine === annee + 1);
  const sansDate = lignes.filter((l) => !l.anc?.debut);
  const resume = (l) => `<div class="row"><span><strong>${esc(l.m.nom)}</strong> · ${l.b.anciennete} ans</span><span class="meta">${esc(l.b.prochaine.nom)}</span></div>
    ${l.b.oubliees?.length ? `<div class="meta">Paliers atteints mais jamais reçus : ${esc(l.b.oubliees.map((o) => o.ans + ' ans').join(', '))}</div>` : ''}`;

  zone.innerHTML = `<p class="hint">Barème des médailles fédérales « musiciens » de la FRSM Hauts-de-France. L'ancienneté est comptée en années civiles depuis l'année de début, moins les années d'interruption. Le point de départ exact retenu par la FRSM est à confirmer auprès d'elle.</p>
    <div class="card"><h2>À demander pour ${annee}</h2>${aDemander.map(resume).join('') || '<div class="meta">Personne.</div>'}</div>
    <div class="card"><h2>À prévoir pour ${annee + 1}</h2>${anProchain.map(resume).join('') || '<div class="meta">Personne.</div>'}</div>
    ${sansDate.length ? `<div class="card"><h2>Date de début à renseigner</h2><div class="meta">${esc(sansDate.map((l) => l.m.nom).join(', '))}</div></div>` : ''}
    <div class="section-title">Tous les musiciens</div>
    ${lignes.map((l) => `<details class="card" data-profil="${esc(l.m.id)}">
      <summary><strong>${esc(l.m.nom)}</strong> <span class="meta">${l.b.anciennete !== null ? `· ${l.b.anciennete} ans` : '· date à renseigner'}${l.b.derniere ? ` · ${esc(l.b.derniere.nom)}` : ''}</span></summary>
      <form class="stack" data-anc style="margin-top:12px">
        <div class="row" style="align-items:flex-end">
          <label class="field" style="flex:2;min-width:160px">Début en société musicale<input type="date" name="debut" value="${esc(l.anc?.debut || '')}"></label>
          <label class="field" style="flex:1;min-width:110px">Années d'interruption<input type="number" min="0" name="retirees" value="${esc(l.anc?.annees_retirees ?? 0)}"></label>
        </div>
        <label class="field">Remarques (autres sociétés, service militaire en musique…)<input type="text" name="remarques" value="${esc(l.anc?.remarques || '')}"></label>
        <button class="btn btn-primary" type="submit">Enregistrer</button>
      </form>
      <div class="section-title">Distinctions reçues</div>
      ${l.meds.length ? l.meds.map((x) => `<div class="row"><span>${esc(BAREME.find((b) => b.code === x.code)?.nom || x.code)} · ${esc(x.annee)}</span><button class="btn btn-danger" data-retirer-med="${esc(x.id)}">Retirer</button></div>`).join('') : '<div class="meta">Aucune enregistrée.</div>'}
      <form class="row" data-med style="align-items:flex-end;margin-top:8px">
        <label class="field" style="flex:2;min-width:180px">Distinction<select name="code">${BAREME.map((b) => `<option value="${b.code}" ${l.b.prochaine?.code === b.code ? 'selected' : ''}>${b.ans} ans · ${esc(b.nom)}</option>`).join('')}</select></label>
        <label class="field" style="flex:1;min-width:90px">Année<input type="number" name="annee" value="${annee}" min="1900" max="2200" required></label>
        <button class="btn btn-ghost" type="submit">Ajouter</button>
      </form>
    </details>`).join('')}`;

  if (etat.medailleOuverte) zone.querySelector(`details[data-profil="${etat.medailleOuverte}"]`)?.setAttribute('open', '');
  zone.querySelectorAll('details[data-profil]').forEach((d) => {
    const id = d.dataset.profil;
    d.ontoggle = () => { if (d.open) etat.medailleOuverte = id; };
    const anc = d.querySelector('[data-anc]');
    anc.onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        ok(await sb.from('anciennete').upsert({
          profil_id: id, debut: anc.elements.debut.value || null,
          annees_retirees: Number(anc.elements.retirees.value) || 0, remarques: anc.elements.remarques.value.trim(),
        }, { onConflict: 'profil_id' }));
        toast('Enregistré.'); vueBureau();
      } catch (e) { erreur(e); }
    };
    const med = d.querySelector('[data-med]');
    med.onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        ok(await sb.from('medailles').upsert({ profil_id: id, code: med.elements.code.value, annee: Number(med.elements.annee.value) }, { onConflict: 'profil_id,code' }));
        toast('Distinction enregistrée.'); vueBureau();
      } catch (e) { erreur(e); }
    };
    d.querySelectorAll('[data-retirer-med]').forEach((b) => b.onclick = async () => {
      if (!confirm('Retirer cette distinction ?')) return;
      try { ok(await sb.from('medailles').delete().eq('id', b.dataset.retirerMed)); vueBureau(); } catch (e) { erreur(e); }
    });
  });
}

// ---- matériel et prêts
const CATEGORIES = { instrument: 'Instruments', tenue: 'Tenues', autre: 'Autre matériel' };

async function bMateriel(zone) {
  const [materiel, prets, musiciens] = await Promise.all([
    sb.from('materiel').select('*').order('nom').then(ok),
    sb.from('prets').select('*').order('debut', { ascending: false }).then(ok),
    chargerMusiciens(),
  ]);
  const tousLesNoms = ok(await sb.from('profils').select('id, nom'));
  const nomMusicien = (id) => tousLesNoms.find((m) => m.id === id)?.nom ?? 'compte supprimé';
  const enCours = (id) => prets.find((p) => p.materiel_id === id && !p.fin);
  const optionsMusiciens = musiciens.map((m) => `<option value="${esc(m.id)}">${esc(m.nom)}</option>`).join('');
  const champs = (x = {}) => `
    <label class="field">Catégorie<select name="categorie">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}" ${k === (x.categorie || 'instrument') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="field">Désignation (ex. « Tuba Yamaha YBB-321 », « Veste de concert »)<input type="text" name="nom" required value="${esc(x.nom || '')}"></label>
    <div class="row">
      <label class="field" style="flex:1;min-width:140px">N° de série / inventaire<input type="text" name="reference" value="${esc(x.reference || '')}"></label>
      <label class="field" style="flex:1;min-width:100px">Taille<input type="text" name="taille" value="${esc(x.taille || '')}"></label>
    </div>
    <label class="field">État<input type="text" name="etat" value="${esc(x.etat || '')}" placeholder="ex. bon état, à réviser"></label>
    <label class="field">Remarques<textarea name="remarques" style="min-height:60px">${esc(x.remarques || '')}</textarea></label>`;
  const preteA = materiel.filter((x) => enCours(x.id)).length;

  zone.innerHTML = `<details class="card"><summary>Ajouter du matériel</summary><form class="stack" id="ajout-materiel" style="margin-top:12px">${champs()}<button class="btn btn-primary" type="submit">Ajouter à l'inventaire</button></form></details>
    <p class="hint">${materiel.length} élément${materiel.length > 1 ? 's' : ''} à l'inventaire, dont ${preteA} prêté${preteA > 1 ? 's' : ''}.</p>
    ${Object.entries(CATEGORIES).map(([cat, titre]) => {
      const items = materiel.filter((x) => x.categorie === cat);
      if (!items.length) return '';
      return `<div class="section-title">${titre}</div>` + items.map((x) => {
        const pret = enCours(x.id);
        const histo = prets.filter((p) => p.materiel_id === x.id);
        return `<div class="card stack" data-materiel="${esc(x.id)}">
          <div class="row"><div class="row-main"><div class="part-title">${esc(x.nom)}</div>
            <div class="meta">${[x.reference && 'n° ' + x.reference, x.taille && 'taille ' + x.taille, x.etat].filter(Boolean).map(esc).join(' · ')}</div></div>
            <span class="statut ${pret ? 'oui' : 'non'}">${pret ? 'Prêté' : 'Disponible'}</span></div>
          ${pret
            ? `<div class="row"><span>À <strong>${esc(nomMusicien(pret.profil_id))}</strong> depuis le ${esc(dateCourte(pret.debut))}</span>
                 <button class="btn btn-ghost" data-retour="${esc(pret.id)}">Rendu aujourd'hui</button></div>`
            : `<form class="row" data-preter style="align-items:flex-end">
                 <label class="field" style="flex:2;min-width:160px">Prêter à<select name="profil" required><option value="">Choisir…</option>${optionsMusiciens}</select></label>
                 <label class="field" style="flex:1;min-width:130px">Depuis le<input type="date" name="debut" value="${aujourdhui()}" required></label>
                 <button class="btn btn-primary" type="submit">Prêter</button></form>`}
          <details><summary class="meta">Historique et modification</summary>
            <div class="stack" style="margin-top:10px">
              ${histo.length ? histo.map((p) => `<div class="meta">${esc(nomMusicien(p.profil_id))} : du ${esc(dateCourte(p.debut))}${p.fin ? ' au ' + esc(dateCourte(p.fin)) : ' (en cours)'}</div>`).join('') : '<div class="meta">Jamais prêté.</div>'}
              <form class="stack" data-modifier>${champs(x)}<div class="btns"><button class="btn btn-primary" type="submit">Enregistrer</button><button class="btn btn-danger" type="button" data-suppr>Supprimer de l'inventaire</button></div></form>
            </div></details>
        </div>`;
      }).join('');
    }).join('') || '<div class="empty">Inventaire vide pour l\'instant.</div>'}`;

  const lire = (f) => ({
    categorie: f.elements.categorie.value, nom: f.elements.nom.value.trim(), reference: f.elements.reference.value.trim(),
    taille: f.elements.taille.value.trim(), etat: f.elements.etat.value.trim(), remarques: f.elements.remarques.value.trim(),
  });
  document.getElementById('ajout-materiel').onsubmit = async (ev) => {
    ev.preventDefault();
    try { ok(await sb.from('materiel').insert(lire(ev.target))); toast('Ajouté à l\'inventaire.'); vueBureau(); } catch (e) { erreur(e); }
  };
  zone.querySelectorAll('[data-materiel]').forEach((carte) => {
    const id = carte.dataset.materiel;
    const preter = carte.querySelector('[data-preter]');
    if (preter) preter.onsubmit = async (ev) => {
      ev.preventDefault();
      try { ok(await sb.from('prets').insert({ materiel_id: id, profil_id: preter.elements.profil.value, debut: preter.elements.debut.value })); toast('Prêt enregistré.'); vueBureau(); } catch (e) { erreur(e); }
    };
    const retour = carte.querySelector('[data-retour]');
    if (retour) retour.onclick = async () => {
      try { ok(await sb.from('prets').update({ fin: aujourdhui() }).eq('id', retour.dataset.retour)); toast('Retour enregistré.'); vueBureau(); } catch (e) { erreur(e); }
    };
    const modif = carte.querySelector('[data-modifier]');
    modif.onsubmit = async (ev) => {
      ev.preventDefault();
      try { ok(await sb.from('materiel').update(lire(modif)).eq('id', id)); toast('Enregistré.'); vueBureau(); } catch (e) { erreur(e); }
    };
    modif.querySelector('[data-suppr]').onclick = async () => {
      if (!confirm('Supprimer cet élément et tout son historique de prêts ?')) return;
      try { ok(await sb.from('materiel').delete().eq('id', id)); toast('Supprimé.'); vueBureau(); } catch (e) { erreur(e); }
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
  const prochains = ok(await sb.rpc('anniversaires', { jours: 14 }));
  const annivs = prochains.length
    ? `<div class="card"><h3>Anniversaires des deux prochaines semaines</h3>${prochains.map((a) => `<div class="row"><span>${esc(a.nom)}</span><span class="meta">${a.dans === 0 ? "aujourd'hui" : `${a.jour} ${MOIS[a.mois - 1]}`}</span></div>`).join('')}</div>`
    : '';
  zone.innerHTML = annivs + `<p class="hint">Le nom ci-dessous est celui imprimé en filigrane sur les partitions.${admin ? ' Un administrateur a tous les droits ; sinon, cochez seulement ce que la personne doit pouvoir gérer.' : ''}</p>` + tous.map(carte).join('');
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
