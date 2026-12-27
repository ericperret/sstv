/*******************************************************************************
 * Nom        : fab_pspec.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : nbtv_pspec.html en un seul fichier, valeurs de contrôle figées dedans
 * Auteur     : Eric PERRET
 * Date       : 2026-12-27
 * Version    : 1.1
 * Plateforme : Node.js, sans librairie ; node fab_pspec.js
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-27  création
 *              1.0  2026-12-27  vecteurs pris dans nbtv_pvec.js
 *              1.1  2026-12-27  étapes de l'image
 ******************************************************************************/
'use strict';
console.log('fab_pspec.js 1.1');
const fs = require('fs'), V = require('./nbtv_pvec.js').vecteurs(), REF = { crc: V.lignes.map(l => l.crc), phase: V.phase, image: V.image.map(l => l.crc), rom: V.rom.map(r => r.crc), etapes: V.etapes.map(l => l.crc) }; let h = fs.readFileSync('nbtv_pspec.src.html', 'utf8');
for (const f of ['ptx', 'pcod', 'pvec']) { h = h.replace(`@nbtv_${f}.js@`, () => `<script>\n${fs.readFileSync(`nbtv_${f}.js`, 'utf8').split('</script').join('<\\/script')}\n</script>`); }
h = h.replace('@REF@', () => JSON.stringify(REF)); fs.writeFileSync('nbtv_pspec.html', h); console.log(`nbtv_pspec.html écrit, ${V.lignes.length + V.etapes.length} vecteurs et ${V.rom.length} ROM`);
