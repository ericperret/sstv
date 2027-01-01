/*******************************************************************************
 * Nom        : nbtv_palgo.js
 * Projet     : JPEG2DVB - NBTV GMSK pyramidal
 * Objet      : nouveaux algorithmes du récepteur, greffés un par un sur les modules de
 *              la page 0.13, qui ne sont pas modifiés
 *                table    une table de sinus de 1 024 cases pour tous les cosinus
 *                unite    un seul calculateur : somme, produit, quotient et racine bit à
 *                         bit, arc tangente en 20 rotations
 *                filtres  un produit accumulé, demi-tables de coefficients
 *                debut    bosse et début de la seconde : une case à la fois
 *                pile     angles par additions successives, en entiers
 *                sommes   niveau tenu bloc par bloc, sans relire la somme
 *                apex     les quatre moyennes l'une après l'autre, un seul passage
 *                etages   corrélations calculées une seule fois par écart
 *                idct     bloc 8 x 8, deux cosinus par cycle lus dans la table
 *                textes   caractères et police en mémoire, champs de longueur fixe
 * Auteur     : Eric PERRET
 * Date       : 2026-12-31
 * Version    : 0.5
 * Plateforme : navigateur, sans librairie ; modules de nbtv/RX/v13 et écrans du zip de
 *              passage, reçus sous forme de texte
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-30  création
 *              0.2  2026-12-30  greffes posées directement dans la page nbtv_prx.html
 *              0.3  2026-12-30  retrait du socle : un symbole pas encore décidé vaut 0, pas + 1
 *              0.5  2026-12-31  écart de fréquence en signal faible : 33 fréquences au
 *                               lieu de 161, sommet par l'intersection de deux
 *                               tangentes (0.4 = convolutif, page nbtv_algos)
 ******************************************************************************/
