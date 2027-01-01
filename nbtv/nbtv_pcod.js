/*******************************************************************************
 * Nom        : nbtv_pcod.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : image en poupées pour nbtv_poupees.html
 *                vignette 64 x 48, noir et blanc
 *                128 x 96, 192 x 144 puis 320 x 240 en couleur : à chaque étage, l'image
 *                du dessous agrandie + la différence codée
 *              différence : DCT 8 x 8, pas ajusté pour remplir le débit, codage
 *              arithmétique binaire adaptatif ; chaque image est indépendante ;
 *              calculs en entiers, plans sur 8 bits
 * Auteur     : Eric PERRET
 * Date       : 2026-12-30
 * Version    : 1.2
 * Plateforme : navigateur ou Node.js, sans librairie ; nbtv_palgo.js 0.2
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-27  création
 *              0.2  2026-12-27  vignette 64 x 48 noir et blanc, tous les étages au même
 *                               codec ; lissage des bords de blocs
 *              1.0  2026-12-27  tout en entiers sur tables fixes, DCT entière de
 *                               JPEG2DVB (nbtv_ref.js, nbtv_tr en VHDL)
 *              1.1  2026-12-30  image fixe : aperçu d'un étage dont seul le début est lu
 *              1.2  2026-12-30  bloc 8 x 8 calculé par nbtv_palgo.js, cosinus lus dans la table
 ******************************************************************************/
