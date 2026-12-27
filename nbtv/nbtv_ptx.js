/*******************************************************************************
 * Nom        : nbtv_ptx.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : émetteur NBTV « poupées » écrit étape par étape, d'après la
 *              spécification nbtv_pspec.html ; une fonction par étape, sorties
 *              intermédiaires gardées pour servir de vecteurs de contrôle ; tout
 *              en entiers, phase sur 16 bits (65 536 = un tour)
 * Auteur     : Eric PERRET
 * Date       : 2026-12-27
 * Version    : 1.1
 * Plateforme : navigateur ou Node.js, sans librairie ; sans autre fichier
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-27  création, même signal que nbtv_pmod.js 0.3
 *              1.0  2026-12-27  mélange par formule, calculs en entiers sur ROM fixes
 *              1.1  2026-12-27  côté 1 plus fort de 5 dB, amplitude du socle ajustée
 ******************************************************************************/
(function (racine) {
    'use strict';
    const enNode = typeof module !== 'undefined' && module.exports, VERSION = '1.1';
    const FE = 200000;                    // échantillons par seconde et par trame
    const RETARD = 480;                   // échantillons entre le début de trame et le premier symbole

    // ------------------------------------------------------------------ tirage : s ← 1664525·s + 1013904223 (modulo 2^32)
    function tirage(graine) {
        let s = graine >>> 0;
        return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s; };
    }

    // ------------------------------------------------------------------ étape 1 : contrôle CRC 16 (pic)
    function ajouterCRC(bits) {
        let c = 0xFFFF;
        for (const v of bits) { const h = (c >> 15) ^ v; c = (c << 1) & 0xFFFF; if (h) { c ^= 0x1021; } }
        const o = new Uint8Array(bits.length + 16); o.set(bits);
        for (let i = 0; i < 16; i++) { o[bits.length + i] = (c >> (15 - i)) & 1; }
        return o;
    }

    // ------------------------------------------------------------------ étape 1 : Reed-Solomon (socle et côtés)
    const EXP = new Uint8Array(255), LOG = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) { x ^= 0x11D; } }
    const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
    const GEN = (() => { let g = [1]; for (let i = 0; i < 16; i++) { const n = new Array(g.length + 1).fill(0); g.forEach((v, j) => { n[j] ^= v; n[j + 1] ^= mul(v, EXP[i]); }); g = n; } return g; })();
    // paquets de 188 octets, le dernier plus court ; 16 octets de parité derrière chacun
    function ajouterRS(bits) {
        const o = [];
        for (let d = 0; d < bits.length; d += 1504) {
            const p = bits.subarray(d, Math.min(bits.length, d + 1504)), r = new Uint8Array(16);
            for (let i = 0; i < p.length; i += 8) {
                let v = 0; for (let k = 0; k < 8; k++) { v = 2 * v + p[i + k]; }
                const f = v ^ r[0]; for (let j = 0; j < 16; j++) { r[j] = (j < 15 ? r[j + 1] : 0) ^ mul(f, GEN[j + 1]); }
            }
            for (const v of p) { o.push(v); }
            for (const v of r) { for (let k = 7; k >= 0; k--) { o.push((v >> k) & 1); } }
        }
        return Uint8Array.from(o);
    }

    // ------------------------------------------------------------------ étape 2 : dispersion 1 + x^14 + x^15
    function disperser(bits) {
        let r = 0x4A80;
        return bits.map(v => { const f = ((r >> 13) ^ (r >> 14)) & 1; r = ((r << 1) | f) & 0x7FFF; return v ^ f; });
    }

    // ------------------------------------------------------------------ étape 3 : convolutif K = 7, 133 puis 171, 6 zéros de fin
    const parite = v => { let p = 0; while (v) { p ^= v & 1; v >>= 1; } return p; };
    function convolutif(bits) {
        const n = bits.length + 6, o = new Uint8Array(2 * n); let r = 0;
        for (let i = 0; i < n; i++) { r = ((r << 1) | (i < bits.length ? bits[i] : 0)) & 127; o[2 * i] = parite(r & 0o133); o[2 * i + 1] = parite(r & 0o171); }
        return o;
    }

    // ------------------------------------------------------------------ étape 4 : poinçonnage, m bits gardés sur n, régulièrement répartis
    function poinconner(bits, m) {
        const n = bits.length, o = new Uint8Array(m); let a = 0, k = 0;
        for (let i = 0; i < n; i++) { a += m; if (a >= n) { a -= n; o[k++] = bits[i]; } }
        return o;
    }

    // ------------------------------------------------------------------ étape 5 : mélange, le bit i part au rang p(i) = f1·i + f2·i² modulo m, par deux additions
    function permutation(m, f1, f2) {
        const p = new Uint16Array(m); let r = 0, d = (f1 + f2) % m;
        for (let i = 0; i < m; i++) { p[i] = r; r += d; if (r >= m) { r -= m; } d += 2 * f2; if (d >= m) { d -= m; } }
        return p;
    }
    function melanger(bits, p) { const o = new Uint8Array(bits.length); bits.forEach((v, i) => { o[p[i]] = v; }); return o; }

    // ------------------------------------------------------------------ étape 6 : accumulateur (pic et socle)
    function accumuler(bits) { let a = 0; return bits.map(v => (a ^= v)); }

    // ------------------------------------------------------------------ les quatre étages ; fp : pas de la sous-porteuse dans la table de 400 points
    const ETAGES = [
        { nom: 'pic', bits: 1000, crc: true, f1: 183, f2: 94, acc: true, ns: 1600, sps: 125 },
        { nom: 'socle', bits: 5504, f1: 607, f2: 190, graine: 46, acc: true, ns: 5000, sps: 40, fp: 8, arrondi: 0.15, pas: 20, amp: 0.9725 },
        { nom: 'côté 1', bits: 9400, f1: 2281, f2: 190, graine: 47, acc: false, ns: 10000, sps: 20, fp: 34, arrondi: 0.2, pas: 20, amp: Math.sqrt(0.107) },
        { nom: 'côté 2', bits: 30080, f1: 5003, f2: 390, graine: 48, acc: false, ns: 25000, sps: 8, fp: 77, arrondi: 0.15, pas: 40, amp: Math.sqrt(0.05) }
    ];
    // repères du pic : 24 groupes de 4 signes
    (e => {
        const t = tirage(29); e.pos = []; e.repere = new Int8Array(e.ns);
        for (let g = 0; g < 24; g++) { const p = 66 * g + 10 + Math.floor(t() * 56 / 4294967296); e.pos.push(p); for (let i = 0; i < 4; i++) { e.repere[p + i] = t() < 2147483648 ? 1 : -1; } }
        e.m = e.ns - 96;
    })(ETAGES[0]);
    // repères du socle et des côtés : un symbole tous les « pas », au milieu ; bits I et Q tirés
    for (const e of ETAGES.slice(1)) {
        const t = tirage(e.graine); e.repI = new Uint8Array(e.ns / e.pas); e.repQ = new Uint8Array(e.ns / e.pas);
        for (let k = 0; k < e.ns / e.pas; k++) { e.repI[k] = t() < 2147483648 ? 0 : 1; e.repQ[k] = t() < 2147483648 ? 0 : 1; }
        e.m = 2 * (e.ns - e.ns / e.pas); e.rom = romFiltre(e);
    }
    for (const e of ETAGES) { e.p = permutation(e.m, e.f1, e.f2); }

    // ------------------------------------------------------------------ codage d'un étage, toutes les sorties gardées
    function coder(e, info) {
        const o = { info }; o.protege = e.crc ? ajouterCRC(info) : ajouterRS(info); o.disperse = disperser(o.protege); o.convolutif = convolutif(o.disperse);
        o.poinconne = poinconner(o.convolutif, e.m); o.melange = melanger(o.poinconne, e.p); o.emis = e.acc ? accumuler(o.melange) : o.melange; return o;
    }

    // ------------------------------------------------------------------ étape 7 : symboles, repères compris (bit 0 = +1, bit 1 = −1)
    function signesPic(bits) { const e = ETAGES[0], d = new Int8Array(e.ns); let i = 0; for (let k = 0; k < e.ns; k++) { d[k] = e.repere[k] || (bits[i++] ? -1 : 1); } return d; }
    // symbole = 2·I + Q
    function symboles(e, bits) { const s = new Uint8Array(e.ns); let i = 0; for (let k = 0; k < e.ns; k++) { if (k % e.pas === e.pas / 2) { const r = (k - e.pas / 2) / e.pas; s[k] = 2 * e.repI[r] + e.repQ[r]; } else { s[k] = 2 * bits[2 * i] + bits[2 * i + 1]; i++; } } return s; }

    // ------------------------------------------------------------------ étape 8 : phase du pic, GMSK BT 0,5 sur 3 symboles
    function erfc(x) {                    // approximation à 1,2e-7 près
        const z = Math.abs(x), t = 1 / (1 + z / 2), c = [-1.26551223, 1.00002368, 0.37409196, 0.09678418, -0.18628806, 0.27886807, -1.13520398, 1.48851587, -0.82215223, 0.17087277]; let s = 0; for (let i = 9; i >= 0; i--) { s = s * t + c[i]; }
        const r = t * Math.exp(-z * z + s); return x >= 0 ? r : 2 - r;
    }
    const RAMPE = (() => {                // ROM : de 0 à 16 384 (1/4 de tour) en 375 échantillons
        const k = Math.PI / Math.sqrt(Math.log(2)), q = x => erfc(x / Math.SQRT2) / 2, g = Array.from({ length: 375 }, (_, i) => { const t = (i + 0.5) / 125 - 1.5; return q(k * (t - 0.5)) - q(k * (t + 0.5)); }), s = g.reduce((a, b) => a + b, 0); let c = 0;
        return Uint16Array.from(g, v => { const r = Math.round(16384 * (c + v / 2) / s); c += v; return r; });
    })();
    // etat : { quarts, a: 3 dernières marches, d: dernier signe }, gardé d'une trame à la suivante
    const depart = () => ({ quarts: 0, a: [1, 1, 1], d: 1 });
    function phasePic(d, etat) {
        const o = new Uint16Array(FE);
        for (let k = 0; k < 1600; k++) {
            const marche = d[k] * etat.d; etat.d = d[k]; etat.quarts = (etat.quarts + etat.a[2] + 4) % 4; etat.a = [marche, etat.a[0], etat.a[1]];
            for (let i = 0; i < 125; i++) { o[125 * k + i] = (16384 * etat.quarts + etat.a[0] * RAMPE[i] + etat.a[1] * RAMPE[125 + i] + etat.a[2] * RAMPE[250 + i]) & 65535; }
        }
        return o;
    }

    // ------------------------------------------------------------------ étape 9 : ondulation d'un étage
    function racineCosinus(sps, r) {      // 24 symboles, énergie 1
        const n = 24 * sps + 1, h = new Float64Array(n); let e = 0;
        for (let i = 0; i < n; i++) { const t = (i - 12 * sps) / sps, d = 4 * r * t; if (!t) { h[i] = 1 - r + 4 * r / Math.PI; } else if (Math.abs(Math.abs(d) - 1) < 1e-9) { h[i] = r / Math.SQRT2 * ((1 + 2 / Math.PI) * Math.sin(Math.PI / 4 / r) + (1 - 2 / Math.PI) * Math.cos(Math.PI / 4 / r)); } else { h[i] = (Math.sin(Math.PI * t * (1 - r)) + d * Math.cos(Math.PI * t * (1 + r))) / (Math.PI * t * (1 - d * d)); } e += h[i] * h[i]; }
        return h.map(v => v / Math.sqrt(e));
    }
    // ROM : filtre × amplitude, en quarts de 65 536e de tour ; 24·sps + 1 points symétriques
    function romFiltre(e) { const g = e.amp * Math.sqrt(e.sps) / (2 * Math.PI) * 262144; return Int32Array.from(racineCosinus(e.sps, e.arrondi), v => Math.round(g * v)); }
    // ROM : cosinus sur 400 points, 65 536 = 1 ; sinus(i) = cosinus(i + 300)
    const COSINUS = Int32Array.from({ length: 400 }, (_, i) => Math.round(65536 * Math.cos(2 * Math.PI * i / 400)));
    // voies I et Q filtrées, symbole k centré à l'échantillon RETARD + k·sps
    function filtrer(e, s) {
        const n = FE + 2 * RETARD, I = new Int32Array(n), Q = new Int32Array(n), D = 12 * e.sps;
        for (let k = 0; k < e.ns; k++) { const c = RETARD + k * e.sps - D, a = s[k] & 2 ? -1 : 1, b = s[k] & 1 ? -1 : 1; for (let i = 0; i < e.rom.length; i++) { I[c + i] += a * e.rom[i]; Q[c + i] += b * e.rom[i]; } }
        return { I, Q };
    }
    // I·cos − Q·sin ajouté dans o (262 144 = un 65 536e de tour)
    function porter(o, e, { I, Q }) { for (let n = 0; n < o.length; n++) { const i = ((n + 400 - RETARD % 400) * e.fp) % 400; o[n] += I[n] * COSINUS[i] - Q[n] * COSINUS[(i + 300) % 400]; } }

    // ------------------------------------------------------------------ étape 10 : somme des phases, sans coupure d'une trame à l'autre
    class Emetteur {
        constructor() { this.etat = depart(); this.resteP = new Uint16Array(RETARD); this.reste = new Float64Array(2 * RETARD); }
        // paquets : quatre tableaux de bits → { etages: sorties de chaque étape, phase: 200 000 entiers de 16 bits }
        trame(paquets) {
            const et = ETAGES.map((e, i) => coder(e, paquets[i])); et[0].symboles = signesPic(et[0].emis); et[0].phase = phasePic(et[0].symboles, this.etat);
            const o = new Float64Array(FE + 2 * RETARD); for (let i = 1; i < 4; i++) { et[i].symboles = symboles(ETAGES[i], et[i].emis); et[i].filtre = filtrer(ETAGES[i], et[i].symboles); porter(o, ETAGES[i], et[i].filtre); }
            for (let n = 0; n < 2 * RETARD; n++) { o[n] += this.reste[n]; }
            const phase = new Uint16Array(FE), onde = new Int32Array(FE); for (let n = 0; n < FE; n++) { onde[n] = Math.floor((o[n] + 131072) / 262144); phase[n] = ((n < RETARD ? this.resteP[n] : et[0].phase[n - RETARD]) + onde[n]) & 65535; }
            this.resteP = et[0].phase.slice(FE - RETARD); this.reste = o.slice(FE); return { etages: et, onde, phase };
        }
    }
    const M = { VERSION, FE, RETARD, ETAGES, GEN, RAMPE, COSINUS, tirage, ajouterCRC, ajouterRS, disperser, convolutif, poinconner, permutation, melanger, accumuler, coder, signesPic, symboles, phasePic, filtrer, porter, Emetteur };
    if (enNode) { module.exports = M; } else { racine.NBTVPTX = M; }
})(typeof window !== 'undefined' ? window : this);
