// Image d'aperçu d'un sondage (1200 × 630), celle que WhatsApp, Facebook, etc. affichent quand on partage le lien.
// Dessinée dans le navigateur de l'administration, puis envoyée au serveur (PUT /api/qcm/<adresse>/apercu).
// apercuQcm({titre, nbQuestions, hote}) → Promise<canvas>. Utilise /logo.svg et un dessin Open Doodles (/bilan/doodles/).
(function () {
  const W = 1200, H = 630;
  const C = { fond: "#fbf7ee", carte: "#fffdf9", encre: "#1f3a5f", ambre: "#d98e1f", gris: "#5f5e5a", ligne: "#e9e0cd" };
  const image = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

  // Coupe un texte en lignes qui tiennent dans « largeur » ; la dernière ligne finit par « … » si besoin.
  function lignes(ctx, texte, largeur, max) {
    const mots = String(texte).split(/\s+/).filter(Boolean), out = [];
    let cur = "";
    for (const m of mots) {
      const essai = cur ? cur + " " + m : m;
      if (ctx.measureText(essai).width <= largeur || !cur) cur = essai; else { out.push(cur); cur = m; }
    }
    if (cur) out.push(cur);
    if (out.length > max) {
      out.length = max;
      let d = out[max - 1];
      while (d && ctx.measureText(d + "…").width > largeur) d = d.replace(/\s*\S+$/, "");
      out[max - 1] = (d || out[max - 1].slice(0, 20)) + "…";
    }
    return out;
  }
  // Trait « dessiné à la main » : une courbe un peu irrégulière.
  function trait(ctx, x1, y, x2, couleur, epaisseur) {
    ctx.save(); ctx.strokeStyle = couleur; ctx.lineWidth = epaisseur; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x1, y + 3);
    ctx.quadraticCurveTo(x1 + (x2 - x1) * 0.3, y - 5, (x1 + x2) / 2, y);
    ctx.quadraticCurveTo(x1 + (x2 - x1) * 0.75, y + 4, x2, y - 2);
    ctx.stroke(); ctx.restore();
  }

  // Un dessin Open Doodles plein d'élan, choisi selon l'adresse du sondage (toujours le même pour un sondage).
  const DESSINS = ["Jumping", "Reading", "Unboxing", "Dancing", "Coffee", "Selfie", "Sprinting", "Plant"];
  window.dessinPour = slug => DESSINS[[...String(slug || "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % DESSINS.length];

  window.apercuQcm = async function ({ titre, nbQuestions, hote, doodle = "Jumping" }) {
    try {
      await Promise.all(["700 64px 'Bricolage Grotesque'", "700 40px Caveat", "400 28px Figtree", "600 24px Figtree"].map(f => document.fonts.load(f)));
    } catch (e) {}
    const [logo, dessin] = await Promise.all([image("/logo.svg"), image("/bilan/doodles/" + doodle + ".svg")]);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = C.fond; ctx.fillRect(0, 0, W, H);

    // À droite : un grand cercle clair et le dessin Open Doodles.
    ctx.fillStyle = "#f5e7cc"; ctx.beginPath(); ctx.arc(960, 330, 250, 0, Math.PI * 2); ctx.fill();
    if (dessin) { const w = 470, h = w * dessin.height / dessin.width || w * 0.75; ctx.drawImage(dessin, 960 - w / 2, 330 - h / 2, w, h); }

    // En haut à gauche : le logo et le nom.
    if (logo) ctx.drawImage(logo, 72, 52, 64, 64);
    ctx.fillStyle = C.encre; ctx.font = "700 48px Caveat, cursive"; ctx.textBaseline = "middle";
    ctx.fillText("Sondage-RK", 146, 86);

    // Le titre du sondage (3 lignes au plus) et son soulignement ambre.
    ctx.textBaseline = "alphabetic";
    let taille = 64; ctx.font = `700 ${taille}px 'Bricolage Grotesque', sans-serif`;
    let t = lignes(ctx, titre || "Donnez votre avis", 600, 3);
    if (t.length === 3) { taille = 54; ctx.font = `700 ${taille}px 'Bricolage Grotesque', sans-serif`; t = lignes(ctx, titre, 600, 3); }
    let y = 205 + taille * 0.75;
    t.forEach(l => { ctx.fillText(l, 72, y); y += taille * 1.12; });
    trait(ctx, 74, y - taille * 0.55, 74 + Math.min(420, ctx.measureText(t[t.length - 1]).width), C.ambre, 7);

    // Phrase d'invitation.
    ctx.fillStyle = C.gris; ctx.font = "400 29px Figtree, sans-serif";
    let y2 = y + 18;
    lignes(ctx, "Quelques questions rapides, puis découvrez votre profil.", 620, 2).forEach(l => { ctx.fillText(l, 72, y2); y2 += 40; });

    // En bas : les repères (questions, anonyme) en pastilles, et l'adresse du site.
    const pastilles = [nbQuestions ? nbQuestions + " question" + (nbQuestions > 1 ? "s" : "") : "", "100 % anonyme", "Votre bilan à la fin"].filter(Boolean);
    ctx.font = "600 24px Figtree, sans-serif"; let x = 72;
    pastilles.forEach(p => {
      const w = ctx.measureText(p).width + 36;
      ctx.fillStyle = C.carte; ctx.strokeStyle = C.ligne; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x, 520, w, 46, 23); ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.encre; ctx.textBaseline = "middle"; ctx.fillText(p, x + 18, 544); x += w + 12;
    });
    if (hote) { ctx.fillStyle = C.gris; ctx.font = "400 22px Figtree, sans-serif"; ctx.textBaseline = "alphabetic"; ctx.fillText(hote, 72, 600); }
    return cv;
  };
})();
