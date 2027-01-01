/*******************************************************************************
 * Nom        : nbtv_prxe.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : récepteur NBTV GMSK pyramidal, tout en entiers, comme dans le FPGA,
 *              d'après nbtv_rx_spec.html 1.10 ; une classe par fonction
 *                EntreeFI    CAN 42,8 MHz, FI 10,7 MHz → 200 kHz
 *                Entree      fréquence retirée, niveau, anneau de 51 ms
 *                Bosse       spectre du canal de 15 kHz additionné, fenêtre glissante
 *                            de 60 s ; centre calculé autour de son point le plus haut,
 *                            par la rotation de phase moyenne (fréquencemètre)
 *                Recherche   énergie des groupes connus de l'apex, au centre calculé, repliée sur
 *                            1 s et additionnée sur 60 s → début de la seconde
 *                Pile        rien reçu : 1 600 cases de l'apex ; chaque seconde est tournée de son
 *                            angle par rapport à la pile, puis additionnée, jusqu'à lire l'apex
 *                Apex        symboles de l'apex, canal, phase retirée dans l'anneau
 *                Etage       détails 128, 192, 320 : filtres, canal ; égaliseur sur
 *                            image fixe seulement
 *                Somme       pile des secondes, une par niveau, sauf la 320, lue seule ;
 *                            changement d'image
 *                RecepteurE  l'apex recale tout à chaque seconde, retrait du 128,
 *                            ordre des tâches, états
 *              rien n'est lu au-delà de 10 240 échantillons en arrière
 * Auteur     : Eric PERRET
 * Date       : 2026-12-30
 * Version    : 0.10
 * Plateforme : navigateur ou Node.js, sans librairie ; nbtv_prcal.js 0.2,
 *              nbtv_ptx.js 1.1
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-29  création
 *              0.2  2026-12-29  spécification 1.2 : canal de 15 kHz entier sans centre
 *                               supposé, égaliseur coupé hors image fixe, suivi
 *                               d'horloge supprimé, film sans rien garder, apex perdu =
 *                               « rien reçu » tout de suite
 *              0.3  2026-12-29  spécification 1.3 : point le plus haut du canal décodé
 *                               tel quel, sans seuil ni recherche de fréquence autour ;
 *                               image changée : pile jetée, sans seuil de niveau ; film :
 *                               phase de l'apex reprise à chaque seconde
 *              0.4  2026-12-29  spécification 1.4 : intégration de la 0.1 à partir du
 *                               sommet de la bosse
 *              0.5  2026-12-29  spécification 1.5 : centre calculé, plus aucune recherche de
 *                               fréquence ; début de la seconde trouvé en énergie
 *              0.6  2026-12-29  spécification 1.6 : à chaque seconde, le centre d'abord, puis
 *                               la lecture à ce centre, chaque symbole par rapport au précédent
 *              0.7  2026-12-29  spécification 1.7 : secondes additionnées en phase, case par
 *                               case ; écart de fréquence restant calculé sur la pile
 *              0.8  2026-12-30  spécification 1.8 : image fixe, centre figé dès l'image reçue ;
 *                               l'instant suit toujours l'horloge ; film inchangé
 *              0.9  2026-12-30  spécification 1.9 : la 320 n'est plus additionnée, chaque
 *                               seconde est lue seule, valeurs sur 4 bits, image fixe et film
 *              0.10 2026-12-30  spécification 1.10 : image fixe, mots justes de la 320 gardés
 *                               d'une seconde à l'autre ; film inchangé
 ******************************************************************************/