(function (racine) {
    'use strict';
    const VERSION = '0.5', TOUR = 4294967296;
    // ================================================================== table de sinus : 1 024 cases, 18 bits, un tour entier
    const TS = Int32Array.from({ length: 1024 }, (_, i) => Math.round(131071 * Math.sin(2 * Math.PI * i / 1024)));
    const cas = ph => ((ph + 0x200000) >>> 22) & 1023, sinT = ph => TS[cas(ph)], cosT = ph => TS[(cas(ph) + 256) & 1023];       // case la plus proche
    // fenêtre de Hann : case = rang ; sous-porteuse : case = rang × 2,56 ; bloc 8 x 8 : case = 32·(2x + 1)·u, 128 pour u = 0
    const HANNT = Int32Array.from({ length: 1024 }, (_, i) => (131072 - TS[(i + 256) & 1023]) >> 2);
    const COST = Int32Array.from({ length: 400 }, (_, z) => (TS[(Math.floor((128 * z + 25) / 50) + 256) & 1023] + 1) >> 1);
    const cos8 = (u, x) => (TS[((u ? 32 * (2 * x + 1) * u : 128) + 256) & 1023] + 32) >> 6;

    // ================================================================== unité de calcul : signe, mantisse de 18 bits, exposant ; arrondi au plus proche, égalité vers le pair
    const _d = new Float64Array(1), _w = new Uint32Array(_d.buffer), T2 = Float64Array.from({ length: 2200 }, (_, i) => Math.pow(2, i - 1100)), pw = e => T2[e + 1100];
    let zs = 0, zm = 0, ze = 0;
    // lecture d'un nombre ; rend vrai s'il tient sur 18 bits
    function ouvrir(v) {
        _d[0] = v; const h = _w[1], l = _w[0], x = (h >>> 20) & 2047; zs = h >>> 31; if (!l && !(h & 7)) { zm = ((h & 0xFFFFF) | 0x100000) >>> 3; ze = x - 1040; return true; }
        zm = ((h & 0xFFFFF) | 0x100000) * 4294967296 + l; ze = x - 1075; return false;
    }
    // m : entier de 53 bits au plus ; perdu : il restait quelque chose au-dessous
    function normer(s, m, e, perdu) {
        if (!m) { return 0; } _d[0] = m; let n = ((_w[1] >>> 20) & 2047) - 1023 - 17, q; if (n <= 0) { return (s ? -m : m) * pw(e); }
        const p = pw(n), d = p / 2; q = Math.floor(m / p); const r = m - q * p; if (r > d || (r === d && (perdu || q & 1))) { q++; if (q === 262144) { q = 131072; n++; } } return (s ? -q : q) * pw(e + n);
    }
    // entier de plus de 53 bits : bits de tête, et reste
    function large(N, e) { const s = N < 0n ? 1 : 0; if (s) { N = -N; } const k = N.toString(2).length - 52; if (k <= 0) { return normer(s, Number(N), e, false); } const t = N >> BigInt(k); return normer(s, Number(t), e + k, (t << BigInt(k)) !== N); }
    function normal(v) { if (!v) { return 0; } if (!Number.isFinite(v) || ouvrir(v)) { return v; } return normer(zs, zm, ze, false); }
    function produit(a, b) {
        if (!a || !b) { return 0; } if (!Number.isFinite(a) || !Number.isFinite(b)) { return a * b; }
        const u = ouvrir(a), sa = zs, ma = zm, ea = ze, v = ouvrir(b), s = sa ^ zs; if (u && v) { return normer(s, ma * zm, ea + ze, false); }
        const N = BigInt(ma) * BigInt(zm); return large(s ? -N : N, ea + ze);
    }
    // le plus grand exposant d'abord ; l'autre est aligné, ce qui dépasse compte dans l'arrondi
    function somme(a, b) {
        if (!a) { return normal(b); } if (!b) { return normal(a); } if (!Number.isFinite(a) || !Number.isFinite(b)) { return a + b; }
        const u = ouvrir(a); let s1 = zs, m1 = zm, e1 = ze; const v = ouvrir(b); let s2 = zs, m2 = zm, e2 = ze;
        if (!(u && v)) { const e = Math.min(e1, e2); if (Math.abs(e1 - e2) > 200) { return normal(a + b); } const N = (BigInt(m1) << BigInt(e1 - e)) * (s1 ? -1n : 1n) + (BigInt(m2) << BigInt(e2 - e)) * (s2 ? -1n : 1n); return N ? large(N, e) : 0; }
        if (e2 > e1) { [s1, m1, e1, s2, m2, e2] = [s2, m2, e2, s1, m1, e1]; } const d = e1 - e2, k = Math.max(0, d - 34); let h = m2, perdu = false;
        if (k) { const p = pw(k); h = Math.floor(m2 / p); perdu = h * p !== m2; } let m = m1 * pw(d - k); if (s1 === s2) { m += h; } else { m -= h + (perdu ? 1 : 0); } if (m < 0) { m = -m; s1 ^= 1; } return normer(s1, m, e2 + k, perdu);
    }
    // quotient et racine : un bit par cycle, 20 bits
    function inverse(x) {
        if (!x) { return Infinity; } if (!Number.isFinite(x)) { return 0; } ouvrir(normal(x)); const s = zs, m = zm, e = ze; let r = 131072, q = 0; for (let i = 0; i < 20; i++) { q *= 2; if (r >= m) { r -= m; q++; } r *= 2; } return normer(s, q, -36 - e, r !== 0);
    }
    function racineC(x) {
        if (!x) { return 0; } if (x < 0) { return NaN; } ouvrir(normal(x)); const imp = ze & 1, e = ze - (imp ? 21 : 22), d = zm * (imp ? 2097152 : 4194304); let q = 0, r = 0;
        for (let i = 19; i >= 0; i--) { const b = Math.floor(d / T2[1100 + 2 * i]) % 4, t = 4 * q + 1; r = 4 * r + b; q *= 2; if (r >= t) { r -= t; q++; } } return normer(0, q, e / 2, r !== 0);
    }
    // entier le plus proche, moitié vers le haut
    function entier(v) { if (!v) { return 0; } if (!Number.isFinite(v)) { return v; } ouvrir(v); if (ze >= 0) { return v; } const n = -ze; if (n > 60) { return 0; } const p = pw(n), q = Math.floor(zm / p), r = zm - q * p, h = zs ? r > p / 2 : r >= p / 2; return zs ? 0 - (q + (h ? 1 : 0)) : q + (h ? 1 : 0); }
    // arc tangente : mise à 19 bits par le bit de tête, demi-tour, puis une rotation par cycle
    const ATN = Array.from({ length: 20 }, (_, i) => Math.round(Math.atan(Math.pow(2, -i)) / (2 * Math.PI) * TOUR));
    function angle(y, x) {
        const m = Math.max(Math.abs(x), Math.abs(y)); if (!m) { return 0; } _d[0] = m; const e = ((_w[1] >>> 20) & 2047) - 1023 - 18, g = pw(-e); let a = Math.floor(x * g + 0.5), b = Math.floor(y * g + 0.5), t = 0; if (a < 0) { t = b >= 0 ? TOUR / 2 : -TOUR / 2; a = -a; b = -b; }
        for (let i = 0; i < 20; i++) { const u = a >> i, v = b >> i, s = b >= 0 ? 1 : -1; a += s * v; b -= s * u; t += s * ATN[i]; } return t - TOUR * Math.floor(t / TOUR + 0.5);
    }
    const UW = 131072, borner = (x, m) => (x > m ? m : x < -m ? -m : x);
    // système linéaire : une somme de produits à la fois, puis l'unité
    function cholesky(A, n, iv) {
        for (let j = 0; j < n; j++) {
            for (let i = j; i < n; i++) { let t = i === j ? UW * UW : A[i * n + j] * UW; for (let k = 0; k < j; k++) { t -= A[i * n + k] * A[j * n + k]; } if (i === j) { iv[j] = inverse(racineC(normal(Math.max(t, 524288)))); } else { A[i * n + j] = entier(normal(t) * iv[j]); } }
        }
    }
    function resoudreT(A, n, iv, b, bas) { for (let c = 0; c < n; c++) { const i = bas ? c : n - 1 - c; let t = b[i] * UW; for (let k = bas ? 0 : i + 1; k < (bas ? i : n); k++) { t -= (bas ? A[i * n + k] : A[k * n + i]) * b[k]; } b[i] = borner(entier(normal(t) * iv[i]), 524287); } }

    // ================================================================== bloc 8 x 8 : deux sorties symétriques à la fois, un cosinus pair et un cosinus impair par cycle
    function idct(b) {
        const t = new Int32Array(64);
        for (let l = 0; l < 8; l++) { for (let y = 0; y < 4; y++) { let p = 0, q = 0; for (let v = 0; v < 4; v++) { p += cos8(2 * v, y) * b[16 * v + l]; q += cos8(2 * v + 1, y) * b[16 * v + 8 + l]; } t[8 * y + l] = (p + q + 256) >> 9; t[8 * (7 - y) + l] = (p - q + 256) >> 9; } }
        for (let l = 0; l < 8; l++) { for (let x = 0; x < 4; x++) { let p = 0, q = 0; for (let u = 0; u < 4; u++) { p += cos8(2 * u, x) * t[8 * l + 2 * u]; q += cos8(2 * u + 1, x) * t[8 * l + 2 * u + 1]; } b[8 * l + x] = (p + q + 16384) >> 15; b[8 * l + 7 - x] = (p - q + 16384) >> 15; } }
    }

    // ================================================================== greffes sur le récepteur ; r : modules d'un récepteur, t : tables, vu : nombre de passages
    const NSY = 1600, SPS = 125, MH = 255, PAD = 32, NI = 8000;
    const demi = (h, nom) => { const n = h.length, m = (n + 1) >> 1; for (let i = 0; i < n; i++) { if (h[i] !== h[n - 1 - i]) { throw new Error('coefficients non symétriques : ' + nom); } } return Int32Array.from(h.slice(0, m)); };
    const quart = (z, a, b) => (z === 0 ? [a, b] : z === 1 ? [b, -a] : z === 2 ? [-a, -b] : [-b, a]);
    const greffes = {
        // ---------------------------------------------------------------- filtres de l'apex et des étages, retrait du socle
        filtres(r, t, vu) {
            const K = r.NBTVPRCAL, R = r.NBTVPRXE, T = r.NBTVPTX, { F, inv, fo, ar, rnd, sat, sinE, cosE } = K, C0 = demi(R.C0, 'apex'), COS = t.cos400, ROM = T.ETAGES.map((e, i) => (i ? demi(e.rom, e.nom) : null)), DV = [0, 24, 20, 17];
            R.Apex.prototype.filtre = function (n0, m, j) {
                vu('filtre de l\'apex'); const e = this.rx.ent, V = [e.r, e.i], s = [0, 0]; e.lu(n0 - 30); e.lu(n0 + 529);
                for (let v = 0; v < 3; v++) { for (let c = 0; c < 2; c++) { const M = V[c]; let a = 0, p = n0 + 30 * (v - 1); for (let n = 0; n < 500; n++, p++) { a += C0[n < 250 ? n : 499 - n] * M[p & 16383]; } s[c] = ar(a, 11); } const z = quart(m & 3, s[0], s[1]); this.u[v][0][j] = z[0]; this.u[v][1][j] = z[1]; }
            };
            R.Etage.prototype.filtrer = function (k) {
                vu('filtre des étages'); const f = this.f, e = this.e, D = 12 * e.sps, n0 = k * e.sps, { r: X, i: Y } = this.rx.ent, h = ROM[this.i], n1 = f.t0 + n0; this.rx.ent.lu(n1 - D); this.rx.ent.lu(n1 + D);
                let z = (((n0 - D) * e.fp) % 400 + 400) % 400, cr = 0, ci = 0, sr = 0, si = 0;
                for (let n = 0; n <= 2 * D; n++) { const p = (n1 - D + n) & 16383, g = h[n > D ? 2 * D - n : n], c = COS[z], s = COS[z >= 100 ? z - 100 : z + 300]; cr += g * ((X[p] * c + 512) >> 10); ci += g * ((Y[p] * c + 512) >> 10); sr += g * ((X[p] * s + 512) >> 10); si += g * ((Y[p] * s + 512) >> 10); z += e.fp; if (z >= 400) { z -= 400; } }
                const a = this.rx.apex, j = (f.K0 + Math.floor((n0 - 188) / SPS)) & MH, hm = a.hm[j], iv = inv(F(hm)), ux = rnd(32767 * fo(F(a.hr[j]), iv)), uy = rnd(32767 * fo(F(a.hi[j]), iv)), q = DV[this.i], ph = f.ps[this.i], c = cosE(ph), s = sinE(ph), o = k + PAD;
                for (let v = 0; v < 2; v++) { const x = ar(v ? cr - si : cr + si, q), y = v ? -ar(ci + sr, q) : ar(ci - sr, q), vy = v ? -uy : uy, p = ar(x * ux + y * vy, 15), m = ar(y * ux - x * vy, 15); this.V[v][0][o] = ar(p * c - m * s, 17); this.V[v][1][o] = ar(p * s + m * c, 17); } this.h[o] = hm;
            };
            R.RecepteurE.prototype.retirerSocle = function (e, kd) {
                vu('retrait du socle'); const f = e.f, a = f.t0 + 40 * kd - 480, h = ROM[1], E = this.ent, X = E.r, Y = E.i;
                for (let n = Math.max(this.faitS, f.t0 - 520, E.n - R.ANNEAU + 1); n < a; n++) {
                    const m = n - f.t0; let x = 0, y = 0; for (let k = Math.max(-PAD, Math.ceil((m - 480) / 40)); k <= Math.floor((m + 480) / 40); k++) { const g = h[480 - Math.abs(m - 40 * k)], o = 2 * (k + PAD); x += e.d[o] * g; y += e.d[o + 1] * g; }
                    const z = ((m * 8) % 400 + 400) % 400, p = Math.floor((x * COS[z] - y * COS[z >= 100 ? z - 100 : z + 300] + 131072) / 262144) << 16, c = cosE(p), s = sinE(p), j = E.lu(n), u = X[j], v = Y[j]; X[j] = sat(ar(u * c + v * s, 17), 511); Y[j] = sat(ar(v * c - u * s, 17), 511);
                } this.faitS = a;
            };
        },
        // ---------------------------------------------------------------- bosse et début de la seconde
        debut(r, t, vu) {
            const K = r.NBTVPRCAL, R = r.NBTVPRXE, T = r.NBTVPTX, { F, inv, fo, so, ar, sat, p2, sinE, cosE } = K, HANN = t.hann, DB8 = 303, INI = inv(NI - 15), REP = T.ETAGES[0].repere, POS = T.ETAGES[0].pos, FD = demi(R.FD, 'voie à 8 kHz'), C8 = demi(R.C8, 'groupes');
            const FB = demi((() => { const h = Float64Array.from({ length: 101 }, (_, i) => { const u = i - 50, fc = 11500 / 200000, w = 0.42 + 0.5 * Math.cos(Math.PI * u / 51) + 0.08 * Math.cos(2 * Math.PI * u / 51); return (u ? Math.sin(2 * Math.PI * fc * u) / (Math.PI * u) : 2 * fc) * w; }), s = h.reduce((a, b) => a + b, 0); return Int32Array.from(h, v => Math.round(131072 * v / s)); })(), 'canal');
            // spectre : le même sinus, une case sur 512/d
            function fft(re, im) {
                let e = 0, m = 0; for (let i = 0; i < 1024; i++) { let j = 0; for (let b = 0; b < 10; b++) { j |= ((i >> b) & 1) << (9 - b); } if (i < j) { let v = re[i]; re[i] = re[j]; re[j] = v; v = im[i]; im[i] = im[j]; im[j] = v; } m = Math.max(m, Math.abs(re[i]), Math.abs(im[i]), Math.abs(re[j]), Math.abs(im[j])); }
                for (let d = 1; d < 1024; d <<= 1) {
                    const s = m < 54161 ? 0 : m < 108322 ? 1 : 2; m = 0; e += s;
                    for (let k = 0; k < d; k++) { const z = k * (512 / d), c = TS[(z + 256) & 1023], q = -TS[z]; for (let i = k; i < 1024; i += 2 * d) { const j = i + d, x = re[j] * c - im[j] * q, y = re[j] * q + im[j] * c, a = re[i] * 131072, b = im[i] * 131072; re[i] = ar(a + x, 17 + s); im[i] = ar(b + y, 17 + s); re[j] = ar(a - x, 17 + s); im[j] = ar(b - y, 17 + s); m = Math.max(m, Math.abs(re[i]), Math.abs(im[i]), Math.abs(re[j]), Math.abs(im[j])); } }
                } return e;
            }
            R.Bosse.prototype.pousser = function (x, y, d) {
                const j = this.n++ & 127; this.r[j] = sat(ar(x, d), 511); this.i[j] = sat(ar(y, d), 511); if (this.n < 101 || this.n & 7) { return false; }
                let a = 0, b = 0; for (let k = 0; k < 101; k++) { const q = (this.n - 101 + k) & 127, g = FB[k > 50 ? 100 - k : k]; a += g * this.r[q]; b += g * this.i[q]; } const q = this.m++ & 1023; this.x[q] = ar(a, 13); this.y[q] = ar(b, 13); if (this.m < 1024 || this.m & 511) { return false; }
                vu('spectre'); const u = new Float64Array(1024), v = new Float64Array(1024); for (let k = 0; k < 1024; k++) { const o = (this.m + k) & 1023; u[k] = ar(this.x[o] * HANN[k], 16); v[k] = ar(this.y[o] * HANN[k], 16); } const e = fft(u, v);
                for (let k = -DB8; k <= DB8; k++) { const o = k & 1023; this.P[k + DB8] = so(this.P[k + DB8], F(u[o] * u[o] + v[o] * v[o]) * p2(2 * e)); } if (++this.np < 6) { return false; } this.np = 0; this.tranche(); return true;
            };
            R.Recherche.prototype.avancer = function (centre) {
                const e = this.e; while (e.n > this.base + 25 * this.m + 64) { const o = this.base + 25 * this.m - 38; let a = 0, b = 0; for (let i = 0; i < 101; i++) { const j = (o + i) & 16383, g = FD[i > 50 ? 100 - i : i]; a += g * e.r[j]; b += g * e.i[j]; } const j = this.m % (2 * NI); this.x[j] = sat(ar(a, 16), 511); this.y[j] = sat(ar(b, 16), 511); this.m++; if (this.m >= 2 * NI && !(this.m % NI)) { return this.seconde((centre - e.w) | 0); } } return null;
            };
            // angle par additions ; énergie : les 24 groupes d'un instant dans un seul accumulateur, une écriture par instant
            R.Recherche.prototype.plier = function (w, G, u, v) {
                vu('début de la seconde'); const o = this.m, n = 2 * NI, a = new Int32Array(n), b = new Int32Array(n), w8 = Math.imul(w, 25); let ph = 0, pu = 0;
                for (let k = 0; k < n; k++) { const j = (o + k) % n, c = cosE(ph), s = sinE(ph), x = this.x[j], y = this.y[j]; a[k] = ar(x * c + y * s, 17); b[k] = ar(y * c - x * s, 17); pu += x * x + y * y; ph = (ph + w8) | 0; }
                for (let k = 0; k < n - 20; k++) { let p = 0, q = 0; for (let i = 0; i < 20; i++) { const g = C8[i > 9 ? 19 - i : i]; p += g * a[k + i]; q += g * b[k + i]; } u[k] = ar(p, 12); v[k] = ar(q, 12); }
                let nb = 0; while (pu >= p2(nb)) { nb++; } const z = Math.max(0, nb - 18); let tot = 0;
                for (let k = 0; k < NI - 15; k++) { let g = G[k]; for (const p of POS) { const m = k + 5 * p, d0 = REP[p], d1 = REP[p + 1], d2 = REP[p + 2], d3 = REP[p + 3], s = d0 * u[m] + d1 * v[m + 5] - d2 * u[m + 10] - d3 * v[m + 15], q = d0 * v[m] - d1 * u[m + 5] - d2 * v[m + 10] + d3 * u[m + 15]; g = Math.min(1048575, g + ar(s * s + q * q, z)); } G[k] = g; tot += g; }
                return inv(fo(F(tot || 1), INI));
            };
        },
        // ---------------------------------------------------------------- pile de l'apex : rotation en entiers, au 1/1 024 de pas
        pile(r, t, vu) {
            const K = r.NBTVPRCAL, R = r.NBTVPRXE, T = r.NBTVPTX, { F, inv, rac, fo, so, ar, rnd, sat, p2, sinE, cosE, atanE, tourE } = K, P = R.Pile.prototype, REP = T.ETAGES[0].repere, IN = inv(NSY), IREP = inv(96), EV = so(1, F(2 * R.R1 * R.R1 / 16777216)), M42 = p2(42);
            P.rotation = function (x, y) {
                vu('rotation de la pile'); let m = 1; for (let k = 0; k < NSY; k++) { m = Math.max(m, Math.abs(x[k]), Math.abs(y[k])); } let e = 0; while (2 * m * m * p2(-e) >= 131072) { e++; } const a = new Int32Array(NSY), b = new Int32Array(NSY); for (let k = 0; k < NSY; k++) { a[k] = ar((x[k] - y[k]) * (x[k] + y[k]), e); b[k] = ar(2 * x[k] * y[k], e); }
                let D = 0; for (let l = 2; l <= 512; l *= 2) { let p = 0, q = 0; for (let k = l; k < NSY; k++) { const i = k - l; p += a[k] * a[i] + b[k] * b[i]; q += b[k] * a[i] - a[k] * b[i]; } D += tourE(atanE(q, p) - D * l / 512) * (512 / l); } return D / 1024;
            };
            P.mesurer = function (x, y) {
                const d = this.rotation(x, y), D = 1024 * d, u = new Int32Array(NSY), v = new Int32Array(NSY); let p = 0, q = 0, tt = 0, ph = 0;
                for (let k = 0; k < NSY; k++) { const h = Math.floor((ph + 512) / 1024) | 0, c = cosE(h), s = sinE(h); u[k] = ar(x[k] * c + y[k] * s, 17); v[k] = ar(y[k] * c - x[k] * s, 17); if (REP[k]) { p += REP[k] * u[k]; q += REP[k] * v[k]; } tt += u[k] * u[k] + v[k] * v[k]; ph += D; ph -= M42 * Math.floor(ph / M42); }
                const A = fo(rac(so(fo(F(p), F(p)), fo(F(q), F(q)))), IREP), tm = fo(F(tt), IN), s = Math.max(1, fo(0.5, so(tm, -fo(fo(A, A), EV))), fo(tm, 0.015625)); return { d, u, v, ang: atanE(q, p), A, s, tm };
            };
            P.ajouter = function (c, f) {
                vu('ajout à la pile'); const { u, v } = c, x = new Int32Array(NSY), y = new Int32Array(NSY), dk = Math.abs(c.k - this.k); if (this.n && Math.min(dk, NI - dk) > 3) { this.n = 0; } if (!this.n) { this.w = f; } this.k = c.k; const pas = Math.imul((f - this.w) | 0, SPS);
                let pu = 0; for (let k = 0, m = c.k; k < NSY; k++, m += 5) { pu += u[m] * u[m] + v[m] * v[m]; } const g = fo(256, inv(rac(fo(F(pu || 1), IN))));
                for (let k = 0, m = c.k, h = 0; k < NSY; k++, m += 5, h = (h + pas) | 0) { const [p, q] = quart(k & 3, u[m], v[m]), co = cosE(h), si = sinE(h), a = sat(rnd(fo(F(p), g)), 32767), b = sat(rnd(fo(F(q), g)), 32767); x[k] = ar(a * co - b * si, 17); y[k] = ar(b * co + a * si, 17); }
                if (this.n && this.change(x, y)) { this.n = 0; this.w = f; for (let k = 0, h = 0; k < NSY; k++, h = (h + pas) | 0) { const co = cosE(h), si = sinE(h), a = x[k], b = y[k]; x[k] = ar(a * co + b * si, 17); y[k] = ar(b * co - a * si, 17); } } if (!this.n) { this.x.fill(0); this.y.fill(0); }
                let p = 0, q = 0; for (let k = 0; k < NSY; k++) { p += x[k] * this.x[k] + y[k] * this.y[k]; q += y[k] * this.x[k] - x[k] * this.y[k]; } const h = atanE(q, p) | 0, co = cosE(h), si = sinE(h);
                for (let k = 0; k < NSY; k++) { this.x[k] = sat(this.x[k] + ar(x[k] * co + y[k] * si, 17), 131071); this.y[k] = sat(this.y[k] + ar(y[k] * co - x[k] * si, 17), 131071); } this.n++;
            };
        },
        // ---------------------------------------------------------------- sommes : l'apport des repères est gardé bloc par bloc
        sommes(r, t, vu) {
            const K = r.NBTVPRCAL, P = r.NBTVPRXE.Somme.prototype, { F, inv, rac, fo, so, ar, rnd, sat } = K, C035 = F(0.35), PMIN = F(1e-4);
            P.accord = function (b, x) {
                vu('accord'); const A = this.ac, n = this.nb, o = b * n; let q = 0, tp = 0, tz = 0, np = 0, td = 0, vd = 0;
                for (let j = 0; j < n; j++) { const y = x[j], e = this.rep[o + j], S = this.S[o + j]; q += y * y; if (e) { tp += e < 0 ? -y : y; tz += e < 0 ? -S : S; np++; continue; } const w = y * (this.ref ? this.ref[o + j] * this.q : S); td += w; vd += w * w; }
                if (q) { const e = inv(rac(fo(F(q), this.INB))), u = e / this.q; A[0] = so(A[0], fo(tp, e)); A[1] = so(A[1], np); A[2] = so(A[2], fo(F(td), u)); A[3] = so(A[3], fo(F(vd), fo(u, u))); A[4] = so(A[4], this.ref ? np : F(tz) / this.q); A[5] = so(A[5], n - np); }
                const s = fo(36, A[1]); if (!(A[0] > 0 && A[4] > 0 && fo(A[0], A[0]) > s && fo(A[4], A[4]) > s)) { return false; } const i1 = inv(A[1]), at = fo(fo(fo(A[0], i1), fo(A[4], i1)), A[5]), a2 = fo(at, at); if (!(a2 > fo(25, A[3]))) { return false; } if (A[2] < fo(C035, at)) { return true; } if (a2 > 64 * A[3]) { A.fill(0); } return false;
            };
            P.bloc = function (b, x, c, w, xa) {
                vu('addition'); const n = this.nb, o = b * n, change = !this.seule && (this.V[b] > 0 || !!this.ref) && this.accord(b, xa); if (change) { this.vider(); this.c1 = this.c2 = 1; }
                const l = this.l, Va = this.V[b], Vn = so(fo(fo(l, l), Va), w); if (!Vn) { return change; } const ir = inv(rac(Vn)), al = rnd(fo(fo(l, rac(Va)), ir) * 65536), be = fo(fo(c, this.q), ir) * 256; if (!this._rs) { this._rs = new Float64Array(50); } let rs = 0;
                for (let j = 0; j < n; j++) { const e = this.rep[o + j], z = ar(al * this.S[o + j], 8) + sat(rnd(be * x[j]), 524287) + (this.seule ? 128 : this.t.pas()), S = sat(Math.floor(z / 256), this.max); this.S[o + j] = S; if (e) { rs += e < 0 ? -S : S; } } this._rs[b] = rs;
                this.V[b] = Vn; this.P[b] = so(fo(l, this.P[b]), w); return change;
            };
            P.niveau = function () { vu('niveau'); let s = 0; if (this._rs) { for (let b = 0; b < 50; b++) { s += this._rs[b]; } } const a = fo(Math.max(0, s), this.INR) / this.q; return Math.max(PMIN, so(fo(a, a), -this.INR)); };
        },
        // ---------------------------------------------------------------- apex : chaque moyenne est lue, jugée, avancée et rangée avant la suivante
        apex(r, t, vu) {
            const K = r.NBTVPRCAL, R = r.NBTVPRXE, { F, inv, fo, so, ar, rnd, sinE, cosE, atanE, p2, UX } = K, DM = [3, 5, 8, 11], GP = 4096 + Math.round((R.R1 * R.R1 + R.R2 * R.R2) / 2048);
            R.Apex.prototype.canal = function (m) {
                vu('moyennes de l\'apex'); const g = m & MH, s = this.st[g], [a, b] = this.voisins(g), [hr, hi] = this.estime(this.N[this.id], this.D[this.id]), x = this.u[1][0][g] - ar(hr * b - hi * a, 24), y = this.u[1][1][g] - ar(hr * a + hi * b, 24), q = ar(s * s, 12), xr = x * s, xi = y * s; let mx = -Infinity;
                for (let i = 0; i < 4; i++) {
                    const n = this.N[i], n0 = n[0], n1 = n[1], d = this.D[i]; let j = this.J[i]; if (d) { const [u, v] = this.estime(n, d); j += -ar(j, 9) + ar(2 * (u * xr + v * xi) - (u * u + v * v) * q, 12); }
                    n[0] = n0 + (xr - ar(n0, DM[i])); n[1] = n1 + (xi - ar(n1, DM[i])); this.D[i] = d + (q - ar(d, DM[i])); this.J[i] = j; if (j > mx) { mx = j; }
                }
                const c = this.R, e = this.rep[g] ? 1 : 0; c[0] += (e ? xr : 0) - ar(c[0], 10); c[1] += (e ? xi : 0) - ar(c[1], 10); c[2] += (e ? q : 0) - ar(c[2], 10);
                const lim = mx - ar(Math.abs(mx), 7) - rnd(12 * this.sig); let i = 3; while (i && this.J[i] < lim) { i--; } this.id = i; const [p, v] = this.estime(this.N[i], this.D[i]);
                this.nb = Math.min(this.nb + 1, 512); const h0 = Math.max(0, hr * hr + hi * hi - rnd(this.zs)); this.br = so(this.br, fo(so(F(x * x + y * y - ar(2 * (hr * xr + hi * xi), 12) + ar(h0 * (ar((4096 + GP) * q, 12) - GP), 12)), -this.br), inv(this.nb)));
                this.sig = Math.max(this.br, this.pu / 128, 1); this.zs = fo(this.sig, inv(F(Math.max(2, 2 * this.D[i] / UX)))); this.h2 = Math.max(0, p * p + v * v - rnd(this.zs));
            };
            // écart de fréquence ; signal faible : sommet par deux tangentes, angle par additions
            const HZ = f => Math.round(f * TOUR / 200000), PASF = HZ(0.05), KJ = Math.round(p2(40) / (50 * SPS * PASF)), KJL = Math.round(p2(40) / (16 * SPS * PASF)), C095 = F(0.95);
            const NF = 33, MIL = 16, PAS = 5 * PASF;      // 33 fréquences tous les 0,25 Hz, soit ± 4 Hz ; 5 unités de 0,05 Hz par pas
            R.RecepteurE.prototype.frequence = function () {
                vu('écart de fréquence'); const A = this.apex, [wx, wy] = A.wr, jl = ar(atanE(wy, wx) * KJL, 40), H = F(A.hh); if (Math.abs(jl) > 160 && fo(4, so(fo(F(wx), F(wx)), fo(F(wy), F(wy)))) > fo(H, H)) { this.Sf.fill(0); this.reste = 0; return jl; }
                const Q = A.q; let pt = 0, pn = 0, cr = 0, ci = 0, u = 0, v = 0; for (let j = 0; j < 32; j++) { const [x, y, z] = Q[j]; pt += x * x + y * y; pn += z; cr += x * u + y * v; ci += y * u - x * v; u = x; v = y; }
                const som = fo(A.pu, F(Math.max(pn, UX))) / UX; if (F(pt) > fo(12, som)) { this.Sf.fill(0); this.reste = 0; return ar(atanE(ci, cr) * KJ, 40); }
                // puissance en NF fréquences ; reste : position de la grille par rapport à la correction en cours
                const e = new Float64Array(NF), is = inv(som), re = this.reste || 0; let h = 0;
                for (let i = 0; i < NF; i++) { const w = Math.imul(PAS * (i - MIL) + re, SPS), pas = Math.imul(w, 50); let p = Math.imul(w, 25), x = 0, y = 0; for (let j = 0; j < 32; j++) { const c = cosE(p), s = sinE(p), [a, b] = Q[j]; x += a * c + b * s; y += b * c - a * s; p = (p + pas) | 0; } x = ar(x, 17); y = ar(y, 17); e[i] = fo(F(x * x + y * y), is); h = Math.max(h, e[i]); }
                // lissage d'une seconde à l'autre, et point le plus haut
                const o = h > 25 ? 0 : h > 12 ? 0.5 : C095, S = new Float64Array(NF); let mx = 0, k = MIL; for (let i = 0; i < NF; i++) { S[i] = so(fo(o, this.Sf[i] || 0), e[i]); if (S[i] > mx) { mx = S[i]; k = i; } }
                // deux tangentes : une droite par deux points sur chaque flanc ; l'abscisse de leur intersection est le sommet
                //   a = S[k−1] − S[k−2] ; b = S[k+2] − S[k+1] ; q = (S[k+1] − S[k−1] − a − b) / (a − b), en pas
                let q = 0; if (k >= 2 && k <= NF - 3) { const a = so(S[k - 1], -S[k - 2]), b = so(S[k + 2], -S[k + 1]), den = so(a, -b); if (den > 0) { q = fo(so(so(S[k + 1], -S[k - 1]), -so(a, b)), inv(den)); q = Math.max(-1, Math.min(1, q)); } }
                const dq = entier(fo(q, F(PAS))), corr = re + PAS * (k - MIL) + dq;
                this.Sf = S.map((_, i) => S[i + k - MIL] || 0); this.reste = -dq; return corr / PASF;
            };
        },
        // ---------------------------------------------------------------- étages : la corrélation du canal ne dépend que de l'écart entre deux retards
        etages(r, t, vu) {
            const K = r.NBTVPRCAL, P = r.NBTVPRXE.Etage.prototype, { F, inv, rac, fo, so, ar, rnd, sat, p2, UX } = K, L0 = -2, A0 = -3, GU = 14, UG = p2(GU), RAC2 = F(Math.SQRT2), MUX = F(0.999), MUN = F(1e-5);
            P.resoudre = function (G, h2, sg) {
                vu('égaliseur'); const { nl, na } = this, D = 2 * na, n = 2 * D, A = new Float64Array(n * n);
                const cor = (a, b, d) => { let x = 0, y = 0; for (let m = Math.max(0, d); m < Math.min(nl, nl + d); m++) { const u = G[a][2 * m], v = G[a][2 * m + 1], w = G[b][2 * (m - d)], z = G[b][2 * (m - d) + 1]; x += u * w + v * z; y += v * w - u * z; } return [x, y]; };
                const di = [0, 1].map(a => inv(rac(so(fo(F(cor(a, a, 0)[0]), h2), sg[a]))));
                for (let a = 0; a < 2; a++) {
                    for (let b = 0; b <= a; b++) {
                        const f = fo(fo(di[a], di[b]), h2) * 131072; for (let d = a === b ? 0 : 1 - na; d < na; d++) {
                            const un = a === b && !d, [x, y] = un ? [0, 0] : cor(a, b, d), re = un ? 131072 : sat(rnd(F(x) * f), 131071), im = un ? 0 : sat(rnd(F(y) * f), 131071);
                            for (let i = Math.max(0, d); i < Math.min(na, na + d); i++) { const u = 2 * (a * na + i), v = 2 * (b * na + i - d); A[u * n + v] = re; A[(u + 1) * n + v + 1] = re; A[(u + 1) * n + v] = im; if (!un) { A[u * n + v + 1] = -im; } }
                        }
                    }
                }
                const hr = rac(h2), b = new Float64Array(n); for (let a = 0; a < 2; a++) { const f = fo(di[a], hr) * 131072; for (let i = 0; i < na; i++) { const l = i + A0 - L0, u = 2 * (a * na + i), ok = l >= 0 && l < nl; b[u] = ok ? sat(rnd(G[a][2 * l] * f), 131071) : 0; b[u + 1] = ok ? sat(rnd(G[a][2 * l + 1] * f), 131071) : 0; } }
                const iv = new Float64Array(n), b0 = b.slice(); K.cholesky(A, n, iv); K.descendre(A, n, iv, b); K.remonter(A, n, iv, b); let m = 0; for (let x = 0; x < n; x++) { m += b[x] * b0[x]; } const mu = Math.max(MUN, Math.min(MUX, F(m * p2(-34))));
                let mx = 0; for (let x = 0; x < n; x++) { b[x] = fo(b[x], di[x < D ? 0 : 1]); mx = Math.max(mx, Math.abs(b[x])); } let ex = 0; while (mx && mx * p2(ex) < 65536) { ex++; } while (mx * p2(ex) >= 131072) { ex--; } return { w: Int32Array.from(b, v => rnd(v * p2(ex))), ech: RAC2 * p2(-ex - 17), mu };
            };
            // un symbole à la fois ; l'énergie des symboles sort des mêmes produits que la corrélation
            P.apprendre = function (k0, la) {
                vu('suivi du canal'); const { nl, nb, g, V, st, Z } = this, a0 = k0 + A0 + PAD, e = [0, 0], d = [0, 1].map(() => new Float64Array(2 * nl)); let q = 0;
                for (let k = a0; k < a0 + nb; k++) {
                    const h = this.h[k]; for (let a = 0; a < 2; a++) {
                        const c = g[a], w = d[a]; let x = 0, y = 0, p = 2 * (k - L0); for (let l = 0; l < nl; l++, p -= 2) { x += c[2 * l] * st[p] - c[2 * l + 1] * st[p + 1]; y += c[2 * l] * st[p + 1] + c[2 * l + 1] * st[p]; }
                        const u = V[a][0][k] - ar(ar(x, 12) * h, GU), v = V[a][1][k] - ar(ar(y, 12) * h, GU); e[a] += u * u + v * v; p = 2 * (k - L0); for (let l = 0; l < nl; l++, p -= 2) { const s = ar(st[p] * h, 12), z = ar(st[p + 1] * h, 12); w[2 * l] += u * s + v * z; w[2 * l + 1] += v * s - u * z; if (!a && l === -L0) { q += s * s + z * z; } }
                    }
                }
                const qq = F(q); this.W = so(fo(1 - la, this.W), qq); if (!this.W) { return; } const iw = inv(this.W) * UG; for (let a = 0; a < 2; a++) { for (let v = 0; v < 2; v++) { Z[2 * a + v] = so(Z[2 * a + v], so(F(d[a][4 + v]) * UG, fo(F(g[a][4 + v]), qq))); } } Z[4] = so(Z[4], qq);
                for (let a = 0; a < 2; a++) { for (let l = 0; l < 2 * nl; l++) { g[a][l] = !this.ega && (l >> 1) + L0 ? 0 : sat(g[a][l] + rnd(F(d[a][l]) * iw), 131071); } } const m = e.map(v => fo(F(v), this.INB)), lr = Math.max(la, 0.015625); this.R = this.R ? this.R.map((v, a) => so(v, fo(lr, so(m[a], -v)))) : m;
            };
        }
    };
    const NOMS = ['filtres', 'debut', 'pile', 'sommes', 'apex', 'etages'];
    // modules d'un récepteur : ceux de la page 0.13, plus les greffes demandées ; vu(nom) : appelé à chaque passage dans un calcul greffé
    function monter(src, choix, vu) {
        const r = {}, a = n => choix.includes(n), charger = (n, prep) => { new Function('window', 'module', prep ? prep(src[n]) : src[n])(r, undefined); }, passe = vu || (() => { }); charger('ref'); charger('ptx'); charger('prcal'); const K = r.NBTVPRCAL;
        if (a('unite')) { const c = (n, f) => (...v) => { passe(n); return f(...v); }; Object.assign(K, { F: normal, inv: c('quotient', inverse), rac: c('racine', racineC), fo: c('produit', produit), so: c('somme', somme), rnd: entier, atanE: c('arc tangente', angle), cholesky: c('système', cholesky), descendre: (A, n, iv, b) => resoudreT(A, n, iv, b, true), remonter: (A, n, iv, b) => resoudreT(A, n, iv, b, false) }); }
        if (a('table')) { K.sinE = sinT; K.cosE = cosT; }
        charger('prxe'); const t = a('table') ? { hann: HANNT, cos400: COST } : { hann: Int32Array.from({ length: 1024 }, (_, i) => Math.round(65535 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / 1024)))), cos400: r.NBTVPTX.COSINUS };
        for (const n of NOMS) { if (a(n)) { greffes[n](r, t, passe); } }
        charger('pcod', a('idct') ? s => { const m = 'function idct(b) {'; if (s.split(m).length !== 2) { throw new Error('nbtv_pcod.js : idct introuvable'); } r.IDCT = idct; return s.replace(m, 'function idct(b) { racine.IDCT(b); } function idctPage(b) {'); } : null); return r;
    }

    // ================================================================== textes de l'écran
    // mémoire de caractères : textes fixes écrits une fois, champs de longueur fixe réécrits ; un champ trop long est coupé, trop court est complété par des blancs
    const code = t => Array.from(t, c => (c === 'é' ? 126 : c.charCodeAt(0)));
    // nombre : binaire → décimal par décalages, 17 pas ; signe, un chiffre après le point au besoin
    function nombre(v, plus, dec) {
        let b = Math.abs(v), d = 0; if (b > 99999) { b = 99999; } for (let i = 16; i >= 0; i--) { for (let k = 0; k < 20; k += 4) { if (((d >> k) & 15) > 4) { d += 3 << k; } } d = (d << 1) | ((b >> i) & 1); }
        const o = v < 0 ? [45] : plus ? [43] : []; let sorti = false; for (let k = 4; k >= 0; k--) { const c = (d >> (4 * k)) & 15; if (dec && !k) { o.push(46); } if (c || sorti || !k || (dec && k === 1)) { o.push(48 + c); sorti = true; } } return o;
    }
    // écart en dixièmes de hertz : w × 15 625, par décalages et additions
    function dixiemes(w) { let a = 0; for (let i = 13; i >= 0; i--) { a = 2 * a + ((15625 >> i) & 1 ? w : 0); } return Math.floor((a + 16777216) / 33554432); }
    class Textes {
        constructor(police) { this.M = new Uint8Array(512).fill(32); this.P = police; this.L = []; this.p = 0; }
        // morceaux : texte fixe, ou longueur d'un champ ; rend la place de chaque champ
        ligne(x, y, c, g, morceaux) { const a = this.p, o = []; for (const m of morceaux) { if (typeof m === 'number') { o.push([this.p, m]); this.p += m; } else { for (const k of code(m)) { this.M[this.p++] = k; } } } if (this.p > 512) { throw new Error('mémoire de caractères pleine'); } this.L.push({ x, y, c, g, a, n: this.p - a }); return o; }
        champ([a, n], v, droite) { const t = typeof v === 'string' ? code(v) : v; for (let i = 0; i < n; i++) { const k = droite ? i - n + t.length : i; this.M[a + i] = k >= 0 && k < t.length ? t[k] : 32; } }
        // peinture ligne d'écran par ligne d'écran ; point(x, y, couleur)
        peindre(point) {
            for (let y = 0; y < 576; y++) { for (const { x, y: y0, c, g, a, n } of this.L) { const j = y - y0; if (j < 0 || j >= 16 * g) { continue; } for (let i = 0; i < n; i++) { let d = this.P[16 * (this.M[a + i] - 32) + (g === 2 ? j >> 1 : j)]; for (let q = 0; q < 8; q++, d <<= 1) { if (d & 128) { for (let h = 0; h < g; h++) { point(x + g * (8 * i + q) + h, y, c); } } } } } }
        }
    }
    const TAILLES = ['64 X 48', '128 X 96', '192 X 144', '320 X 240'], ETATS = { 'apex faible': 'APEX FAIBLE', 'apex lu': 'APEX LU', 'image fixe': 'IMAGE FIXE', film: 'FILM' };
    // s : état du récepteur, comme pour composer() ; police : 96 dessins 8 x 16
    function textesReception(s, police, titre) {
        const T = new Textes(police), cn = v => (v === null ? code('---') : nombre(Math.floor((v + 5) / 10), false, false).concat(code(' DB'))), ec = nombre(dixiemes(s.w), true, true).concat(code(' HZ'));
        if (s.etat === 'film' && s.n >= 0) { if (s.age < 10) { T.ligne(40, 20, 2, 1, [titre]); T.ligne(40, 540, 4, 1, ['FILM']); const [a, b, c] = T.ligne(104, 540, 2, 1, [15, 'C/N ', 10, 'ECART ', 12]); T.champ(a, TAILLES[s.n]); T.champ(b, cn(s.cn)); T.champ(c, ec); } return T; }
        T.ligne(96, 44, 2, 1, [titre]); const [g] = T.ligne(220, 324, 3, 1, [9]); T.champ(g, TAILLES[s.n === 2 ? 2 : 3]); T.ligne(472, 180, 3, 1, [TAILLES[1]]); T.ligne(444, 324, 3, 1, [TAILLES[0]]);
        const [e] = T.ligne(96, 360, 4, 2, [11]); T.champ(e, ETATS[s.etat]); const [r] = T.ligne(344, 360, 2, 2, ['C/N  ', 10]); T.champ(r, cn(s.cn)); T.ligne(96, 410, 3, 1, ['IMAGE        FENETRE   ETAT']);
        for (let i = 0; i < 4; i++) { const [d, l] = T.ligne(96, 430 + 20 * i, s.lus[i] ? 2 : 4, 1, [TAILLES[i].padEnd(13), 6, '    ', 17]); T.champ(d, s.actif[i] ? nombre(Math.max(1, Math.floor(s.duree[i] + 0.5)), false, false).concat(code(' S')) : '-', true); T.champ(l, s.lus[i] ? 'LUE' : s.actif[i] ? 'ADDITION EN COURS' : 'EN ATTENTE'); }
        const [w] = T.ligne(96, 522, 3, 1, ['ECART ', 12]); T.champ(w, ec); return T;
    }
    // écran « rien reçu » ; c : { sec, x, hz, vu } ; police : 5 x 7, points doublés en hauteur, rangée comme l'autre
    function policeRien(P) { const o = new Uint8Array(1536); for (const k in P) { const p = P[k].split(' ').map(h => parseInt(h, 16)), a = 16 * (code(k)[0] - 32); for (let j = 0; j < 14; j++) { o[a + j] = p[j >> 1] << 2; } } return o; }
    function textesRien(c, police) {
        const T = new Textes(police); for (let f = -7; f <= 7; f++) { const t = f ? String(f) : '0 kHz'; T.ligne(377 + Math.round(f * 44.4) - 4 * t.length, 524, 3, 1, [t]); } const [s] = T.ligne(50, 258, 5, 1, [2, ' s sur 60']); T.champ(s, nombre(c.sec, false, false), true);
        if (c.vu) { const v = nombre(c.hz, false, false).concat(code(' Hz')), [h] = T.ligne(c.x > 630 ? c.x - 6 - 8 * v.length : c.x + 6, 276, 6, 1, [v.length]); T.champ(h, v); }
        T.ligne(64, 554, 7, 1, ['canal de 15 kHz additionné']); T.ligne(308, 554, 7, 1, ["sur la largeur de l'apex"]); T.ligne(536, 554, 7, 1, ['centre calculé']); return T;
    }
    // page nbtv_prx.html : avant nbtv_prxe.js, l'unité de calcul et la table ; après lui, les greffes
    function calculs(r) { Object.assign(r.NBTVPRCAL, { F: normal, inv: inverse, rac: racineC, fo: produit, so: somme, rnd: entier, atanE: angle, sinE: sinT, cosE: cosT, cholesky, descendre: (A, n, iv, b) => resoudreT(A, n, iv, b, true), remonter: (A, n, iv, b) => resoudreT(A, n, iv, b, false) }); }
    function recepteur(r) { for (const n of NOMS) { greffes[n](r, { hann: HANNT, cos400: COST }, () => { }); } }
    racine.NBTVPALGO = { calculs, recepteur, VERSION, TS, HANNT, COST, cos8, normal, produit, somme, inverse, racineC, entier, angle, idct, NOMS, monter, textesReception, textesRien, policeRien };
})(self);
