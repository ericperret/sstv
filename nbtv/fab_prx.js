/*******************************************************************************
 * Nom        : fab_prx.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : fabrique nbtv_prx.html, un seul fichier, à partir de
 *              nbtv_prx.src.html et des modules nbtv_*.js
 * Auteur     : Eric PERRET
 * Date       : 2026-12-31
 * Version    : 0.16
 * Plateforme : Node.js, sans librairie ; node fab_prx.js
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-28  création
 *              0.2  2026-12-28  page 0.2
 *              0.3  2026-12-28  page 0.3
 *              0.4  2026-12-29  page 0.4, récepteur en entiers
 *              0.5  2026-12-29  page 0.5
 *              0.6  2026-12-29  page 0.6
 *              0.7  2026-12-29  page 0.7
 *              0.8  2026-12-29  page 0.8
 *              0.9  2026-12-29  page 0.9
 *              0.10 2026-12-29  page 0.10
 *              0.11 2026-12-30  page 0.11
 *              0.12 2026-12-30  page 0.12
 *              0.13 2026-12-30  page 0.13
 *              0.14 2026-12-30  page 0.14, nbtv_palgo.js
 *              0.15 2026-12-30  page 0.15
 *              0.16 2026-12-31  page 0.16
 ******************************************************************************/
'use strict';
const fs = require('fs'); let h = fs.readFileSync('nbtv_prx.src.html', 'utf8');
for (const f of ['ref', 'pmod', 'ptx', 'prcal', 'palgo', 'prxe', 'pcod']) { h = h.replace(`@nbtv_${f}.js@`, () => `<script>\n${fs.readFileSync(`nbtv_${f}.js`, 'utf8').split('</script').join('<\\/script')}\n</script>`); }
fs.writeFileSync('nbtv_prx.html', h); console.log('fab_prx.js 0.16 : nbtv_prx.html écrit');