(function (racine) {
    'use strict';
    const enNode = typeof module !== 'undefined' && module.exports, VERSION = '0.10', K = enNode ? require('./nbtv_prcal.js') : racine.NBTVPRCAL, T = enNode ? require('./nbtv_ptx.js') : racine.NBTVPTX;
    const { F, inv, rac, fo, so, ar, rnd, sat, p2, sinE, cosE, atanE, tourE, TOUR, UX, ML } = K, FS = 200000, NSY = 1600, SPS = 125, ANNEAU = 10240, ETG = T.ETAGES, UN = 65536;       // UN : un échantillon, pour l'instant
    // ------------------------------------------------------------------ constantes
    // SEUIL : C/N de lecture dans 15 kHz ; KN : du niveau par symbole au C/N ; SE : décodage tenté ; SF : longueur de fenêtre
    const SEUIL = [-3, 2.5, 11.5, 21], KN = [-7.47, -0.6, 8.4, 16.5], FMAX = 60, lin = d => F(Math.pow(10, d / 10)), SE = SEUIL.map((s, i) => lin(s - KN[i] - (i ? 4 : 2.5))), SF = SEUIL.map((s, i) => lin(s - KN[i]));
    const HZ = f => Math.round(f * TOUR / FS), PASF = HZ(0.05), KJ = Math.round(p2(40) / (50 * SPS * PASF)), KJL = Math.round(p2(40) / (16 * SPS * PASF)), CN0 = lin(4.46), CN8 = lin(12.46);        // CN0, CN8 : apex à 0 et 8 dB de C/N
    const KP = ETG.map((e, i) => (i ? Math.round(e.fp * 65536 * 256 / 400) : 0));   // phase de sous-porteuse par échantillon
    const C02 = F(0.2), C03 = F(0.3), C11 = F(1.1), C095 = F(0.95), C003 = F(0.003), C035 = F(0.35), RAC2 = F(Math.SQRT2), PMIN = F(1e-4), MUX = F(0.999), MUN = F(1e-5), KB = F(0.02);
    // ------------------------------------------------------------------ ROM
    // filtre adapté de l'apex : 500 points symétriques, 2 047 = 1 ; tiré de la rampe de l'émetteur
    const C0 = (() => { const q = i => Math.PI / 2 * T.RAMPE[i] / 16384, S = i => (i < 375 ? Math.sin(q(i)) : i < 750 ? Math.cos(q(i - 375)) : 0); return Int32Array.from({ length: 500 }, (_, i) => Math.round(2047 * S(i) * S(i + 125) * S(i + 250))); })();
    const RC = [0, 1, 2].map(m => { let s = 0; for (let i = 0; i + 125 * m < 500; i++) { s += C0[i] * C0[i + 125 * m]; } return s; }), R1 = Math.round(4096 * RC[1] / RC[0]), R2 = Math.round(4096 * RC[2] / RC[0]), GP = 4096 + Math.round((R1 * R1 + R2 * R2) / 2048), DH = 11;
    const REP = ETG[0].repere, POS = ETG[0].pos, COS = T.COSINUS;
    // × (−j)^z
    const quart = (z, a, b) => (z === 0 ? [a, b] : z === 1 ? [b, -a] : z === 2 ? [-a, -b] : [-b, a]);
    // voie à 8 kHz de la recherche : passe-bas de 101 points, ± 3,9 kHz, 131 072 = 1
    const FD = (() => { const h = Float64Array.from({ length: 101 }, (_, i) => { const t = i - 50, fc = 3900 / FS, w = 0.42 + 0.5 * Math.cos(Math.PI * t / 51) + 0.08 * Math.cos(2 * Math.PI * t / 51); return (t ? Math.sin(2 * Math.PI * fc * t) / (Math.PI * t) : 2 * fc) * w; }), s = h.reduce((a, b) => a + b, 0); return Int32Array.from(h, v => Math.round(131072 * v / s)); })();
    // passe-bas de l'entrée, 400 → 200 kHz : 47 points, celui de nbtv_rfi (c_hd)
    const HD = (h => Int32Array.from(h.concat(h.slice(0, 23).reverse())))([0, 2, 13, 0, -62, -66, 106, 260, 0, -540, -462, 627, 1352, 0, -2316, -1851, 2388, 4999, 0, -8770, -7629, 11892, 39378, 52431]);

    // ================================================================== entrée
    // mots du CAN (12 bits) → × e^(−jπn/2), CIC d'ordre 4 par 107, passe-bas par 2 → entiers de 18 bits à 200 kHz
    const RCIC = 107, C26 = p2(26);
    class EntreeFI {
        constructor() { this.n = 0; this.m = 0; this.a = [0, 1].map(() => [0n, 0n, 0n, 0n]); this.d = [0, 1].map(() => [0n, 0n, 0n, 0n]); this.h = [0, 1].map(() => new Float64Array(47)); this.cic = null; }
        pousser(x) {
            const s = [[], []]; this.cic = [[], []]; for (let i = 0; i < x.length; i++) {
                const q = this.n & 3, v = BigInt(q === 0 || q === 3 ? x[i] : -x[i]), e = [q & 1 ? 0n : v, q & 1 ? v : 0n]; for (let c = 0; c < 2; c++) { const a = this.a[c]; a[0] += e[c]; a[1] += a[0]; a[2] += a[1]; a[3] += a[2]; for (let k = 0; k < 4; k++) { a[k] = BigInt.asIntN(40, a[k]); } }
                if (this.n++ % RCIC) { continue; }
                this.m++; for (let c = 0; c < 2; c++) { let y = this.a[c][3]; for (let k = 0; k < 4; k++) { const z = this.d[c][k]; this.d[c][k] = y; y = BigInt.asIntN(40, y - z); } const w = sat(ar(Number(y), 15), C26 / 2 - 1), h = this.h[c]; this.cic[c].push(w); h.copyWithin(1, 0); h[0] = w; if (this.m & 1) { let t = 0; for (let k = 0; k < 47; k++) { t += HD[k] * h[k]; } s[c].push(sat(ar(t, 22), 131071)); } }
            }
            return { x: Int32Array.from(s[0]), y: Int32Array.from(s[1]) };
        }
    }
    // 200 kHz → fréquence retirée, 10 bits, dans l'anneau ; niveau : puissance de 2, revue une fois par seconde
    class Entree {
        constructor() { this.r = new Int16Array(16384); this.i = new Int16Array(16384); this.n = 0; this.ph = 0; this.w = 0; this.d = -1; this.p = 0; this.np = 0; this.init = false; }
        pousser(x, y) { const j = this.n & 16383, c = cosE(this.ph), s = sinE(this.ph); this.r[j] = sat(ar(x * c + y * s, 17 + this.d), 511); this.i[j] = sat(ar(y * c - x * s, 17 + this.d), 511); this.p += x * x + y * y; this.np++; this.ph = (this.ph + this.w) | 0; this.n++; }
        // décalage voulu : valeur efficace par voie entre 91 et 181 ; hystérésis : changé seulement hors de 64 à 256 ; rend le changement
        regler() { if (!this.np) { return 0; } const m = fo(F(this.p), inv(2 * this.np)); this.p = this.np = 0; let d = 0; while (d < 9 && m * p2(-2 * d) > 32768) { d++; } while (m * p2(-2 * d) <= 8192 && d > -8) { d--; } const v = m * p2(-2 * this.d), o = this.d; if (this.init && v > 4096 && v < 65536) { return 0; } this.d = d; if (!this.init) { this.init = true; return 0; } return d - o; }
        lu(k) { if (k <= this.n - ANNEAU || k >= this.n) { throw new Error(`anneau : lecture ${k}, écriture ${this.n}`); } return k & 16383; }
    }

    // ================================================================== bosse
    // tout le canal de 15 kHz : 200 → 25 kHz, 1 024 points (24,4 Hz), un spectre tous les 512 points ; une tranche = 6 spectres (0,123 s), ramenée à une moyenne de 256
    const NT = 6, NB8 = 488, DB8 = 303, LB = 32, OUBLIB = Math.round(65536 * (NB8 - 1) / (NB8 + 1)), HZB = 200000 / 8192, PASB = 524288;      // NB8 : tranches en 60 s ; DB8 : ± 7,4 kHz ; PASB : une raie, 2^32 = 200 kHz
    const FB = (() => { const h = Float64Array.from({ length: 101 }, (_, i) => { const t = i - 50, fc = 11500 / FS, w = 0.42 + 0.5 * Math.cos(Math.PI * t / 51) + 0.08 * Math.cos(2 * Math.PI * t / 51); return (t ? Math.sin(2 * Math.PI * fc * t) / (Math.PI * t) : 2 * fc) * w; }), s = h.reduce((a, b) => a + b, 0); return Int32Array.from(h, v => Math.round(131072 * v / s)); })(), HANN = Int32Array.from({ length: 1024 }, (_, i) => Math.round(65535 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / 1024))));
    // pente du filtre rattrapée, raie par raie, 4 096 = 1
    const GB = Int32Array.from({ length: 2 * DB8 + 1 }, (_, k) => { let x = 0; for (let n = 0; n < 101; n++) { x += FB[n] / 131072 * Math.cos(2 * Math.PI * (k - DB8) * HZB * (n - 50) / FS); } return Math.round(4096 / (x * x)); });
    // forme de la bosse : spectre de l'impulsion de l'apex, somme 4 096
    const FO = (() => { const p = Float64Array.from({ length: 2 * LB + 1 }, (_, j) => { let x = 0, y = 0; for (let n = 0; n < 500; n++) { const a = 2 * Math.PI * (j - LB) * HZB * n / FS; x += C0[n] * Math.cos(a); y += C0[n] * Math.sin(a); } return x * x + y * y; }), s = p.reduce((a, b) => a + b, 0); return Int32Array.from(p, v => Math.round(4096 * v / s)); })();
    function fftB(re, im) {                       // croissance retirée étage par étage ; rend l'exposant
        let e = 0, m = 0; for (let i = 1, j = 0; i < 1024; i++) { let k = 512; for (; j & k; k >>= 1) { j ^= k; } j ^= k; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let i = 0; i < 1024; i++) { m = Math.max(m, Math.abs(re[i]), Math.abs(im[i])); }
        for (let d = 1; d < 1024; d <<= 1) { const s = m < 54161 ? 0 : m < 108322 ? 1 : 2, pas = 2048 / d; m = 0; e += s; for (let k = 0; k < d; k++) { const c = K.SIN[(k * pas + 1024) & 4095], q = -K.SIN[k * pas]; for (let i = k; i < 1024; i += 2 * d) { const j = i + d, x = re[j] * c - im[j] * q, y = re[j] * q + im[j] * c, a = re[i] * 131072, b = im[i] * 131072; re[i] = ar(a + x, 17 + s); im[i] = ar(b + y, 17 + s); re[j] = ar(a - x, 17 + s); im[j] = ar(b - y, 17 + s); m = Math.max(m, Math.abs(re[i]), Math.abs(im[i]), Math.abs(re[j]), Math.abs(im[j])); } } } return e;
    }
    class Bosse {
        constructor() { this.r = new Int16Array(128); this.i = new Int16Array(128); this.n = 0; this.x = new Int32Array(1024); this.y = new Int32Array(1024); this.m = 0; this.P = new Float64Array(2 * DB8 + 1); this.np = 0; this.S = new Int32Array(2 * DB8 + 1); this.nt = 0; this.c = 0; this.centre = 0; }
        get duree() { return this.nt * NT * 512 / 25000; }
        // x, y : 18 bits à 200 kHz ; d : décalage de niveau ; rend true à chaque tranche
        pousser(x, y, d) {
            const j = this.n++ & 127; this.r[j] = sat(ar(x, d), 511); this.i[j] = sat(ar(y, d), 511); if (this.n < 101 || this.n & 7) { return false; }
            let a = 0, b = 0; for (let k = 0; k < 101; k++) { const q = (this.n - 101 + k) & 127; a += FB[k] * this.r[q]; b += FB[k] * this.i[q]; } const q = this.m++ & 1023; this.x[q] = ar(a, 13); this.y[q] = ar(b, 13); if (this.m < 1024 || this.m & 511) { return false; }
            const u = new Float64Array(1024), v = new Float64Array(1024); for (let k = 0; k < 1024; k++) { const o = (this.m + k) & 1023; u[k] = ar(this.x[o] * HANN[k], 16); v[k] = ar(this.y[o] * HANN[k], 16); } const e = fftB(u, v); for (let k = -DB8; k <= DB8; k++) { const o = k & 1023; this.P[k + DB8] = so(this.P[k + DB8], F(u[o] * u[o] + v[o] * v[o]) * p2(2 * e)); }
            if (++this.np < NT) { return false; } this.np = 0; this.tranche(); return true;
        }
        tranche() {
            let s = 0; for (let k = 0; k < this.P.length; k++) { this.P[k] = fo(this.P[k], GB[k]); s = so(s, this.P[k]); } const n = 2 * DB8 + 1, g = s ? fo(256 * n, inv(s)) : 0, l = this.nt >= NB8 ? OUBLIB : 65536; this.nt = Math.min(NB8, this.nt + 1); for (let k = 0; k < n; k++) { this.S[k] = ar(this.S[k] * l, 16) + rnd(fo(this.P[k], g)); } this.P.fill(0);
            // le point le plus haut, où qu'il soit, sans seuil ; chaque point = 1,6 kHz pesé par la forme de l'apex
            let mx = -1, c = 0; for (let k = LB; k < n - LB; k++) { let a = 0; for (let j = -LB; j <= LB; j++) { a += FO[j + LB] * this.S[k + j]; } if (a > mx) { mx = a; c = k - DB8; } } this.c = c;
            // fréquencemètre : somme des produits z(n)·conj(z(n − 1)) du signal ramené au sommet et filtré à ± 781 Hz, un point toutes les 0,64 ms ; c'est la somme des raies tournées de 1/64 de tour l'une après l'autre.
            // Sur 64 raies, un plancher de bruit plat s'annule exactement. Centre = sommet + angle ÷ (2π·T), T = 128 échantillons
            let x = 0, y = 0; for (let j = -LB; j < LB; j++) { const v = this.S[c + DB8 + j]; x += v * K.SIN[(64 * j + 1024) & 4095]; y += v * K.SIN[(64 * j) & 4095]; } this.centre = c * PASB + ar(atanE(y, x), 7);
        }
    }

    // ================================================================== recherche
    // début de la seconde : énergie des 24 groupes de 4 symboles connus, repliée sur 1 s au centre calculé, additionnée sur 60 s ; aucune phase d'un groupe à l'autre, le Doppler ne la détruit pas
    const NI = 8000, C8 = Int32Array.from({ length: 20 }, (_, i) => C0[25 * i + 12]), OUBLI = Math.round(65536 * (FMAX - 1) / (FMAX + 1)), INI = inv(NI - 15);       // OUBLI : fenêtre de 60 s
    // seuil : somme de 24·n énergies de bruit dépassée avec la probabilité e^−20, dans l'unité de E (16 = la moyenne d'une seconde, retirée)
    const SUR = Int32Array.from({ length: FMAX + 1 }, (_, n) => { if (!n) { return 511; } const N = 24 * n; let g = 0, a = N, b = 4 * N + 200; for (let i = 2; i < N; i++) { g += Math.log(i); } for (let q = 0; q < 60; q++) { const s = (a + b) / 2; let t = 1, u = 1; for (let i = N - 1; i > 0; i--) { t *= i / s; u += t; } if (s - (N - 1) * Math.log(s) + g - Math.log(u) < 20) { a = s; } else { b = s; } } return Math.round(16 * (a / 24 - n)); });
    const nbits = x => { let n = 0; while (x >= p2(n)) { n++; } return n; };
    class Recherche {
        // mémoire : signal à 8 kHz 2 x 10 bits, énergies additionnées E 10 bits
        constructor(e) { this.e = e; this.base = e.n + 38; this.x = new Int32Array(2 * NI); this.y = new Int32Array(2 * NI); this.m = 0; this.E = new Int32Array(NI); this.ne = 0; this.sur = false; }
        // un point à 8 kHz tous les 25 échantillons ; centre : fréquence calculée ; rend { t0, w, k, u, v } quand le début de la seconde est sûr
        avancer(centre) {
            const e = this.e; while (e.n > this.base + 25 * this.m + 64) { const o = this.base + 25 * this.m - 38; let a = 0, b = 0; for (let i = 0; i < 101; i++) { const j = (o + i) & 16383; a += FD[i] * e.r[j]; b += FD[i] * e.i[j]; } const j = this.m % (2 * NI); this.x[j] = sat(ar(a, 16), 511); this.y[j] = sat(ar(b, 16), 511); this.m++; if (this.m >= 2 * NI && !(this.m % NI)) { return this.seconde((centre - e.w) | 0); } }
            return null;
        }
        // G : énergie de chaque instant, à la fréquence w ; rend l'inverse de la moyenne
        plier(w, G, u, v) {
            const o = this.m, n = 2 * NI, a = new Int32Array(n), b = new Int32Array(n), w8 = Math.imul(w, 25); for (let k = 0; k < n; k++) { const j = (o + k) % n, ph = Math.imul(w8, k), c = cosE(ph), s = sinE(ph), x = this.x[j], y = this.y[j]; a[k] = ar(x * c + y * s, 17); b[k] = ar(y * c - x * s, 17); }
            for (let k = 0; k < n - 20; k++) { let p = 0, q = 0; for (let i = 0; i < 20; i++) { p += C8[i] * a[k + i]; q += C8[i] * b[k + i]; } u[k] = ar(p, 12); v[k] = ar(q, 12); }
            let pu = 0; for (let k = 0; k < n; k++) { pu += this.x[k] ** 2 + this.y[k] ** 2; } const z = Math.max(0, nbits(pu) - 18); for (const p of POS) { const d0 = REP[p], d1 = REP[p + 1], d2 = REP[p + 2], d3 = REP[p + 3], o = 5 * p; for (let k = 0; k < NI - 15; k++) { const m = k + o, s = d0 * u[m] + d1 * v[m + 5] - d2 * u[m + 10] - d3 * v[m + 15], t = d0 * v[m] - d1 * u[m + 5] - d2 * v[m + 10] + d3 * u[m + 15]; G[k] = Math.min(1048575, G[k] + ar(s * s + t * t, z)); } }
            let s = 0; for (let k = 0; k < NI - 15; k++) { s += G[k]; } return inv(fo(F(s || 1), INI));
        }
        seconde(w) {
            const G = new Float64Array(NI), u = new Int32Array(2 * NI), v = new Int32Array(2 * NI), E = this.E, s = this.plier(w, G, u, v), l = this.ne >= FMAX ? OUBLI : 65536; this.ne = Math.min(FMAX, this.ne + 1); let mx = -512, k0 = 0; for (let k = 0; k < NI - 15; k++) { E[k] = sat(ar(E[k] * l, 16) + rnd(16 * fo(F(G[k]), s)) - 16, 511); if (E[k] > mx) { mx = E[k]; k0 = k; } }
            this.sur = mx >= SUR[this.ne]; return this.sur ? { t0: this.base + 25 * (this.m - 2 * NI + k0), w, k: k0, u, v } : null;
        }
    }

    // ================================================================== pile de l'apex, tant qu'il n'est pas lu
    // 1 600 cases ; chaque seconde est tournée de son angle par rapport à la pile, puis additionnée
    const UP = 256, IN = inv(NSY), IREP = inv(96), EV = so(1, F(2 * R1 * R1 / 16777216)), LAGS = [2, 4, 8, 16, 32, 64, 128, 256, 512];      // UP : valeur efficace d'une seconde dans la pile ; EV : énergie d'un symbole, voisins compris
    class Pile {
        constructor() { this.x = new Int32Array(NSY); this.y = new Int32Array(NSY); this.n = 0; this.k = 0; this.w = 0; this.niv = 0; }
        // rotation par symbole (2^32 = un tour), calculée : le carré efface les données (± 1) ; l'angle entre symboles distants de 2 donne l'écart à ± 200 Hz, puis chaque distance double lève le doute de la suivante
        rotation(x, y) {
            let m = 1; for (let k = 0; k < NSY; k++) { m = Math.max(m, Math.abs(x[k]), Math.abs(y[k])); } let e = 0; while (2 * m * m * p2(-e) >= 131072) { e++; } const a = new Int32Array(NSY), b = new Int32Array(NSY); for (let k = 0; k < NSY; k++) { a[k] = ar(x[k] * x[k] - y[k] * y[k], e); b[k] = ar(2 * x[k] * y[k], e); }
            let d = 0; for (const l of LAGS) { let p = 0, q = 0; for (let k = l; k < NSY; k++) { p += a[k] * a[k - l] + b[k] * b[k - l]; q += b[k] * a[k - l] - a[k] * b[k - l]; } d += tourE(atanE(q, p) - 2 * l * d) / (2 * l); } return d;
        }
        // rotation retirée, puis amplitude, angle et bruit d'après les 96 symboles connus
        mesurer(x, y) {
            const d = this.rotation(x, y), u = new Int32Array(NSY), v = new Int32Array(NSY); let p = 0, q = 0, t = 0; for (let k = 0; k < NSY; k++) { const h = tourE(rnd(d * k)) | 0, c = cosE(h), s = sinE(h); u[k] = ar(x[k] * c + y[k] * s, 17); v[k] = ar(y[k] * c - x[k] * s, 17); p += REP[k] * u[k]; q += REP[k] * v[k]; t += u[k] * u[k] + v[k] * v[k]; }
            const A = fo(rac(so(fo(F(p), F(p)), fo(F(q), F(q)))), IREP), tm = fo(F(t), IN), s = Math.max(1, fo(0.5, so(tm, -fo(fo(A, A), EV))), fo(tm, 0.015625)); return { d, u, v, ang: atanE(q, p), A, s, tm };      // s : bruit par voie
        }
        // une seconde, déjà au centre calculé ; f : ce centre ; le mouvement connu du centre est retiré
        ajouter(c, f) {
            const { u, v } = c, x = new Int32Array(NSY), y = new Int32Array(NSY), dk = Math.abs(c.k - this.k); if (this.n && Math.min(dk, NI - dk) > 3) { this.n = 0; } if (!this.n) { this.w = f; } this.k = c.k;
            const pas = Math.imul((f - this.w) | 0, SPS); let pu = 0; for (let k = 0; k < NSY; k++) { const m = c.k + 5 * k; pu += u[m] * u[m] + v[m] * v[m]; } const g = fo(UP, inv(rac(fo(F(pu || 1), IN))));
            for (let k = 0; k < NSY; k++) { const m = c.k + 5 * k, [p, q] = quart(k & 3, u[m], v[m]), h = Math.imul(pas, k), co = cosE(h), si = sinE(h), a = sat(rnd(fo(F(p), g)), 32767), b = sat(rnd(fo(F(q), g)), 32767); x[k] = ar(a * co - b * si, 17); y[k] = ar(b * co + a * si, 17); }
            if (this.n && this.change(x, y)) { this.n = 0; this.w = f; for (let k = 0; k < NSY; k++) { const h = Math.imul(pas, k), co = cosE(h), si = sinE(h), a = x[k], b = y[k]; x[k] = ar(a * co + b * si, 17); y[k] = ar(b * co - a * si, 17); } } if (!this.n) { this.x.fill(0); this.y.fill(0); }
            let p = 0, q = 0; for (let k = 0; k < NSY; k++) { p += x[k] * this.x[k] + y[k] * this.y[k]; q += y[k] * this.x[k] - x[k] * this.y[k]; } const h = atanE(q, p) | 0, co = cosE(h), si = sinE(h);
            for (let k = 0; k < NSY; k++) { this.x[k] = sat(this.x[k] + ar(x[k] * co + y[k] * si, 17), 131071); this.y[k] = sat(this.y[k] + ar(y[k] * co - x[k] * si, 17), 131071); } this.n++;
        }
        // image changée : la seconde ne ressemble plus à la pile, alors que les symboles connus de l'une et de l'autre sont francs (même règle que Somme.accord)
        change(x, y) {
            const S = this.mesurer(this.x, this.y), X = this.mesurer(x, y), franc = m => fo(96, fo(m.A, m.A)) > fo(36, m.s); if (!franc(S) || !franc(X)) { return false; }
            let p = 0, q = 0, n = 0; for (let k = 0; k < NSY; k++) { if (!REP[k]) { p += x[k] * this.x[k] + y[k] * this.y[k]; q += y[k] * this.x[k] - x[k] * this.y[k]; n++; } } const t = rac(so(fo(F(p), F(p)), fo(F(q), F(q)))), at = fo(fo(fo(X.A, S.A), EV), n); return fo(at, at) > fo(25, fo(fo(n / 2, X.tm), S.tm)) && t < fo(C035, at);
        }
        // lecture de la pile : rend { info, w } si l'apex se décode et s'accorde avec elle ; w : fréquence exacte
        lire() {
            const { d, u, v, ang, A, s } = this.mesurer(this.x, this.y), c = cosE(ang), i = sinE(ang), x = u.map((a, k) => ar(a * c + v[k] * i, 17)); this.niv = fo(fo(A, A), inv(s)); if (!A) { return null; }
            const g = fo(16, fo(A, inv(s))), L = new Int32Array(ETG[0].m); let j = 0; for (let k = 0; k < NSY; k++) { if (!REP[k]) { L[j++] = sat(rnd(fo(g, x[k])), ML); } } const r = K.decoder(0, L); if (!r.ok) { return null; }
            const z = new Somme(0).connus(r.info); let t = 0; for (let k = 0; k < NSY; k++) { if (!REP[k]) { t += z[k] * x[k]; } } if (!(t > fo(0.6, fo(A, NSY - 96)))) { return null; } return { info: r.info, w: (this.w + rnd(d / SPS)) | 0 };
        }
    }

    // ================================================================== sommes
    // valeur rangée : bruit de 1/4 de la pleine échelle par composante ; V, P : un couple par bloc de 20 ms
    class Somme {
        constructor(i) { const e = ETG[i], n = (i ? 2 : 1) * e.ns; this.i = i; this.e = e; this.nb = n / 50; this.S = new Int16Array(n); this.V = new Float64Array(50); this.P = new Float64Array(50); this.ref = null; this.t = new K.Tirage(0x1234567 + i); this.cap = 0; this.N = 0; this.INB = inv(this.nb);
            this.rep = new Int8Array(n); this.nr = i ? 2 * e.ns / e.pas : 96; for (let k = 0; k < e.ns; k++) { if (!i) { this.rep[k] = REP[k]; } else if (k % e.pas === e.pas / 2) { const r = (k - e.pas / 2) / e.pas; this.rep[2 * k] = e.repI[r] ? -1 : 1; this.rep[2 * k + 1] = e.repQ[r] ? -1 : 1; } } this.INR = inv(this.nr); this.format(false); this.vider(); }
        // 10 bits, 8 pour la 192 ; lue seule (film, ou 320) 5 ou 4 ; q : valeur rangée pour un bruit de variance 1
        format(film) { this.film = film; this.seule = film || this.i === 3; const b = this.i > 1 ? (this.seule ? 4 : 8) : film ? 5 : 10; this.max = (1 << (b - 1)) - 1; this.q = 1 << (b - 3); }
        vider() { this.V.fill(0); this.P.fill(0); this.ref = null; this.c1 = this.c2 = this.N = 0; this.l = 1; this.ac = [0, 0, 0, 0, 0, 0]; }
        // début de seconde : oubli de la fenêtre ; lue seule : rien n'est gardé
        ouvrir(f) { if (f.film !== this.film) { this.format(f.film); this.vider(); } if (f.vide[this.i]) { this.vider(); } this.ref = f.connus[this.i]; if (this.seule) { this.V.fill(0); this.P.fill(0); this.c1 = this.c2 = 0; } const n = this.N || this.cap; this.l = n && so(this.duree, 1) > n ? fo(so(n, -1), inv(so(n, 1))) : 1; this.c1 = so(fo(this.l, this.c1), 1); this.c2 = so(fo(fo(this.l, this.l), this.c2), 1); this.ac = this.ac.map(v => v / 2); }
        get duree() { return this.c2 ? fo(fo(this.c1, this.c1), inv(this.c2)) : 0; }
        // vraisemblance (1/8) d'une valeur rangée
        gain(b) { return this.V[b] ? fo(this.P[b], inv(rac(this.V[b]))) * 16 / this.q : 0; }
        // accord de la seconde en cours avec les symboles connus, ou avec la somme, jugé d'après les repères de l'une et de l'autre ; x sur 10 bits ; rend true si l'image a changé
        accord(b, x) {
            const A = this.ac, n = this.nb, o = b * n; let q = 0, tp = 0, tz = 0, np = 0, td = 0, vd = 0; for (let j = 0; j < n; j++) { const y = x[j], r = this.rep[o + j]; q += y * y; if (r) { tp += y * r; tz += r * this.S[o + j]; np++; } else { const z = this.ref ? this.ref[o + j] * this.q : this.S[o + j]; td += y * z; vd += y * y * z * z; } }
            if (q) { const e = inv(rac(fo(F(q), this.INB))), u = e / this.q; A[0] = so(A[0], fo(tp, e)); A[1] = so(A[1], np); A[2] = so(A[2], fo(F(td), u)); A[3] = so(A[3], fo(F(vd), fo(u, u))); A[4] = so(A[4], this.ref ? np : F(tz) / this.q); A[5] = so(A[5], n - np); }
            if (!(A[0] > 0 && fo(A[0], A[0]) > fo(36, A[1]) && A[4] > 0 && fo(A[4], A[4]) > fo(36, A[1]))) { return false; } const i1 = inv(A[1]), at = fo(fo(fo(A[0], i1), fo(A[4], i1)), A[5]), a2 = fo(at, at); if (!(a2 > fo(25, A[3]))) { return false; } if (A[2] < fo(C035, at)) { return true; } if (a2 > 64 * A[3]) { A.fill(0); } return false;
        }
        // un bloc : x : 18 bits, c : échelle (x·c = w·symbole + bruit de variance w), w : niveau attendu ; xa : valeurs de l'accord, 10 bits
        bloc(b, x, c, w, xa) {
            const n = this.nb, o = b * n, change = !this.seule && (this.V[b] > 0 || !!this.ref) && this.accord(b, xa); if (change) { this.vider(); this.c1 = this.c2 = 1; }
            const l = this.l, Va = this.V[b], Vn = so(fo(fo(l, l), Va), w); if (!Vn) { return change; } const ir = inv(rac(Vn)), al = rnd(fo(fo(l, rac(Va)), ir) * 65536), be = fo(fo(c, this.q), ir) * 256;
            for (let j = 0; j < n; j++) { this.S[o + j] = sat(Math.floor((ar(al * this.S[o + j], 8) + sat(rnd(be * x[j]), 524287) + (this.seule ? 128 : this.t.pas())) / 256), this.max); }
            this.V[b] = Vn; this.P[b] = so(fo(l, this.P[b]), w); return change;
        }
        // puissance utile par symbole rapportée au bruit, mesurée sur les repères
        niveau() { let s = 0; for (let k = 0; k < this.rep.length; k++) { s += this.rep[k] * this.S[k]; } const a = fo(Math.max(0, s), this.INR) / this.q; return Math.max(PMIN, so(fo(a, a), -this.INR)); }
        // vraisemblances des bits émis, sans les repères
        lire() { const o = new Int32Array(this.e.m), n = this.nb; let j = 0; for (let b = 0; b < 50; b++) { const g = this.gain(b); for (let k = b * n; k < (b + 1) * n; k++) { if (!this.rep[k]) { o[j++] = sat(rnd(g * this.S[k]), ML); } } } return o; }
        // symboles des bits recodés, repères compris, ± 1
        connus(info) { const o = Int8Array.from(this.rep), bits = T.coder(this.e, info).emis; let j = 0; for (let k = 0; k < o.length; k++) { if (!o[k]) { o[k] = bits[j++] ? -1 : 1; } } return o; }
        // les données lues doivent s'accorder avec la somme à 60 % au moins de l'accord des repères
        credible(info) { const d = this.connus(info); let p = 0, x = 0; for (let k = 0; k < d.length; k++) { if (this.rep[k]) { p += d[k] * this.S[k]; } else { x += d[k] * this.S[k]; } } return 5 * x * this.nr > 3 * p * (d.length - this.nr); }
        // longueur de la fenêtre après une lecture ; niv : niveau de la somme lue
        glisser(lue, niv, duree) { if (!lue || this.seule) { this.N = lue ? 1 : 0; return; } const d = fo(C11, duree); this.N = Math.max(1, this.N ? so(this.N, fo(C02, so(fo(d, fo(SF[this.i], inv(niv))), -this.N))) : d); if (this.cap) { this.N = Math.min(this.N, this.cap); } }
    }


    // ================================================================== apex
    const DM = [3, 5, 8, 11], RET = 8, MH = 255;       // quatre durées de moyenne : 8, 32, 256, 2 048 symboles ; RET : symboles entre la mesure et la décision
    class Apex {
        constructor(rx) { const t = () => new Int32Array(256); this.rx = rx; this.u = [0, 1, 2].map(() => [t(), t()]); this.st = t(); this.lp = t(); this.d = new Int8Array(256).fill(1); this.hr = t(); this.hi = t(); this.hm = t(); this.rep = new Int8Array(256); this.N = DM.map(() => [0, 0]); this.D = [0, 0, 0, 0]; this.J = [0, 0, 0, 0]; this.R = [0, 0, 0]; this.pu = 0; this.nu = 0; this.sig = 1; this.br = 0; this.nb = 0; this.zs = 0; this.h2 = 0; this.id = 3; this.K = 0; this.y = new Float64Array(32); this.yr = new Float64Array(32); this.w32 = 0; this.remettre(); }
        // mesures de la seconde : instant tm, fréquence q, repères g
        remettre() { this.tm = [0, 0, 0]; this.tz = [[0, 0], [0, 0], [0, 0]]; this.q = Array.from({ length: 32 }, () => [0, 0, 0]); this.g = [0, 0, 0, 0, 0]; this.hh = 0; this.nh = 0; this.wr = [0, 0]; }
        niveauDe(d) { for (const n of this.N.concat([this.R])) { n[0] = ar(n[0], d); n[1] = ar(n[1], d); } this.pu *= p2(-2 * d); for (const v of ['sig', 'br', 'zs']) { this[v] *= p2(-2 * d); } this.J = this.J.map(v => ar(v, 2 * d)); }
        // film : canal de l'apex repris de zéro à chaque seconde
        oublier() { this.N.forEach(n => n.fill(0)); this.D.fill(0); this.J.fill(0); this.R.fill(0); this.id = 3; this.nb = 0; this.zs = 0; }
        // symboles connus devenus faux : le canal repart des repères seuls
        repartir() { const [x, y, d] = this.R; this.N.forEach(n => { n[0] = x; n[1] = y; }); this.D.fill(d); this.J.fill(0); }
        // avance de 30 échantillons, juste, retard de 30 ; quart de tour par symbole retiré
        filtre(t, m, j) { const { r, i } = this.rx.ent; this.rx.ent.lu(t - 30); this.rx.ent.lu(t + 529); for (let v = 0; v < 3; v++) { const o = t + 30 * (v - 1); let a = 0, b = 0; for (let n = 0; n < 500; n++) { const p = (o + n) & 16383, c = C0[n]; a += c * r[p]; b += c * i[p]; } [this.u[v][0][j], this.u[v][1][j]] = quart(m & 3, ar(a, DH), ar(b, DH)); } }
        estime(n, d) { const s = d ? inv(F(Math.max(d, 2 * UX))) : 0; return [rnd(fo(F(n[0]), s)), rnd(fo(F(n[1]), s))]; }
        // symbole k de la trame f : filtre, décision provisoire, canal ; puis décision du symbole k − 8 et retrait de sa phase ; fp : trame d'avant
        symbole(f, k, fp) {
            const K0 = this.K, j = K0 & MH; if (f.film && k === RET) { this.oublier(); } this.filtre(f.t0 + SPS * k, k, j); const ur = this.u[1][0][j], ui = this.u[1][1][j], S = this.rx.sommes[0], cu = f.connu; this.nu = Math.min(this.nu + 1, 1024); this.pu = so(this.pu, fo(so(F(ur * ur + ui * ui), -this.pu), inv(this.nu)));
            let [hr, hi] = this.estime(this.N[this.id], this.D[this.id]); const seul = f.film || S.c1 < 4, franc = hr * hr + hi * hi > fo(seul ? 0.5 : 2.5, this.sig), p = cu ? cu[k] * ML : REP[k] ? REP[k] * ML : seul || franc ? 0 : sat(rnd(S.gain(k >> 5) * S.S[k]), ML);
            this.lp[j] = p; this.rep[j] = REP[k]; this.st[j] = cu ? UX * cu[k] : REP[k] ? UX * REP[k] : K.thE(franc ? sat(rnd(32 * fo(F(hr * ur + hi * ui), inv(this.sig))), ML) : p);
            if (this.nu > 2) { this.canal(K0 - 2); }
            [hr, hi] = this.estime(this.N[this.id], this.D[this.id]); const m = K0 - RET; if (m >= 0) { const g = m & MH; this.hr[g] = hr; this.hi[g] = hi; this.hm[g] = Math.max(1, rnd(rac(F(hr * hr + hi * hi)))); this.decider(k >= RET ? f : fp, (k - RET + NSY) % NSY, g, hr, hi); } this.K++;
        }
        // symboles voisins : ils tombent en quadrature (R1) et en phase (R2)
        voisins(g) { const s = this.st; return [R1 * (s[(g + 1) & MH] - s[(g - 1) & MH]), -R2 * (s[(g + 2) & MH] + s[(g - 2) & MH])]; }
        // moyennes : N ← N − N/2^m + a·s, D de même ; choix de la durée qui annonce le mieux le symbole ; bruit
        canal(m) {
            const g = m & MH, s = this.st[g], [a, b] = this.voisins(g), [hr, hi] = this.estime(this.N[this.id], this.D[this.id]), x = this.u[1][0][g] - ar(hr * b - hi * a, 24), y = this.u[1][1][g] - ar(hr * a + hi * b, 24), q = ar(s * s, 12), xr = x * s, xi = y * s; let mx = null;
            for (let i = 0; i < 4; i++) { if (this.D[i]) { const [p, r] = this.estime(this.N[i], this.D[i]); this.J[i] += -ar(this.J[i], 9) + ar(2 * (p * xr + r * xi) - (p * p + r * r) * q, 12); } if (mx === null || this.J[i] > mx) { mx = this.J[i]; } }
            for (let i = 0; i < 4; i++) { const n = this.N[i]; n[0] += xr - ar(n[0], DM[i]); n[1] += xi - ar(n[1], DM[i]); this.D[i] += q - ar(this.D[i], DM[i]); }
            const c = this.R, e = this.rep[g] ? 1 : 0; c[0] += e * xr - ar(c[0], 10); c[1] += e * xi - ar(c[1], 10); c[2] += e * q - ar(c[2], 10);
            const lim = mx - ar(Math.abs(mx), 7) - rnd(12 * this.sig); let i = 3; while (i && this.J[i] < lim) { i--; } this.id = i; const [p, r] = this.estime(this.N[i], this.D[i]);
            // bruit : |x − ĥ·s|², corrigé des symboles encore douteux et de leurs voisins (GP)
            this.nb = Math.min(this.nb + 1, 512); const h0 = Math.max(0, hr * hr + hi * hi - rnd(this.zs)); this.br = so(this.br, fo(so(F(x * x + y * y - ar(2 * (hr * xr + hi * xi), 12) + ar(h0 * (ar((4096 + GP) * q, 12) - GP), 12)), -this.br), inv(this.nb)));
            this.sig = Math.max(this.br, this.pu / 128, 1); this.zs = fo(this.sig, inv(F(Math.max(2, 2 * this.D[i] / UX)))); this.h2 = Math.max(0, p * p + r * r - rnd(this.zs));
        }
        decider(f, k, g, hr, hi) {
            const S = f.s[0], [, b] = this.voisins(g), U = this.u, vr = U[1][0][g], vi = U[1][1][g], y = hr * (vr - ar(hr * b, 24)) + hi * (vi - ar(hi * b, 24)), cu = f.connu, [ra, rb] = this.estime(this.R, this.R[2]); this.y[k & 31] = y; this.yr[k & 31] = ra * vr + rb * vi; this.w32 = (k & 31 ? this.w32 : 0) + this.h2;
            const is = inv(this.sig), l = this.lp[g] + rnd(32 * fo(F(y), is)), d = this.d[g] = cu ? cu[k] : REP[k] || (l < 0 ? -1 : 1); if (!cu && !REP[k]) { this.st[g] = K.thE(sat(l, ML)); }
            const s = this.st[g]; U.forEach(([a, c], v) => { const z = this.tz[v]; z[0] += ar(s * (a[g] * hr + c[g] * hi), 12); z[1] += ar(s * (c[g] * hr - a[g] * hi), 12); if (this.nh % 100 === 99) { const x = F(z[0]), w = F(z[1]); this.tm[v] = so(this.tm[v], rac(so(fo(x, x), fo(w, w)))); z[0] = z[1] = 0; } }); this.nh++; this.hh += this.h2; if (this.nh > 16) { const o = (g - 16) & MH, p = this.hr[o], q = this.hi[o]; this.wr[0] += hr * p + hi * q; this.wr[1] += hi * p - hr * q; }
            const q = this.q[(k / 50) | 0]; q[0] += ar(s * vr, 12); q[1] += ar(s * vi, 12); q[2] += ar(s * s, 12);
            if (REP[k]) { const G = this.g; G[0] += d * vr; G[1] += d * vi; if (!REP[k + 1] || POS.includes(k + 1)) { G[2] += G[0]; G[3] += G[1]; G[4] += G[0] * G[0] + G[1] * G[1]; G[0] = G[1] = 0; } }
            if (this.rx.aff) { this.rx.aff.symbole(this.rx, f, k, hr, hi, this.sig); }
            this.retirer(f, k, g);
            if ((k & 31) === 31) { const X = K.cadrer(this.y), A = K.cadrer(this.yr); if (S.bloc(k >> 5, X.x, 2 * is * p2(X.e), fo(2 * fo(F(this.w32), is), 0.03125), A.x.map(v => sat(ar(v, 8), 511)))) { this.rx.change(0, f); } }
            if (k === NSY - 1) { f.fini(0); f.suiv.ouvrir(0); }
        }
        // phase de l'apex sur 125 échantillons, d'après les quatre derniers signes ; retirée dans l'anneau
        retirer(f, k, g) {
            const e = this.rx.ent, d = [0, 1, 2, 3].map(i => this.d[(g - i) & MH]), a = d[0] * d[1], b = d[1] * d[2], c = d[2] * d[3], q = (k + 1 + (d[3] < 0 ? 2 : 0)) & 3, t = f.t0 + SPS * k; e.lu(t);
            for (let i = 0; i < 125; i++) { const p = (16384 * q + a * T.RAMPE[i] + b * T.RAMPE[125 + i] + c * T.RAMPE[250 + i]) << 16, x = cosE(p), y = sinE(p), n = (t + i) & 16383, u = e.r[n], v = e.i[n]; e.r[n] = sat(ar(u * x + v * y, 17), 511); e.i[n] = sat(ar(v * x - u * y, 17), 511); } this.rx.fait = t + 125;
        }
    }

    // ================================================================== socle et côtés
    // NL : retards suivis, le premier à L0 ; A0 : premier coefficient ; DB : oubli 2^−DB par bloc ; DV : décalage du filtre ; GU : canal, 2^GU = 1
    const NL = [0, 5, 6, 9], L0 = -2, A0 = -3, DB = [1, 3, 6, 9], DV = [0, 24, 20, 17], GU = 14, UG = p2(GU), PAD = 32;
    class Etage {
        constructor(rx, i) { const e = ETG[i], n = e.ns + 2 * PAD; this.rx = rx; this.i = i; this.e = e; this.nl = NL[i]; this.na = this.nl + 3; this.nb = e.ns / 50; this.INB = inv(this.nb); this.g = [0, 1].map(() => new Int32Array(2 * this.nl)); this.V = [0, 1].map(() => [new Int32Array(n), new Int32Array(n)]); this.h = new Int32Array(n); this.st = new Int32Array(2 * n); this.d = new Int8Array(2 * n); this.W = 0; this.cal = [0, 0, 0, 0]; this.Z = [0, 0, 0, 0, 0]; this.Pv = [0, 0]; this.R = null; this.H2 = 0; this.nP = 0; this.f = null; }
        niveauDe(d) { const x = p2(-2 * d); this.Pv = this.Pv.map(v => v * x); this.R = this.R && this.R.map(v => v * x); this.W *= x; this.H2 *= x; }
        // les 32 derniers symboles de la trame d'avant sont gardés
        ouvrir(f) { const n = this.e.ns; for (let k = 0; k < 2 * PAD; k++) { this.st[k] = this.f0 ? this.st[k + 2 * n] : 0; this.d[k] = this.f0 ? this.d[k + 2 * n] : 1; } this.f0 = this.f = f; if (f.film) { this.g.forEach(g => g.fill(0)); this.W = 0; this.cal.fill(0); this.R = null; this.nP = 0; } else if (f.fixe && !this.ega) { this.W /= 64; } this.ega = f.fixe; this.k = A0; this.b = 0; f.ouvrir(this.i); }
        // filtres des deux moitiés, une seule lecture ; canal de l'apex redressé, reste d'instant compris
        filtrer(k) {
            const f = this.f, e = this.e, D = 12 * e.sps, n0 = k * e.sps, { r, i } = this.rx.ent, t = f.t0 + n0; this.rx.ent.lu(t - D); this.rx.ent.lu(t + D); let cr = 0, ci = 0, sr = 0, si = 0, z = (((n0 - D) * e.fp) % 400 + 400) % 400;
            for (let n = -D; n <= D; n++) { const p = (t + n) & 16383, h = e.rom[n + D], c = COS[z], s = COS[z >= 100 ? z - 100 : z + 300], x = r[p], y = i[p]; cr += h * ((x * c + 512) >> 10); ci += h * ((y * c + 512) >> 10); sr += h * ((x * s + 512) >> 10); si += h * ((y * s + 512) >> 10); z += e.fp; if (z >= 400) { z -= 400; } }
            const a = this.rx.apex, j = (f.K0 + Math.floor((n0 - 188) / SPS)) & MH, hm = a.hm[j], iv = inv(F(hm)), ux = rnd(32767 * fo(F(a.hr[j]), iv)), uy = rnd(32767 * fo(F(a.hi[j]), iv)), q = DV[this.i], ph = f.ps[this.i], c = cosE(ph), s = sinE(ph), o = k + PAD;
            const poser = (V, x, y, vy) => { const p = ar(x * ux + y * vy, 15), m = ar(y * ux - x * vy, 15); V[0][o] = ar(p * c - m * s, 17); V[1][o] = ar(p * s + m * c, 17); };
            poser(this.V[0], ar(cr + si, q), ar(ci - sr, q), uy); poser(this.V[1], ar(cr - si, q), -ar(ci + sr, q), -uy); this.h[o] = hm;
        }
        // dispo : premier échantillon pas encore nettoyé des étages d'avant
        avancer(dispo) {
            const e = this.e, D = 12 * e.sps, fin = e.ns + this.nl; while (this.f && this.f.actif[this.i] !== undefined) {
                const f = this.f; if (!f.actif[this.i]) { this.terminer(); continue; } while (this.k <= fin && f.t0 + this.k * e.sps + D < dispo()) { this.filtrer(this.k++); }
                if (this.k <= (this.b + 1) * this.nb + this.nl) { return; } this.bloc(this.b++); if (this.b === 50) { this.terminer(); }
            }
        }
        terminer() { const f = this.f; f.fini(this.i); this.f = null; if (f.suiv) { this.ouvrir(f.suiv); } else { f.attend.push(this); } }
        bloc(b) {
            const { nl, na, nb, g, V, f, i, INB } = this, S = f.s[i], k0 = b * nb, cu = f.connus[i]; let h2 = 0; for (let k = k0; k < k0 + nb; k++) { h2 += this.h[k + PAD] ** 2; } h2 = fo(F(h2), INB);
            const la = p2(-DB[this.rx.apex.id]), pv = V.map(([x, y]) => { let p = 0; for (let k = k0 + PAD; k < k0 + PAD + nb; k++) { p += x[k] * x[k] + y[k] * y[k]; } return fo(F(p), INB); });
            this.nP = Math.min(this.nP + 1, 64); const lp = Math.max(la, inv(this.nP)); this.Pv = this.Pv.map((v, a) => so(v, fo(lp, so(pv[a], -v)))); this.H2 = so(this.H2, fo(lp, so(h2, -this.H2)));
            // retards sans signal écartés ; bruit de chaque moitié = puissance reçue − puissance expliquée
            const U = p2(-2 * GU), G = g.map(v => v.slice()), sg = [0, 1].map(a => { let s = 0; const bg = this.W ? fo(Math.max(this.Pv[a] / 64, this.R ? this.R[a] : this.Pv[a]), inv(this.W * U)) : p2(90), seuil = fo(6, bg); for (let l = 0; l < nl; l++) { const p = F(G[a][2 * l] ** 2 + G[a][2 * l + 1] ** 2); if (l + L0 && (!f.fixe || p < seuil)) { G[a][2 * l] = G[a][2 * l + 1] = 0; } else { s = so(s, Math.max(0, so(p, -bg))); } } return Math.max(so(this.Pv[a], -fo(2 * U * s, this.H2)), fo(C003, this.Pv[a]), p2(-20)); });
            const { w, ech: ew, mu } = this.resoudre(G, 2 * U * h2, sg), rho = inv(so(1, -mu)), pr = fo(mu, rho), X = new Float64Array(2 * nb);
            for (let k = 0; k < nb; k++) { let x = 0, y = 0; for (let a = 0; a < 2; a++) { const [r, s] = V[a]; for (let i = 0; i < na; i++) { const q = 2 * (a * na + i), p = k0 + k + A0 + i + PAD; x += w[q] * r[p] + w[q + 1] * s[p]; y += w[q] * s[p] - w[q + 1] * r[p]; } } X[2 * k] = x; X[2 * k + 1] = y; }
            // x·e0 = racine(2)·w·symbole : composantes ± w, bruit de variance w ; étalonné sur les repères : niveau et bruit mesurés, rapportés à ceux que l'égaliseur annonce
            const { x, e } = K.cadrer(X), e0 = fo(ew * p2(e), rho); let m1 = 0, m2 = 0, np = 0; for (let j = 0; j < 2 * nb; j++) { const r = S.rep[2 * k0 + j]; if (r) { m1 += r * x[j]; m2 += x[j] * x[j]; np++; } }
            const C = this.cal, lc = pr > 0.5 ? 0.96875 : 0.9921875, ip = inv(pr);[fo(m1, e0), fo(np, pr), fo(fo(F(m2), fo(e0, e0)), ip), np].forEach((v, n) => { C[n] = so(fo(lc, C[n]), v); });
            const c1 = inv(C[1]), ka = fo(C[0], c1), et = Math.max(0.25, fo(so(C[2], -fo(ka, C[0])), inv(C[3]))), kb = Math.max(KB, so(ka, -rac(fo(et, c1)))), ie = fo(kb, inv(et)), pw = fo(pr, fo(kb, ie)), ech = fo(e0, ie), dur = pw > 6;
            // av : symboles attendus d'après la somme des secondes d'avant
            const ga = f.film || S.c1 < 2 || dur || fo(S.P[b], S.P[b]) < fo(1.5, S.V[b]) ? 0 : S.gain(b), av = Int32Array.from({ length: 2 * nb }, (_, j) => sat(rnd(ga * S.S[2 * k0 + j]), ML));
            
            if (S.bloc(b, x, ech, pw, x.map(v => sat(ar(v, 8), 511)))) { this.rx.change(i, f); }
            for (let j = 0; j < 2 * nb; j++) { const n = 2 * k0 + j, o = n + 2 * PAD, r = S.rep[n]; if (cu) { this.d[o] = cu[n]; this.st[o] = UX * cu[n]; } else { this.d[o] = r || (x[j] < 0 ? -1 : 1); this.st[o] = r ? UX * r : K.thE(dur ? sat(rnd(16 * ech * x[j]), ML) : av[j]); } }
            this.apprendre(k0, la); if (i === 1) { this.rx.retirerSocle(this, k0 + nb - 1); }
        }
        // égaliseur : (H²·Σ g·g* + bruit)·w = g ; diagonale ramenée à 1, 4·na inconnues réelles
        resoudre(G, h2, sg) {
            const { nl, na } = this, D = 2 * na, n = 2 * D, A = new Float64Array(n * n), R = new Float64Array(D * D * 2), c = new Float64Array(2 * D), z = new Float64Array(2 * D), col = (j, o) => { o.fill(0); for (let a = 0; a < 2; a++) { for (let i = 0; i < na; i++) { const l = A0 + i - j - L0; if (l >= 0 && l < nl) { o[2 * (a * na + i)] = G[a][2 * l]; o[2 * (a * na + i) + 1] = G[a][2 * l + 1]; } } } };
            for (let j = A0 - L0 - nl; j <= A0 + na - L0; j++) { col(j, z); for (let x = 0; x < D; x++) { const r = z[2 * x], s = z[2 * x + 1]; if (!r && !s) { continue; } for (let y = 0; y <= x; y++) { R[2 * (x * D + y)] += r * z[2 * y] + s * z[2 * y + 1]; R[2 * (x * D + y) + 1] += s * z[2 * y] - r * z[2 * y + 1]; } } }
            col(0, c); const di = new Float64Array(D); for (let x = 0; x < D; x++) { di[x] = inv(rac(so(fo(F(R[2 * (x * D + x)]), h2), sg[x < na ? 0 : 1]))); }
            for (let x = 0; x < D; x++) { for (let y = 0; y <= x; y++) { const f = fo(fo(di[x], di[y]), h2) * 131072, r = x === y ? 131072 : sat(rnd(F(R[2 * (x * D + y)]) * f), 131071), s = x === y ? 0 : sat(rnd(F(R[2 * (x * D + y) + 1]) * f), 131071); A[2 * x * n + 2 * y] = r; A[(2 * x + 1) * n + 2 * y + 1] = r; A[(2 * x + 1) * n + 2 * y] = s; if (x !== y) { A[2 * x * n + 2 * y + 1] = -s; } } }
            // second membre : g·racine(H²), ramené
            const hr = rac(h2), b = new Float64Array(n); for (let x = 0; x < D; x++) { const f = fo(di[x], hr) * 131072; b[2 * x] = sat(rnd(c[2 * x] * f), 131071); b[2 * x + 1] = sat(rnd(c[2 * x + 1] * f), 131071); }
            const iv = new Float64Array(n), b0 = b.slice(); K.cholesky(A, n, iv); K.descendre(A, n, iv, b); K.remonter(A, n, iv, b); let m = 0; for (let x = 0; x < n; x++) { m += b[x] * b0[x]; } const mu = Math.max(MUN, Math.min(MUX, F(m * p2(-34))));
            // poids : 18 bits, exposant commun
            let mx = 0; const u = Float64Array.from(b, (v, x) => fo(v, di[x >> 1])); for (const v of u) { mx = Math.max(mx, Math.abs(v)); } let ex = 0; while (mx && mx * p2(ex) < 65536) { ex++; } while (mx * p2(ex) >= 131072) { ex--; } const w = Int32Array.from(u, v => rnd(v * p2(ex))); return { w, ech: RAC2 * p2(-ex - 17), mu };
        }
        // canal : corrélation de l'erreur avec les symboles connus ou décidés, bloc par bloc ; Z : écart de phase de la seconde
        apprendre(k0, la) {
            const { nl, nb, g, V, st, Z } = this, a0 = k0 + A0 + PAD, e = [0, 0], d = [0, 1].map(() => new Float64Array(2 * nl)); let q = 0;
            for (let k = a0; k < a0 + nb; k++) { const h = this.h[k]; for (let v = 0; v < 2; v++) { q += ar(st[2 * k + v] * h, 12) ** 2; } }
            for (let k = a0; k < a0 + nb; k++) { const h = this.h[k]; for (let a = 0; a < 2; a++) { let x = 0, y = 0; for (let l = 0; l < nl; l++) { const p = 2 * (k - l - L0), s = st[p], t = st[p + 1]; x += g[a][2 * l] * s - g[a][2 * l + 1] * t; y += g[a][2 * l] * t + g[a][2 * l + 1] * s; } const u = V[a][0][k] - ar(ar(x, 12) * h, GU), v = V[a][1][k] - ar(ar(y, 12) * h, GU); e[a] += u * u + v * v; for (let l = 0; l < nl; l++) { const p = 2 * (k - l - L0), s = ar(st[p] * h, 12), t = ar(st[p + 1] * h, 12); d[a][2 * l] += u * s + v * t; d[a][2 * l + 1] += v * s - u * t; } } }
            const qq = F(q); this.W = so(fo(1 - la, this.W), qq); if (!this.W) { return; } const iw = inv(this.W) * UG; for (let a = 0; a < 2; a++) { for (let v = 0; v < 2; v++) { Z[2 * a + v] = so(Z[2 * a + v], so(F(d[a][4 + v]) * UG, fo(F(g[a][4 + v]), qq))); } } Z[4] = so(Z[4], qq);
            for (let a = 0; a < 2; a++) { for (let l = 0; l < 2 * nl; l++) { g[a][l] = !this.ega && (l >> 1) + L0 ? 0 : sat(g[a][l] + rnd(F(d[a][l]) * iw), 131071); } } const m = e.map(v => fo(F(v), this.INB)), lr = Math.max(la, 0.015625); this.R = this.R ? this.R.map((v, a) => so(v, fo(lr, so(m[a], -v)))) : m;
        }
    }

    // ================================================================== récepteur
    const memes = (a, b) => !!a && !!b && a.every((v, i) => v === b[i]);
    class RecepteurE {
        constructor() { this.ent = new Entree(); this.num = 0; this.sorties = []; this.reprendre(); }
        reprendre() { this.etat = 'recherche'; this.bos = new Bosse(); this.rec = null; this.pile = new Pile(); this.ent.w = 0; this.film = this.fixe = false; this.luUne = false; this.ns = this.ent.n; }
        // x, y : entiers de 18 bits à 200 kHz
        pousser(x, y) { this.sorties = []; for (let n = 0; n < x.length; n++) { this.ent.pousser(x[n], y[n]); if (this.aff) { this.aff.garder(this.ent); } if (!this.luUne && this.ent.init && this.bos.pousser(x[n], y[n], this.ent.d) && this.etat === 'recherche') { this.centrer(); } if (!(this.ent.n % 125)) { this.travailler(); } } return this.sorties; }
        niveau() { const d = this.ent.regler(); if (d && this.etat === 'suivi') { this.apex.niveauDe(d); this.et.forEach(e => e && e.niveauDe(d)); } }
        travailler() {
            if (!this.ent.init) { if (this.ent.n < 4000) { return; } this.niveau(); }
            if (this.etat === 'recherche') { const f = this.bos.centre, c = this.rec && this.rec.avancer(f); if (c && this.lireSeconde(c, f)) { return; } if (this.ent.n - this.ns >= FS) { this.ns += FS; const P = this.pile; this.sorties.push(P.n ? this.bilan('apex faible', null) : { etat: 'rien', ne: rnd(this.bos.duree), centre: f }); } return; }
            for (;;) { if (this.k === NSY) { if (this.finTrame()) { return; } continue; } if (this.ent.n < this.f.t0 + SPS * this.k + 532) { return; } this.apex.symbole(this.f, this.k++, this.fp); for (const e of this.et) { if (e) { e.avancer(e.i === 1 ? () => this.fait : () => this.faitS); if (e.i === 1 && !e.f) { this.faitS = Math.max(this.faitS, this.fait); } } } }      // socle non travaillé : rien à retirer, les côtés n'attendent pas
        }
        // apex pas encore lu : le centre f vient d'être calculé, la seconde est lue à ce centre et empilée
        lireSeconde(c, f) { const P = this.pile; P.ajouter(c, f); const r = P.lire(); if (!r) { return false; } this.sorties.push(this.bilan('apex lu', r.info)); this.verrouiller({ t0: c.t0, w: r.w, info: r.info, n: P.n }); return true; }
        bilan(etat, info) { const P = this.pile, n = [null, null, null]; return { etat, film: false, fen: [0, 0, 0, 0], connues: [null, null, null, null], cumul: [P.niv > 0 ? K.dbE(P.niv) + Math.round(10 * KN[0]) : null].concat(n), duree: [P.n, 0, 0, 0], lus: [!!info, false, false, false], infos: [info].concat(n) }; }
        // addition au centre calculé, recommencée, tant que le début de la seconde n'est pas trouvé, si celui-ci sort de leur étendue (300 Hz) ou si le niveau change de 12 dB ou plus
        centrer() { if (Math.abs(this.ent.regler()) > 1) { this.rec = null; } const c = this.bos.centre; if (!this.rec || (!this.rec.sur && Math.abs(c - this.ent.w) > HZ(300))) { this.ent.w = c; this.rec = new Recherche(this.ent); this.pile = new Pile(); } }
        // apex lu : w, fréquence ; info, l'apex ; n : secondes empilées ; plusieurs secondes : image fixe, une seule : la suivante dira si c'est un film
        verrouiller(c) {
            this.etat = 'suivi'; this.ent.regler(); this.ent.w = c.w; this.rec = null; this.ent.ph = 0; let t0 = c.t0; while (t0 < this.ent.n + 1200) { t0 += FS; } this.sommes = [0, 1, 2, 3].map(i => new Somme(i)); this.apex = new Apex(this); this.p = 0; this.et = [null, new Etage(this, 1), new Etage(this, 2), new Etage(this, 3)];
            this.film = this.fixe = this.fige = this.socleLu = false; this.infos = [null, null, null, null]; this.refs = [null, null, null, null]; this.avider = [false, false, false, false]; this.dernier = this.res = this.fp = null; this.epoque = this.fait = this.faitS = this.rs = this.k = 0; this.mots = null; this.conf = 12; this.niv = 6; this.Sf = new Float64Array(161); this.luUne = true; this.dernier = c.info; if (c.n > 1) { this.fixe = this.fige = true; this.infos[0] = c.info; this.refs[0] = this.sommes[0].connus(c.info); }
            this.f = this.ouvrirTrame(t0, 0); this.f.ouvrir(0); this.et.forEach(e => e && e.ouvrir(this.f));
        }
        // rs : niveau de l'apex sur son bruit ; les côtés attendent le socle ou 8 dB
        ouvrirTrame(t0, K0) {
            const s = this.sommes, f = { t0, K0, num: this.num++, s, film: this.film, fixe: this.fixe, epoque: this.epoque, L: [null, null, null, null], niv: [0, 0, 0, 0], duree: [0, 0, 0, 0], n: 4, ouvert: [false, false, false, false], attend: [], connus: this.refs.slice(), connu: this.refs[0], vide: this.avider }; this.avider = [false, false, false, false];
            f.ouvrir = i => { f.ouvert[i] = true; s[i].ouvrir(f); }; const lu = !!f.connu || this.film || this.rs > CN0, cotes = !!f.connus[1] || this.socleLu || this.rs > CN8; f.actif = [true, lu, lu && cotes, lu && cotes]; f.ps = KP.map(k => ar(this.p * k, 8) | 0);
            f.fini = i => { if (f.actif[i]) { f.L[i] = s[i].lire(); f.niv[i] = s[i].niveau(); f.duree[i] = s[i].duree; } if (!--f.n) { this.decoder(f); } }; return f;
        }
        // image changée : piles jetées, la seconde suivante est lue seule ; lue et différente : film ; pas lue : on empile à nouveau
        // image changée en cours de seconde : sommes de cet étage et des plus grands vidées
        change(i, f) { this.epoque++; this.mots = null; for (let j = i; j < 4; j++) { if (j > i) { if (f.ouvert[j]) { this.sommes[j].vider(); } else { f.vide[j] = true; } } this.infos[j] = this.refs[j] = null; for (const t of [f, this.f]) { t.connus[j] = null; if (!j) { t.connu = null; } } } for (let j = Math.max(i, 1); j < 4; j++) { this.et[j].W /= 64; } if (!i) { this.apex.repartir(); this.fixe = this.film = false; this.avider = [true, true, true, true]; } }
        // écart de fréquence, en pas de 0,05 Hz : 32 sommes partielles de 31 ms ; franc : pente de phase ; faible : spectre ± 4 Hz additionné
        frequence() {
            // grand écart, signal franc : rotation du canal en 10 ms
            const [wx, wy] = this.apex.wr, jl = ar(atanE(wy, wx) * KJL, 40); if (Math.abs(jl) > 160 && fo(4, so(fo(F(wx), F(wx)), fo(F(wy), F(wy)))) > fo(F(this.apex.hh), F(this.apex.hh))) { this.Sf.fill(0); return jl; }
            const Q = this.apex.q; let pt = 0, pn = 0, cr = 0, ci = 0; for (let j = 0; j < 32; j++) { const [x, y, z] = Q[j]; pt += x * x + y * y; pn += z; if (j) { const [u, v] = Q[j - 1]; cr += x * u + y * v; ci += y * u - x * v; } } const som = fo(this.apex.pu, F(Math.max(pn, UX))) / UX; if (F(pt) > fo(12, som)) { this.Sf.fill(0); return ar(atanE(ci, cr) * KJ, 40); }
            const e = new Float64Array(161), is = inv(som); let h = 0; for (let i = 0; i < 161; i++) { const w = Math.imul(PASF * (i - 80), SPS); let x = 0, y = 0; for (let j = 0; j < 32; j++) { const p = Math.imul(w, 50 * j + 25), c = cosE(p), s = sinE(p), [u, v] = Q[j]; x += u * c + v * s; y += v * c - u * s; } x = ar(x, 17); y = ar(y, 17); e[i] = fo(F(x * x + y * y), is); h = Math.max(h, e[i]); }
            const o = h > 25 ? 0 : h > 12 ? 0.5 : C095; let mx = 0, mf = 80; const S = e.map((v, i) => so(fo(o, this.Sf[i]), v)); S.forEach((v, i) => { if (v > mx) { mx = v; mf = i; } }); this.Sf = S.map((_, i) => S[i + mf - 80] || 0); return mf - 80;
        }
        finTrame() {
            const a = this.apex, f = this.f; this.niveau(); if (!this.fige) { this.ent.w = (this.ent.w + this.frequence() * PASF) | 0; }
            // présence : énergie cohérente des repères comparée au niveau habituel
            const G = a.g, eg = fo(F(G[2] * G[2] + G[3] * G[3]), inv(F(G[4] || 1))), nv = Math.max(3, this.niv / 2), n1 = so(1, nv); this.conf = Math.min(12, so(this.conf, so(fo(eg, fo(nv, inv(n1))), -K.lnE(n1) / 1024))); if (eg > 5) { this.niv = so(this.niv, fo(C03, so(eg, -this.niv))); }
            // instant, mesuré sur l'apex : avance contre retard
            const hh = F(a.hh), is = inv(a.sig), gam = fo(hh, is), [e0, e1, e2] = a.tm, qd = so(so(e0, e2), -2 * e1); this.rs = fo(fo(hh, inv(a.nh)), is); if (gam > 20 && qd < 0) { this.p = sat(-rnd(fo(fo(15, so(e0, -e2)), inv(-qd)) * UN), 15 * UN); }      // écart mesuré : il cale la seconde suivante
            a.remettre(); if (this.conf < 0) { this.sorties.push({ etat: 'perdu' }); this.reprendre(); return true; }
            if (this.film) { this.Sf.fill(0); } if (this.res) { const o = this.res; this.res = null; if (this.appliquer(o)) { this.sorties.push({ etat: 'perdu' }); this.reprendre(); return true; } }
            const k = ar(this.p, 16); this.p -= k * UN; const n = this.ouvrirTrame(f.t0 + FS + k, f.K0 + NSY); f.suiv = n; this.fp = f; this.f = n; this.k = 0; f.attend.forEach(e => e.ouvrir(n)); return false;
        }
        // retrait du socle dans l'anneau, jusqu'à 12 symboles avant le dernier décidé
        retirerSocle(e, kd) {
            const f = e.f, a = f.t0 + 40 * kd - 480, E = ETG[1], r = this.ent.r, i = this.ent.i; for (let n = Math.max(this.faitS, f.t0 - 520, this.ent.n - ANNEAU + 1); n < a; n++) {
                const m = n - f.t0; let x = 0, y = 0; for (let k = Math.max(-PAD, Math.ceil((m - 480) / 40)); k <= Math.floor((m + 480) / 40); k++) { const h = E.rom[m - 40 * k + 480], o = 2 * (k + PAD); x += e.d[o] * h; y += e.d[o + 1] * h; }
                const z = ((m * 8) % 400 + 400) % 400, p = Math.floor((x * COS[z] - y * COS[(z + 300) % 400] + 131072) / 262144) << 16, c = cosE(p), s = sinE(p), j = this.ent.lu(n), u = r[j], v = i[j]; r[j] = sat(ar(u * c + v * s, 17), 511); i[j] = sat(ar(v * c - u * s, 17), 511);
            } this.faitS = a;
        }
        // image fixe, 320 : mots Reed-Solomon justes gardés d'une seconde à l'autre ; un mot juste différent de celui qui est gardé : tous jetés, on repart de cette seconde
        morceaux(r) {
            const M = this.mots || (this.mots = { ok: new Array(20).fill(false), info: new Uint8Array(30080) }), pareil = w => { for (let k = 1504 * w; k < 1504 * w + 1504; k++) { if (M.info[k] !== r.info[k]) { return false; } } return true; };
            const autre = r.justes.some((v, w) => v && M.ok[w] && !pareil(w)); if (autre) { M.ok.fill(false); this.infos[3] = null; } r.justes.forEach((v, w) => { if (v) { M.ok[w] = true; M.info.set(r.info.subarray(1504 * w, 1504 * w + 1504), 1504 * w); } });
            const ok = M.ok.every(v => v); return { ok, info: ok ? M.info.slice() : r.info, tours: r.tours, autre };
        }
        // moteur de décodage : la seconde f est complète ; ses résultats servent à partir de la trame d'après
        decoder(f) {
            const S = this.sommes, cn = fo(this.rs, inv(CN0)), o = { num: f.num, film: f.film, fen: S.map(s => s.N), connues: this.infos.slice(), etat: 'apex faible', cn: cn ? K.dbE(cn) : -990, niv: f.niv, cumul: f.niv.map((n, i) => (f.actif[i] ? K.dbE(n) + Math.round(10 * KN[i]) : null)), duree: f.duree, lus: [false, false, false, false], infos: [null, null, null, null], tours: [0, 0, 0, 0], actif: f.actif, epoque: this.epoque };      // cn, cumul : dixièmes de dB, pour l'écran
            const garde = f.fixe && this.fixe; if (!garde) { this.mots = null; }
            for (let i = 0; i < 4; i++) { if (!f.actif[i] || (i && !o.lus[i - 1] && !this.infos[i - 1]) || f.niv[i] < SE[i]) { continue; } let r = K.decoder(i, f.L[i]); if (i === 3 && garde) { r = this.morceaux(r); if (r.autre) { o.connues[3] = null; } } o.tours[i] = r.tours; if (r.ok && (i || S[0].credible(r.info))) { o.lus[i] = true; o.infos[i] = r.info; } }
            o.debut = null; if (this.mots) { const k = this.mots.ok.indexOf(false), n = k < 0 ? 20 : k; o.debut = { n, justes: this.mots.ok.filter(v => v).length, info: this.mots.info.slice() }; }      // n : mots justes à la suite depuis le premier
            this.socleLu = o.lus[1]; this.res = o; o.etat = o.lus[0] ? (f.film ? 'film' : this.fixe ? 'image fixe' : 'apex lu') : 'apex faible'; this.sorties.push(o);
        }
        // début de trame : film ou image fixe, fenêtres, symboles connus ; la 320 lue reste acquise tant que l'image ne change pas, ses symboles ne sont pas gardés
        appliquer(o) {
            const i0 = o.infos[0]; if (o.film && this.film && !o.lus[0]) { return true; } if (o.lus[0]) { this.luUne = true; this.conf = 12; const m = memes(this.dernier, i0), seule = o.duree[0] < 1.5; if (this.dernier) { if (m) { this.film = false; this.fixe = true; } else if (seule || this.film) { this.film = true; this.fixe = false; } } if (!seule && !this.film) { this.fixe = true; } this.fige = this.fixe || (this.fige && !this.film); this.dernier = i0; }
            if (this.film) { this.infos.fill(null); this.refs.fill(null); } if (this.film || o.epoque !== this.epoque) { return false; }
            this.sommes.forEach((s, i) => { if (!o.actif[i]) { return; } const ok = o.lus[i], m = memes(o.infos[i], this.infos[i]); s.glisser(ok && (!this.infos[i] || m), o.niv[i], o.duree[i]); if (ok && this.fixe && !m) { this.infos[i] = o.infos[i]; if (i < 3) { this.refs[i] = s.connus(o.infos[i]); } } }); return false;
        }
    }
    const M = { VERSION, FS, ANNEAU, C0, FD, HD, C8, R1, R2, KP, SE, SF, SEUIL, KN, EntreeFI, Entree, FO, Bosse, Recherche, Pile, Somme, Apex, Etage, RecepteurE };
    if (enNode) { module.exports = M; } else { racine.NBTVPRXE = M; }
})(typeof window !== 'undefined' ? window : this);
