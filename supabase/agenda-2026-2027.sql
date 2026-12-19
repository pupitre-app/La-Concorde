-- =====================================================================
-- Dates de la saison 2026-2027, à partir du 19 décembre 2026.
-- Source : « Feuille de route des musiciens », planning 2026-2027 version 20
-- (diffusé par Cathy le 12 octobre 2026), complété par le mail de Cathy du
-- 12 octobre 2026 pour les vœux du maire et la séance cinéma.
-- À lancer UNE fois, après schema.sql (SQL Editor > New query > Run).
-- Une date déjà présente (même jour, même intitulé) n'est pas recréée.
--
-- Non reprises faute de date : concert de printemps, festival de la
-- Délégation Côte d'Opale, invitation de Lumbres, concert Mémoire et Paix,
-- concert de la Ducasse, festival à Wimereux. À ajouter dans l'appli
-- (Espace bureau > Agenda) dès que les dates sont connues.
-- =====================================================================

insert into public.seances (jour, type, titre, heure, lieu, ordonnance, a_apporter, tenue, statut, remarques)
select v.jour::date, v.type, v.titre, v.heure, v.lieu, v.ordonnance, v.a_apporter, v.tenue, v.statut, v.remarques
from (values
  ('2026-12-19', 'animation',  'Parade de Noël, animation de rue dans Desvres', 'RDV 16h, départ 17h ? (2025)', '', true, 'Carnet de Noël', 'Habits de Noël, lumières, frontale', '', ''),
  ('2026-12-19', 'vie_asso',   'Repas de Noël', '', 'Salle Amédée Lengagne (salle de répétition)', false, '', '', 'horaire inconnu', ''),
  ('2026-12-25', 'repos',      'Vacances de Noël', '', '', false, '', '', '', ''),
  ('2027-01-01', 'repos',      'Vacances de Noël puis trêve de janvier', '', '', false, '', '', '', 'Pas de répétition jusqu''au 8 janvier.'),
  ('2027-01-05', 'animation',  'Vœux du maire', '', '', true, 'Carnet d''animation', '', 'heure à déterminer', ''),
  ('2027-01-15', 'repetition', 'Reprise, remise en route collective', '20h30', 'Salle de musique', true, '', '', '', ''),
  ('2027-01-16', 'vie_asso',   'Séance cinéma, apéritif dînatoire et galette', '', '', false, '', '', 'heure à confirmer', ''),
  ('2027-01-22', 'repetition', 'Répétition ouverte au public, Semaine du Son', '20h30', 'Salle de musique', true, '', '', 'dates nationales à vérifier', ''),
  ('2027-01-29', 'repetition', 'Programme de printemps', '20h30', 'Salle de musique', false, '', '', '', ''),
  ('2027-02-05', 'vie_asso',   'Assemblée générale, suivie des crêpes', '19h00', '', false, '', '', 'date proposée', 'Pas de répétition.'),
  ('2027-02-12', 'repetition', 'Cadences, attaques, déplacements', '20h30', 'Salle de musique', true, 'Carnet d''animation', '', '', ''),
  ('2027-02-19', 'repetition', 'Programme de printemps', '20h30', 'Salle de musique', false, '', '', '', ''),
  ('2027-02-26', 'repos',      'Vacances d''hiver', '', '', false, '', '', '', ''),
  ('2027-03-05', 'repetition', 'Programme de printemps', '20h30', 'Salle de musique', true, '', '', '', 'Répétition maintenue pendant les vacances d''hiver.'),
  ('2027-03-12', 'repetition', 'Programme de printemps', '20h30', 'Salle de musique', false, '', '', '', ''),
  ('2027-03-19', 'repetition', 'Programme de printemps', '20h30', 'Salle de musique', false, '', '', '', ''),
  ('2027-03-26', 'repetition', 'Programme de printemps + carnet d''animation', '20h30', 'Salle de musique', true, 'Carnet d''animation', '', '', ''),
  ('2027-04-02', 'repetition', 'Programme de printemps', '20h30', 'Salle de musique', false, '', '', '', ''),
  ('2027-04-09', 'repetition', 'Programme de printemps', '20h30', 'Salle de musique', false, '', '', '', ''),
  ('2027-04-16', 'repetition', 'Programme de printemps', '20h30', 'Salle de musique', false, '', '', '', ''),
  ('2027-04-23', 'repos',      'Vacances de printemps', '', '', false, '', '', '', ''),
  ('2027-04-30', 'defile',     'Exercice de défilé avant le 1er mai', '20h30', 'Salle de musique', true, 'Carnet patriotique', '', '', 'Maintenu pendant les vacances.'),
  ('2027-05-01', 'ceremonie',  'Défilé du 1er mai', 'RDV 10h15 mairie, départ 10h30 ? (2026)', '', true, 'Carnet patriotique', 'Costume officiel', '', ''),
  ('2027-05-07', 'repetition', 'Répétition avec les instruments d''ordonnance', '20h30', 'Salle de musique', true, 'Carnet patriotique + carnet d''animation', '', '', ''),
  ('2027-05-08', 'ceremonie',  'Défilé du 8 mai, Chant des Partisans au cimetière', 'RDV 10h45 mairie ? (2026)', '', true, 'Carnet patriotique', 'Costume officiel', '', ''),
  ('2027-05-14', 'repetition', 'Nouveau carnet d''animation', '20h30', 'Salle de musique', false, 'Carnet d''animation', '', '', ''),
  ('2027-05-21', 'repetition', 'Répertoire d''extérieur', '20h30', 'Salle de musique', true, 'Carnet d''animation', '', '', ''),
  ('2027-05-28', 'repetition', 'Assemblage du carnet d''animation', '20h30', 'Salle de musique', true, 'Carnet d''animation', '', '', ''),
  ('2027-06-04', 'repetition', 'Carnet d''animation', '20h30', 'Salle de musique', true, 'Carnet d''animation', '', '', ''),
  ('2027-06-11', 'repetition', 'Programme en cours', '20h30', 'Salle de musique', false, '', '', '', ''),
  ('2027-06-18', 'repetition', 'Carnet d''animation', '20h30', 'Salle de musique', true, 'Carnet d''animation', '', '', ''),
  ('2027-06-25', 'repetition', 'Carnet d''animation', '20h30', 'Salle de musique', true, 'Carnet d''animation', '', '', ''),
  ('2027-07-02', 'defile',     'Exercice de défilé avant le 13 juillet', '20h30', 'Salle de musique', true, 'Carnet patriotique', '', '', ''),
  ('2027-07-04', 'concert',    'Apéritif-concert à Longfossé ?', '', '', true, 'Carnet d''animation', 'Costume officiel', 'date à confirmer, reconduction à confirmer (dimanche, comme en 2026)', ''),
  ('2027-07-09', 'generale',   'Générale du 13 juillet, dernière séance de la saison', '20h30', 'Salle de musique', true, 'Carnet d''animation + Ça ira / Carmagnole / Marseillaise', '', '', ''),
  ('2027-07-13', 'ceremonie',  'Retraite aux flambeaux + embrasement de la Bastille', 'RDV 21h15 sur la place ? (2026)', '', true, 'Carnet d''animation + carnet patriotique', 'Polo bleu ciel', '', ''),
  ('2027-07-16', 'repos',      'Trêve estivale', '', '', false, '', '', '', 'Reprise le vendredi 3 septembre 2027.'),
  ('2027-09-03', 'repetition', 'Reprise de rentrée, saison 2027-2028', '20h30', 'Salle de musique', true, '', '', '', ''),
  ('2027-09-10', 'repetition', 'Programme d''automne', '20h30', 'Salle de musique', false, '', '', '', '')
) as v (jour, type, titre, heure, lieu, ordonnance, a_apporter, tenue, statut, remarques)
where not exists (
  select 1 from public.seances s where s.jour = v.jour::date and s.titre = v.titre
);