(function (racine) {
    'use strict';
    const enNode = typeof module !== 'undefined' && module.exports, VERSION = '1.2';
    const TAILLES = [[64, 48], [128, 96], [192, 144], [320, 240]];
    // ------------------------------------------------------------------ plans : { l, h, p: [Y, Cb, Cr] } sur 8 bits, couleur en demi-définition
    const borner = v => (v < 0 ? 0 : v > 255 ? 255 : v);
    // changement de taille n → m, Lanczos sur 3 lobes ; ROM : une ligne de poids par position dans la période, somme 4 096
    const lz = x => { x = Math.abs(x); if (x < 1e-9) { return 1; } if (x >= 3) { return 0; } const a = Math.PI * x; return 3 * Math.sin(a) * Math.sin(a / 3) / (a * a); }, POIDS = new Map();
    function poids(n, m) {
        let g = n, z = m; while (z) { [g, z] = [z, g % z]; } const N = n / g, P = m / g, c = N + '>' + P; let t = POIDS.get(c); if (t) { return t; } const e = Math.max(1, N / P);
        const L = Array.from({ length: P }, (_, j) => { const x = (2 * j + 1) * N / (2 * P) - 0.5, d = Math.ceil(x - 3 * e + 1e-9), v = []; for (let k = d; k < x + 3 * e - 1e-9; k++) { v.push(lz((k - x) / e)); } const s = v.reduce((a, b) => a + b, 0), w = v.map(a => Math.round(4096 * a / s)); let mx = 0; w.forEach((a, k) => { if (a > w[mx]) { mx = k; } }); w[mx] += 4096 - w.reduce((a, b) => a + b, 0); return { d, w }; });
        t = { N, P, L }; POIDS.set(c, t); return t;
    }
    // lignes d'abord (résultat × 16), colonnes ensuite ; bords répétés
    function tailler(p, l, h, L, H) {
        const a = poids(l, L), b = poids(h, H), t = new Int16Array(L * h), o = new Uint8Array(L * H);
        for (let x = 0; x < L; x++) { const { d, w } = a.L[x % a.P], x0 = d + a.N * Math.floor(x / a.P); for (let y = 0; y < h; y++) { let s = 128; for (let k = 0; k < w.length; k++) { s += w[k] * p[y * l + Math.max(0, Math.min(l - 1, x0 + k))]; } t[y * L + x] = s >> 8; } }
        for (let y = 0; y < H; y++) { const { d, w } = b.L[y % b.P], y0 = d + b.N * Math.floor(y / b.P); for (let x = 0; x < L; x++) { let s = 32768; for (let k = 0; k < w.length; k++) { s += w[k] * t[Math.max(0, Math.min(h - 1, y0 + k)) * L + x]; } o[y * L + x] = borner(s >> 16); } } return o;
    }
    const redim = (im, L, H) => ({ l: L, h: H, p: [tailler(im.p[0], im.l, im.h, L, H), tailler(im.p[1], im.l / 2, im.h / 2, L / 2, H / 2), tailler(im.p[2], im.l / 2, im.h / 2, L / 2, H / 2)] });
    function deRVBA(d, l, h) {
        const n = l * h, m = l / 2, Y = new Uint8Array(n), B = new Uint8Array(n / 4), R = new Uint8Array(n / 4); for (let i = 0; i < n; i++) { Y[i] = (19595 * d[4 * i] + 38470 * d[4 * i + 1] + 7471 * d[4 * i + 2] + 32768) >> 16; }
        for (let y = 0; y < h / 2; y++) { for (let x = 0; x < m; x++) { let r = 0, v = 0, b = 0; for (const k of [0, 1, l, l + 1]) { const i = 4 * (2 * y * l + 2 * x + k); r += d[i]; v += d[i + 1]; b += d[i + 2]; } B[y * m + x] = borner((-11058 * r - 21710 * v + 32768 * b + 33685504) >> 18); R[y * m + x] = borner((32768 * r - 27439 * v - 5329 * b + 33685504) >> 18); } } return { l, h, p: [Y, B, R] };
    }
    // affichage seulement
    function versRVBA(im) { const { l, h } = im, o = new Uint8ClampedArray(4 * l * h), C = [1, 2].map(k => tailler(im.p[k], l / 2, h / 2, l, h)); for (let i = 0; i < l * h; i++) { const y = im.p[0][i], b = C[0][i] - 128, r = C[1][i] - 128; o[4 * i] = y + 1.402 * r; o[4 * i + 1] = y - 0.344136 * b - 0.714136 * r; o[4 * i + 2] = y + 1.772 * b; o[4 * i + 3] = 255; } return o; }
    // ------------------------------------------------------------------ codeur arithmétique binaire, probabilités sur 16 bits à deux vitesses
    class Ecrire { constructor(max) { this.b = 0; this.g = 0xFFFFFFFF; this.o = []; this.c = 0; this.n = 1; this.max = max; }
        sortir() { if (this.b < 0xFF000000 || this.b > 0xFFFFFFFF) { const r = this.b > 0xFFFFFFFF ? 1 : 0; this.o.push((this.c + r) & 255); while (--this.n) { this.o.push((255 + r) & 255); } this.c = Math.floor(this.b / 16777216) & 255; this.n = 0; } this.n++; this.b = (this.b % 16777216) * 256; }
        bit(m, k, v) { const x = Math.floor(this.g / 65536) * (((m[2 * k] + m[2 * k + 1]) >> 1) | 1); if (v) { this.b += x; this.g -= x; } else { this.g = x; } maj(m, k, v); while (this.g < 16777216) { this.g = this.g * 256; this.sortir(); } return v; }
        brut(v) { this.g = Math.floor(this.g / 2); if (v) { this.b += this.g; } while (this.g < 16777216) { this.g = this.g * 256; this.sortir(); } return v; }
        fin() { for (let i = 0; i < 5; i++) { this.sortir(); } return this.o; } }
    class Lire { constructor(o) { this.o = o; this.i = 1; this.g = 0xFFFFFFFF; this.v = 0; for (let k = 0; k < 4; k++) { this.v = this.v * 256 + this.oct(); } }
        oct() { return this.i < this.o.length ? this.o[this.i++] : 0; } norm() { while (this.g < 16777216) { this.g = this.g * 256; this.v = this.v * 256 + this.oct(); } }
        bit(m, k) { const x = Math.floor(this.g / 65536) * (((m[2 * k] + m[2 * k + 1]) >> 1) | 1); let v = 0; if (this.v >= x) { this.v -= x; this.g -= x; v = 1; } else { this.g = x; } maj(m, k, v); this.norm(); return v; }
        brut() { this.g = Math.floor(this.g / 2); let v = 0; if (this.v >= this.g) { this.v -= this.g; v = 1; } this.norm(); return v; } }
    function maj(m, k, v) { const a = m[2 * k], b = m[2 * k + 1]; if (v) { m[2 * k] = a - (a >> 4); m[2 * k + 1] = b - (b >> 6); } else { m[2 * k] = a + ((65535 - a) >> 4); m[2 * k + 1] = b + ((65535 - b) >> 6); } }
    // ------------------------------------------------------------------ DCT 8 x 8 entière de JPEG2DVB, en place
    const CI = Int32Array.from({ length: 64 }, (_, i) => { const u = i >> 3, x = i & 7; return Math.round(4096 * (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos((2 * x + 1) * u * Math.PI / 16)); }), TT = new Int32Array(64);
    function dct(b) { for (let y = 0; y < 8; y++) { for (let u = 0; u < 8; u++) { let s = 32; for (let x = 0; x < 8; x++) { s += CI[8 * u + x] * b[8 * y + x]; } TT[8 * y + u] = s >> 6; } } for (let v = 0; v < 8; v++) { for (let u = 0; u < 8; u++) { let s = 131072; for (let y = 0; y < 8; y++) { s += CI[8 * v + y] * TT[8 * y + u]; } b[8 * v + u] = s >> 18; } } }
    const idct = b => racine.NBTVPALGO.idct(b);
    const ZZ = (() => { const o = []; for (let s = 0; s < 15; s++) { for (let k = 0; k <= s; k++) { const y = s & 1 ? k : s - k, x = s - y; if (x < 8 && y < 8) { o.push(8 * y + x); } } } return o; })(), BANDE = ZZ.map(z => { const s = (z >> 3) + (z & 7); return s < 2 ? s : s < 4 ? 2 : s < 6 ? 3 : s < 9 ? 4 : 5; });
    // tables par q (0 à 95) et par plan (0 : Y, 1 : Cb et Cr) ; pas = 2·2^(q/12), 1,15 fois plus en couleur
    //   inv : 131 072 / pas ; pas : 64 × pas ; m et c : seuils du lissage, 1,2 et 0,5 pas
    const TAB = [1, 1.15].map(k => { const p = Array.from({ length: 96 }, (_, q) => 2 * Math.pow(2, q / 12) * k); return { inv: Int32Array.from(p, v => Math.round(131072 / v)), pas: Int32Array.from(p, v => Math.round(64 * v)), m: Int32Array.from(p, v => Math.floor(1.2 * v)), c: Int32Array.from(p, v => Math.floor(0.5 * v)) }; });
    const quantifier = (v, t, q, i) => { const a = (Math.abs(v) * t.inv[q] + (i ? 41943 : 55050)) >> 17; return v < 0 ? -a : a; };                    // arrondi 0,32 ; 0,42 pour le premier
    const reprendre = (n, t, q) => { const a = (Math.abs(n) * t.pas[q] - ((t.pas[q] * 246 + 2048) >> 12) + 32) >> 6; return n < 0 ? -a : a; };       // (|n| − 0,06)·pas
    // parcours commun au codeur et au décodeur ; F : coefficients quantifiés par plan
    function parcourir(c, dims, F, lire, lim) {       // lim : octets justes du début ; le bloc qui en demande plus et les suivants restent nuls
        let fini = lim === 0;
        const m = new Uint16Array(2 * 512).fill(32768), bit = lire ? k => c.bit(m, k) : (k, v) => c.bit(m, k, v), brut = lire ? () => c.brut() : v => c.brut(v);
        dims.forEach(([l, h], pl) => {
            const L = l >> 3, H = h >> 3, plein = new Uint8Array(L * H), f = F[pl], t = pl ? 256 : 0, mag = new Uint8Array(64);
            for (let by = 0; by < H && !fini; by++) {
                if (c.o.length > c.max) { return; }
                for (let bx = 0; bx < L; bx++) {
                    if (lire && bx && c.i > lim) { fini = true; f.fill(0, 64 * (by * L + bx - 1), 64 * (by * L + bx)); break; }
                    const n = by * L + bx, o = 64 * n, vo = (bx ? plein[n - 1] : 0) + (by ? plein[n - L] : 0); let der = -1; if (!lire) { for (let i = 63; i >= 0; i--) { if (f[o + ZZ[i]]) { der = i; break; } } }
                    if (!bit(t + vo, der >= 0 ? 1 : 0)) { continue; } plein[n] = 1; mag.fill(0); let nz = 0;
                    for (let i = 0; i < 64; i++) {
                        const z = ZZ[i], x = z & 7, y = z >> 3, w = Math.min(4, (x ? mag[z - 1] : 0) + (y ? mag[z - 8] : 0) + (x && y ? mag[z - 9] >> 1 : 0)), b = BANDE[i]; let v = lire ? 0 : f[o + z], a = Math.abs(v);
                        if (i < 63 || nz) { if (!bit(t + 8 + 8 * b + w, a ? 1 : 0)) { continue; } }
                        const g = t + 64 + 8 * Math.min(b, 3) + Math.min(w, 3); if (lire) { a = 1; while (a < 12 && bit(g + 32 * Math.min(a - 1, 2), 0)) { a++; } if (a === 12) { let k = 0; while (brut()) { k++; } let r = 1; while (k--) { r = 2 * r + brut(); } a += r - 1; } } else { let k = 1; while (k < 12 && bit(g + 32 * Math.min(k - 1, 2), a > k ? 1 : 0)) { k++; } if (k === 12) { const r = a - 11, e = 31 - Math.clz32(r); for (let j = 0; j < e; j++) { brut(1); } brut(0); for (let j = e - 1; j >= 0; j--) { brut((r >> j) & 1); } } }
                        const s = brut(lire ? 0 : v < 0 ? 1 : 0); if (lire) { f[o + z] = s ? -a : a; } mag[z] = Math.min(2, a); nz++; if (i === 63 || bit(t + 192 + Math.min(7, nz >> 1) + 8 * b, i === der ? 1 : 0)) { break; }
                    }
                }
                if (lire && !fini && c.i > lim) { fini = true; f.fill(0, 64 * (by * L + L - 1), 64 * (by * L + L)); }
            }
        });
    }
    // bords de blocs : marche adoucie si elle est petite devant le pas et si un des deux blocs a été codé ; m, c : seuils
    function lisser(o, l, h, m, c, f) {
        const L = l >> 3, plein = new Uint8Array(L * (h >> 3)); for (let i = 0; i < f.length; i++) { if (f[i]) { plein[i >> 6] = 1; } }
        const bord = (k, d) => { const p1 = o[k - 2 * d], p0 = o[k - d], q0 = o[k], q1 = o[k + d]; if (Math.abs(q0 - p0) > m || Math.abs(p1 - p0) > c || Math.abs(q1 - q0) > c) { return; } const e = Math.max(-c, Math.min(c, (3 * (q0 - p0) + p1 - q1 + 4) >> 3)), g = (e + 2) >> 2; o[k - d] = borner(p0 + e); o[k] = borner(q0 - e); o[k - 2 * d] = borner(p1 + g); o[k + d] = borner(q1 - g); };
        for (let y = 0; y < h; y++) { for (let x = 8; x < l; x += 8) { const n = (y >> 3) * L + (x >> 3); if (plein[n] || plein[n - 1]) { bord(y * l + x, 1); } } } for (let y = 8; y < h; y += 8) { for (let x = 0; x < l; x++) { const n = (y >> 3) * L + (x >> 3); if (plein[n] || plein[n - L]) { bord(y * l + x, l); } } }
    }
    const dims = (l, h, n) => [[l, h], [l / 2, h / 2], [l / 2, h / 2]].slice(0, n || 3);
    // différence src − pred → octets (nb au plus) ; np : nombre de plans codés (1 : noir et blanc)
    function coder(src, pred, nb, np) {
        const D = dims(src.l, src.h, np), R = D.map(([l, h], pl) => { const o = new Int16Array(l * h), b = new Int32Array(64), a = src.p[pl], p = pred.p[pl]; for (let by = 0, n = 0; by < h; by += 8) { for (let bx = 0; bx < l; bx += 8, n += 64) { for (let i = 0; i < 64; i++) { const k = (by + (i >> 3)) * l + bx + (i & 7); b[i] = a[k] - p[k]; } dct(b); o.set(b, n); } } return o; });
        const essai = q => { const F = R.map((r, pl) => { return r.map((v, i) => quantifier(v, TAB[pl ? 1 : 0], q, i & 63)); }), c = new Ecrire(nb + 8); parcourir(c, D, F, false); return c.fin(); };
        let a = 0, b = 95, m = null; while (a < b) { const q = (a + b) >> 1, o = essai(q); if (o.length + 1 <= nb) { b = q; m = o; } else { a = q + 1; } } if (!m) { m = essai(b); }
        const o = new Uint8Array(nb); o[0] = b; o.set(m.slice(0, nb - 1), 1); return o;
    }
    function decoder(oct, pred, np, justes) {
        const D = dims(pred.l, pred.h, np), F = D.map(([l, h]) => new Int16Array(l * h)), q = Math.min(95, oct[0]); parcourir(new Lire(oct.subarray(1)), D, F, true, justes === undefined ? Infinity : Math.max(0, justes - 1)); const b = new Int32Array(64);
        const im = { l: pred.l, h: pred.h, p: D.map(([l, h], pl) => { const o = Uint8Array.from(pred.p[pl]), f = F[pl], t = TAB[pl ? 1 : 0]; for (let by = 0, n = 0; by < h; by += 8) { for (let bx = 0; bx < l; bx += 8, n += 64) { let nz = false; for (let i = 0; i < 64; i++) { const v = f[n + i]; if (v) { nz = true; } b[i] = v ? reprendre(v, t, q) : 0; } if (!nz) { continue; } idct(b); for (let i = 0; i < 64; i++) { const k = (by + (i >> 3)) * l + bx + (i & 7); o[k] = borner(o[k] + b[i]); } } } lisser(o, l, h, t.m[q], t.c[q], f); return o; }) }; while (im.p.length < 3) { im.p.push(pred.p[im.p.length]); } return im;
    }
    const enBits = o => { const b = new Uint8Array(8 * o.length); for (let i = 0; i < b.length; i++) { b[i] = (o[i >> 3] >> (7 - (i & 7))) & 1; } return b; }, enOctets = b => { const o = new Uint8Array(b.length >> 3); for (let i = 0; i < b.length; i++) { o[i >> 3] |= b[i] << (7 - (i & 7)); } return o; };
    const GRIS = { l: 64, h: 48, p: [new Uint8Array(3072).fill(128), new Uint8Array(768).fill(128), new Uint8Array(768).fill(128)] };
    // im : plans 320 x 240 ; nb : bits par étage → quatre paquets de bits
    function coderPyramide(im, nb) { const o = []; let i = null; TAILLES.forEach((t, k) => { const p = k ? redim(i, ...t) : GRIS, x = coder(k < 3 ? redim(im, ...t) : im, p, nb[k] >> 3, k ? 3 : 1); o.push(enBits(x)); if (k < 3) { i = decoder(x, p, k ? 3 : 1); } }); return o; }
    // paquets reçus, du plus petit au plus grand (null : perdu) → plus grande image possible, null si la vignette manque
    function decoderPyramide(b) { let i = null, n = -1; for (let k = 0; k < 4 && b[k]; k++) { i = decoder(enOctets(b[k]), k ? redim(i, ...TAILLES[k]) : GRIS, k ? 3 : 1); n = k; } return i && { im: i, n }; }
    // image des étages 0 à k − 1 agrandie, avec les détails de l'étage k tirés de ses premiers octets justes
    function apercu(b, k, bits, justes) { const i = decoderPyramide(b.slice(0, k)); return i && i.n === k - 1 && { im: decoder(bits ? enOctets(bits) : new Uint8Array(2), redim(i.im, ...TAILLES[k]), 3, justes), n: k }; }
    const M = { VERSION, apercu, TAILLES, CI, TAB, poids, tailler, dct, idct, quantifier, reprendre, parcourir, lisser, redim, deRVBA, versRVBA, coderPyramide, decoderPyramide, coder, decoder };
    if (enNode) { module.exports = M; } else { racine.NBTVC = M; }
})(typeof window !== 'undefined' ? window : this);
