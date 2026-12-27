/*******************************************************************************
 * Nom        : fab_poupees.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : nbtv_poupees.html en un seul fichier
 * Auteur     : Eric PERRET
 * Date       : 2026-12-27
 * Version    : 0.5
 * Plateforme : Node.js, sans librairie ; node fab_poupees.js
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-27  création
 *              0.2  2026-12-27  sans nbtv_gmsk.js
 *              0.3  2026-12-27  page 0.3
 *              0.4  2026-12-27  page 0.4, avec nbtv_ptx.js
 *              0.5  2026-12-27  page 0.5
 ******************************************************************************/
'use strict';
const fs = require('fs'); let h = fs.readFileSync('nbtv_poupees.src.html', 'utf8');
for (const f of ['ref', 'pmod', 'pcod', 'ptx']) { h = h.replace(`@nbtv_${f}.js@`, () => `<script>\n${fs.readFileSync(`nbtv_${f}.js`, 'utf8').split('</script').join('<\\/script')}\n</script>`); }
fs.writeFileSync('nbtv_poupees.html', h); console.log('fab_poupees.js 0.5 : nbtv_poupees.html écrit');
