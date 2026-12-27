/*******************************************************************************
 * Nom        : nbtv_pvec.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : vecteurs de contrôle de l'émetteur NBTV « poupées », source unique :
 *              affichés par nbtv_pspec.html, écrits en fichiers texte par Node.js
 *              fichiers (une valeur par ligne), dans le dossier vecteurs/ :
 *                poupees_t{trame}_{etage}_{etape}.txt
 *                poupees_image_{etage}_{etape}.txt
 *                poupees_rom_{nom}.txt
 * Auteur     : Eric PERRET
 * Date       : 2026-12-27
 * Version    : 1.1
 * Plateforme : navigateur ou Node.js, sans librairie ; nbtv_ptx.js 1.1,
 *              nbtv_pcod.js 1.0 ; node nbtv_pvec.js
 * Licence    : CC BY-NC 4.0
 * Historique : 1.0  2026-12-27  création
 *              1.1  2026-12-27  image d'essai étape par étape, ROM de l'image
 ******************************************************************************/
(function (racine) {
    'use strict';
    const enNode = typeof module !== 'undefined' && module.exports, VERSION = '1.1', T = enNode ? require('./nbtv_ptx.js') : racine.NBTVPTX, C = enNode ? require('./nbtv_pcod.js') : racine.NBTVC;
    const FIC = ['pic', 'socle', 'cote1', 'cote2'], POINTS = [0, 479, 480, 1000, 20000, 65432, 100000, 150001, 199999];
    // CRC-32 des fichiers zip ; no : octets par valeur, poids fort en premier, complément à deux
    const TC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) { c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; } return c; });
    function crc32(d, no) { let c = 0xFFFFFFFF; for (const v of d) { for (let k = no - 1; k >= 0; k--) { c = TC[(c ^ (v >> (8 * k))) & 255] ^ (c >>> 8); } } return ((c ^ 0xFFFFFFFF) >>> 0).toString(16).toUpperCase().padStart(8, '0'); }
    const hexa = o => Array.from(o, v => v.toString(16).toUpperCase().padStart(2, '0')).join(' '), enOctets = b => { const o = new Uint8Array(b.length >> 3); for (let i = 0; i < 8 * o.length; i++) { o[i >> 3] |= b[i] << (7 - (i & 7)); } return o; };
    // sortie, libellé, nom de fichier, octets par valeur (0 : bits)
    const ETAPES = [['info', 'entrée', '0_entree', 0], ['protege', '1, protection', '1_protection', 0], ['disperse', '2, dispersion', '2_dispersion', 0], ['convolutif', '3, convolutif', '3_convolutif', 0], ['poinconne', '4, poinçonnage', '4_poinconnage', 0], ['melange', '5, mélange', '5_melange', 0], ['emis', '6, accumulateur', '6_accumulateur', 0], ['symboles', '7, symboles', '7_symboles', 1]];
    function vecteurs() {
        const t = T.ETAGES.map((_, i) => T.tirage(100 + i)), em = new T.Emetteur(), lignes = [], phase = [];
        const noter = (trame, etage, nom, fic, d, no) => lignes.push({ trame, etage, nom, fichier: `poupees_t${trame}_${etage < 0 ? 'sortie' : FIC[etage]}_${fic}.txt`, d, crc: crc32(d, no || 1), debut: no ? Array.from(d.subarray(0, no > 1 ? 4 : 24)).join(no > 1 ? ' ' : '') : hexa(enOctets(d.subarray(0, 48))) });
        for (let j = 0; j < 2; j++) {
            const s = em.trame(T.ETAGES.map((e, i) => Uint8Array.from({ length: e.bits }, () => (t[i]() >= 2147483648 ? 1 : 0)))); phase.push(POINTS.map(n => s.phase[n]));
            s.etages.forEach((e, i) => {
                for (const [c, nom, fic, no] of ETAPES) { if (c !== 'emis' || T.ETAGES[i].acc) { noter(j, i, nom, fic, c === 'symboles' && !i ? Uint8Array.from(e[c], v => (v < 0 ? 1 : 0)) : e[c], no); } }
                if (!i) { noter(j, i, '8, phase du pic', '8_phase', e.phase, 2); } else { noter(j, i, '9, filtre, voie I', '9_filtre_i', e.filtre.I, 3); noter(j, i, '9, filtre, voie Q', '9_filtre_q', e.filtre.Q, 3); }
            });
            noter(j, -1, '10, phase de sortie', '10_phase', s.phase, 2);
        }
        return { lignes, phase, points: POINTS, ...image(), rom: roms().map(r => ({ ...r, crc: crc32(r.d, 3) })) };
    }
    // agrandissements, puis réductions
    const RAPPORTS = [[1, 2], [2, 3], [3, 5], [5, 1], [5, 2], [5, 3]];
    const roms = () => [{ nom: 'rampe', d: T.RAMPE }, { nom: 'cosinus', d: T.COSINUS }].concat(T.ETAGES.slice(1).map((e, i) => ({ nom: 'filtre_' + FIC[i + 1], d: e.rom })), [{ nom: 'dct', d: C.CI }], RAPPORTS.map(([n, m]) => ({ nom: `lanczos_${n}_${m}`, d: Int32Array.from(C.poids(n, m).L.flatMap(l => l.w)) })), C.TAB.flatMap((t, k) => ['inv', 'pas', 'm', 'c'].map(c => ({ nom: `${c}_${k ? 'couleur' : 'y'}`, d: t[c] }))));
    // image d'essai → toutes les étapes des quatre étages ; plans Y, Cb, Cr à la suite
    function image() {
        const rvba = new Uint8ClampedArray(4 * 320 * 240); for (let y = 0; y < 240; y++) { for (let x = 0; x < 320; x++) { const r = Math.floor(255 * x / 319); let p = [r, Math.floor(255 * y / 239), 255 - r]; if ((x - 110) ** 2 + (y - 120) ** 2 < 3600) { p = [217, 160, 122]; } if (x >= 200 && y < 120) { const v = (x >> 2) & 1 ? 255 : 0; p = [v, v, v]; } rvba.set([...p, 255], 4 * (320 * y + x)); } }
        const im = C.deRVBA(rvba, 320, 240), paquets = C.coderPyramide(im, T.ETAGES.map(e => e.bits)), li = [], colle = p => { const o = new Int16Array(p.reduce((a, v) => a + v.length, 0)); let k = 0; for (const v of p) { o.set(v, k); k += v.length; } return o; };
        const noter = (etage, nom, fic, d, no) => li.push({ etage, nom, fichier: `poupees_image${etage < 0 ? '' : '_' + FIC[etage]}_${fic}.txt`, d, crc: crc32(d, no), debut: Array.from(d.subarray(0, 8)).join(' ') }); noter(-1, 'entrée', 'entree', colle(im.p), 1);
        let bas = null; const res = paquets.map((b, k) => {
            const [l, h] = C.TAILLES[k], np = k ? 3 : 1, pred = k ? C.redim(bas, l, h) : { l, h, p: [0, 1, 2].map(c => new Uint8Array(c ? l * h / 4 : l * h).fill(128)) }, src = k < 3 ? C.redim(im, l, h) : im, o = enOctets(b), q = o[0], D = [], N = [], X = [];
            for (let c = 0; c < np; c++) {
                const w = c ? l / 2 : l, n = src.p[c].length, d = new Int16Array(n), v = new Int16Array(n), x = Uint8Array.from(pred.p[c]), t = C.TAB[c ? 1 : 0];
                for (let i = 0; i < n; i += 64) { const e = Math.floor(i / 64), a = 8 * w * Math.floor(e / (w / 8)) + 8 * (e % (w / 8)), z = Array.from({ length: 64 }, (_, j) => a + (j >> 3) * w + (j & 7)), f = Int32Array.from(z, j => src.p[c][j] - pred.p[c][j]); C.dct(f); d.set(f, i); f.forEach((u, j) => { v[i + j] = C.quantifier(u, t, q, j); }); const g = Int32Array.from(v.subarray(i, i + 64), u => (u ? C.reprendre(u, t, q) : 0)); C.idct(g); z.forEach((j, r) => { x[j] = Math.max(0, Math.min(255, x[j] + g[r])); }); }
                D.push(d); N.push(v); X.push(x);
            }
            bas = C.decoder(o, pred, np); noter(k, '1, image réduite', '1_reduite', colle(src.p.slice(0, np)), 1); noter(k, '2, prédiction', '2_prediction', colle(pred.p.slice(0, np)), 1); noter(k, '3, DCT de la différence', '3_dct', colle(D), 2); noter(k, '4, niveaux', '4_niveaux', colle(N), 2); noter(k, '5, paquet', '5_paquet', o, 1); noter(k, '6, image décodée', '6_decodee', colle(X), 1); noter(k, '7, bords lissés', '7_lissee', colle(bas.p.slice(0, np)), 1);
            return { n: o.length, q, debut: hexa(o.subarray(0, 16)), crc: crc32(o, 1) };
        });
        return { image: res, etapes: li };
    }
    const M = { VERSION, vecteurs, FIC };
    if (!enNode) { racine.NBTVPVEC = M; return; } module.exports = M;
    if (require.main === module) {
        const fs = require('fs'); console.log(`nbtv_pvec.js ${VERSION}, nbtv_ptx.js ${T.VERSION}, nbtv_pcod.js ${C.VERSION}`); fs.mkdirSync('vecteurs', { recursive: true }); const V = vecteurs();
        for (const l of V.lignes.concat(V.etapes)) { fs.writeFileSync('vecteurs/' + l.fichier, Array.from(l.d).join('\n') + '\n'); } for (const r of V.rom) { fs.writeFileSync(`vecteurs/poupees_rom_${r.nom}.txt`, Array.from(r.d).join('\n') + '\n'); }
        console.log(`${V.lignes.length + V.etapes.length + V.rom.length} fichiers écrits dans vecteurs/`);
    }
})(typeof window !== 'undefined' ? window : this);
