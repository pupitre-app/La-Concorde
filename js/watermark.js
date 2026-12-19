// Ajoute le nom du musicien en filigrane sur chaque page d'une partie PDF.
// Le traitement se fait sur le téléphone ou l'ordinateur du musicien, au moment du téléchargement.
import { PDFDocument, StandardFonts, rgb, degrees } from 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm';

function sansAccents(texte) {
  return texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '');
}

// La police standard ne connaît que l'alphabet latin courant : on retire ce qu'elle ne sait pas écrire.
function texteSur(font, texte) {
  try {
    font.encodeText(texte);
    return texte;
  } catch {
    return sansAccents(texte);
  }
}

export async function filigraner(octets, { nom, asso }) {
  const pdf = await PDFDocument.load(octets, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const petite = await pdf.embedFont(StandardFonts.Helvetica);
  const date = new Date().toLocaleDateString('fr-FR');
  const grand = texteSur(font, nom);
  const pied = texteSur(petite, `Exemplaire de ${nom} — ${asso} — usage interne — ${date}`);

  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize();
    const diag = Math.sqrt(width * width + height * height);
    let taille = Math.min(64, (diag * 0.6) / Math.max(4, grand.length * 0.6));
    taille = Math.max(18, taille);
    const largeur = font.widthOfTextAtSize(grand, taille);
    const angle = Math.atan2(height, width);
    const x = width / 2 - (largeur / 2) * Math.cos(angle);
    const y = height / 2 - (largeur / 2) * Math.sin(angle);
    page.drawText(grand, {
      x, y, size: taille, font,
      color: rgb(0.45, 0.45, 0.45), opacity: 0.16,
      rotate: degrees((angle * 180) / Math.PI),
    });
    page.drawText(pied, {
      x: 18, y: 10, size: 7, font: petite,
      color: rgb(0.35, 0.35, 0.35), opacity: 0.8,
    });
  }
  return pdf.save();
}
