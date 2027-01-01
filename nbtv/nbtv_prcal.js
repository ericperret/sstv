/*******************************************************************************
 * Nom        : nbtv_prcal.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : calcul en entiers du récepteur NBTV « poupées » : arrondis, tables,
 *              système linéaire, décodeurs ; référence du VHDL, au bit près
 *              deux sortes de nombres seulement :
 *                entiers signés ; les sommes de produits sont exactes
 *                scalaires R18 : mantisse de 18 bits (bit de tête compris) et
 *                exposant, arrondi au plus proche, égalité au pair ; chaque
 *                opération est arrondie séparément
 *              primitives reprises de nbtv_rxe.js 0.4 (blocs nbtv_rcal, nbtv_rsol,
 *              nbtv_rdec et nbtv_rrsd déjà validés)
 * Auteur     : Eric PERRET
 * Date       : 2026-12-28
 * Version    : 0.2
 * Plateforme : navigateur ou Node.js, sans librairie ; nbtv_ptx.js 1.1,
 *              nbtv_ref.js 0.13 (mots RS)
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-28  création
 *              0.2  2026-12-30  verdict de chaque mot Reed-Solomon
 ******************************************************************************/
(function (racine) {
    'use strict';
    const enNode = typeof module !== 'undefined' && module.exports, VERSION = '0.2', T = enNode ? require('./nbtv_ptx.js') : racine.NBTVPTX, N = enNode ? require('./nbtv_ref.js') : racine.NBTV;
    // ------------------------------------------------------------------ arrondis
    const P2 = Float64Array.from({ length: 201 }, (_, i) => Math.pow(2, i - 100)), p2 = e => P2[e + 100];
    const rnd = x => Math.floor(x + 0.5), ar = (x, s) => Math.floor(x * P2[100 - s] + 0.5), sat = (x, m) => (x > m ? m : x < -m ? -m : x);
    const _f = new Float64Array(1), _u = new Uint32Array(_f.buffer);
    const F = x => { _f[0] = x; let h = _u[1]; const r = h & 7; h -= r; if (r > 4 || (r === 4 && (_u[0] || (h & 8)))) { h += 8; } _u[1] = h; _u[0] = 0; return _f[0]; };
    const inv = x => F(1 / x), rac = x => F(Math.sqrt(x)), fo = (a, b) => F(a * b), so = (a, b) => F(a + b);
    // entiers ramenés à 18 bits signés, exposant commun : v = mot · 2^e
    const cadrer = X => { let m = 0; for (const v of X) { const a = Math.abs(v); if (a > m) { m = a; } } let e = 0; while (m * p2(-e) >= 131072) { e++; } while (m && m * p2(-e) < 65536) { e--; } return { x: Int32Array.from(X, v => sat(ar(v, e), 131071)), e }; };
    // tirage pour les arrondis des sommes : registre à décalage de 32 bits (13, 17, 5) ; sortie : de 0 à 255
    class Tirage { constructor(g) { this.s = g >>> 0; } pas() { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s >>> 0; return this.s >>> 24; } }
    // ------------------------------------------------------------------ sinus : 4 096 points, 18 bits ; un tour = 2^32
    const TOUR = 4294967296, SIN = Float64Array.from({ length: 4096 }, (_, i) => Math.round(131071 * Math.sin(2 * Math.PI * i / 4096)));
    const ips = ph => ((ph + 0x80000) >>> 20) & 4095, sinE = ph => SIN[ips(ph)], cosE = ph => SIN[(ips(ph) + 1024) & 4095], tourE = x => x - TOUR * Math.floor(x / TOUR + 0.5);
    // arc tangente : CORDIC, 20 bits, 20 rotations → tour = 2^32
    const ATN = Array.from({ length: 20 }, (_, i) => Math.round(Math.atan(Math.pow(2, -i)) / (2 * Math.PI) * TOUR));
    function atanE(y, x) {
        const m = Math.max(Math.abs(x), Math.abs(y)); if (!m) { return 0; }
        let e = 0; while (m * p2(-e) >= 524288) { e++; } while (m * p2(-e) < 262144) { e--; }
        let a = ar(x, e), b = ar(y, e), t = 0; if (a < 0) { t = b >= 0 ? TOUR / 2 : -TOUR / 2; a = -a; b = -b; }
        for (let i = 0; i < 20; i++) { const u = a >> i, v = b >> i; if (b >= 0) { a += v; b -= u; t += ATN[i]; } else { a -= v; b += u; t -= ATN[i]; } }
        return tourE(t);
    }
    // logarithme népérien : table de 256 points sur la mantisse, pas de 1/1 024
    const LN = Int32Array.from({ length: 256 }, (_, i) => Math.round(1024 * Math.log(1 + (i + 0.5) / 256))), LN2 = Math.round(1024 * Math.LN2);
    const lnE = x => { let e = 0; while (x >= 2) { x /= 2; e++; } while (x < 1) { x *= 2; e--; } return e * LN2 + LN[Math.floor((x - 1) * 256)]; };
    const dbE = x => ar(lnE(x) * 44472, 20);              // en dixièmes de dB
    // ------------------------------------------------------------------ système linéaire réel symétrique, diagonale unité (1 = 2^17), triangle bas
    const UW = 131072, PIVOT = 524288;
    function cholesky(A, n, iv) {
        for (let j = 0; j < n; j++) {
            const oj = j * n; let s = UW * UW; for (let k = 0; k < j; k++) { s -= A[oj + k] * A[oj + k]; }
            const v = inv(rac(F(s > PIVOT ? s : PIVOT))); iv[j] = v;
            for (let i = j + 1; i < n; i++) { const oi = i * n; let t = A[oi + j] * UW; for (let k = 0; k < j; k++) { t -= A[oi + k] * A[oj + k]; } A[oi + j] = Math.floor(F(t) * v + 0.5); }
        }
    }
    function descendre(A, n, iv, b) { for (let i = 0; i < n; i++) { const o = i * n; let t = b[i] * UW; for (let k = 0; k < i; k++) { t -= A[o + k] * b[k]; } b[i] = sat(Math.floor(F(t) * iv[i] + 0.5), 524287); } }
    function remonter(A, n, iv, b) { for (let i = n - 1; i >= 0; i--) { let t = b[i] * UW; for (let k = i + 1; k < n; k++) { t -= A[k * n + i] * b[k]; } b[i] = sat(Math.floor(F(t) * iv[i] + 0.5), 524287); } }
    // ------------------------------------------------------------------ vraisemblances : pas de 1/8, ± 240 (± 30), positives pour le bit 0
    const ML = 240, UX = 4096, TH = Int32Array.from({ length: ML + 1 }, (_, i) => Math.round(UX * Math.tanh(i / 16))), LOGE = Int32Array.from({ length: 41 }, (_, i) => Math.round(8 * Math.log1p(Math.exp(-i / 8))));
    const thE = l => (l >= 0 ? TH[l > ML ? ML : l] : -TH[-l > ML ? ML : -l]), mxs = (a, b) => { const d = a > b ? a - b : b - a; return (a > b ? a : b) + (d > 40 ? 0 : LOGE[d]); };
    // vraisemblance de la somme modulo 2 de deux bits
    const plus = (x, y) => mxs(0, x + y) - mxs(x, y);
    // ------------------------------------------------------------------ convolutif K = 7 ; état : 6 bits, le plus récent en tête
    const par = v => { v ^= v >> 4; v ^= v >> 2; v ^= v >> 1; return v & 1; };
    const TRL = (() => { const nx = new Uint8Array(128), sx = new Uint8Array(128); for (let e = 0; e < 64; e++) { for (let u = 0; u < 2; u++) { const r = (u << 6) | e; let v = 0; for (let b = 0; b < 7; b++) { v |= ((r >> b) & 1) << (6 - b); } nx[2 * e + u] = r >> 1; sx[2 * e + u] = 2 * par(v & 0o133) + par(v & 0o171); } } return { nx, sx }; })();
    // décodeur souple max-log à fenêtres : utile 128, amorce 64 ; L : 2 valeurs par bit → { ext, bits }
    const DF1 = 128, DA = 64;
    function souple(L, nInfo) {
        const n = nInfo + 6, nx = TRL.nx, sx = TRL.sx, MIN = -1e6, ext = new Int32Array(2 * n), bits = new Uint8Array(nInfo), g4 = new Int32Array(4), A = new Int32Array(64 * (DF1 + 1)).fill(MIN), B = new Int32Array(64), C = new Int32Array(64); A[0] = 0;
        const br = i => { const a = L[2 * i], b = L[2 * i + 1]; g4[0] = a + b; g4[1] = a - b; g4[2] = -a + b; g4[3] = -a - b; };
        const recul = (i, o) => {
            br(i); const um = i < nInfo ? 2 : 1; let x0 = MIN * 3, x1 = x0, y0 = x0, y1 = x0, u0 = x0, u1 = x0, mx = MIN * 3;
            for (let e = 0; e < 64; e++) { let w = MIN; for (let u = 0; u < um; u++) { const t = 2 * e + u, c = sx[t], v = B[nx[t]] + g4[c]; if (v > w) { w = v; } if (o >= 0) { const z = v + A[o + e]; if (c & 2) { if (z > x1) { x1 = z; } } else if (z > x0) { x0 = z; } if (c & 1) { if (z > y1) { y1 = z; } } else if (z > y0) { y0 = z; } if (u) { if (z > u1) { u1 = z; } } else if (z > u0) { u0 = z; } } } C[e] = w; if (w > mx) { mx = w; } }
            for (let e = 0; e < 64; e++) { B[e] = Math.max(MIN, C[e] - mx); }
            if (o >= 0) { ext[2 * i] = sat(Math.floor((x0 - x1) / 2), 2047) - L[2 * i]; ext[2 * i + 1] = sat(Math.floor((y0 - y1) / 2), 2047) - L[2 * i + 1]; if (i < nInfo) { bits[i] = u1 > u0 ? 1 : 0; } }
        };
        for (let d = 0; d < n; d += DF1) {
            const f = Math.min(n, d + DF1), h = Math.min(n, f + DA);
            for (let i = d; i < f; i++) {
                br(i); const o = 64 * (i - d), q = o + 64, um = i < nInfo ? 2 : 1; let mx = MIN * 3; for (let e = 0; e < 64; e++) { A[q + e] = MIN; }
                for (let e = 0; e < 64; e++) { const m = A[o + e]; for (let u = 0; u < um; u++) { const t = 2 * e + u, v = m + g4[sx[t]], g = q + nx[t]; if (v > A[g]) { A[g] = v; if (v > mx) { mx = v; } } } }
                for (let e = 0; e < 64; e++) { A[q + e] = Math.max(MIN, A[q + e] - mx); }
            }
            if (h === n) { B.fill(MIN); B[0] = 0; } else { B.fill(0); }
            for (let i = h - 1; i >= d; i--) { recul(i, i < f ? 64 * (i - d) : -1); }
            A.copyWithin(0, 64 * (f - d), 64 * (f - d) + 64);
        }
        return { ext, bits };
    }
    // décodeur dur à fenêtres : 64 bits utiles, remontée depuis le meilleur état 128 pas plus loin
    const VF = 64, VA = 128;
    function viterbi(L, nInfo) {
        const n = nInfo + 6, S = new Uint8Array(64 * n), M = new Uint8Array(n + 1), out = new Uint8Array(nInfo); let A = new Int32Array(64).fill(-1e6), B = new Int32Array(64); A[0] = 0;
        for (let i = 0; i < n; i++) {
            const x = L[2 * i], y = L[2 * i + 1]; let mx = -1e9, me = 0;
            for (let e = 0; e < 64; e++) { const a = (e << 1) & 63, b = a | 1, u = e >> 5, ga = TRL.sx[2 * a + u], gb = TRL.sx[2 * b + u], ma = A[a] + (ga & 2 ? -x : x) + (ga & 1 ? -y : y), mb = A[b] + (gb & 2 ? -x : x) + (gb & 1 ? -y : y); if (mb > ma) { B[e] = mb; S[64 * i + e] = 1; } else { B[e] = ma; } if (B[e] > mx) { mx = B[e]; me = e; } }
            for (let e = 0; e < 64; e++) { B[e] = Math.max(-1e6, B[e] - mx); } M[i + 1] = me; const t = A; A = B; B = t;
        }
        for (let d = 0; d < nInfo; d += VF) { const f = Math.min(nInfo, d + VF), h = Math.min(n, f + VA); let e = h === n ? 0 : M[h]; for (let i = h - 1; i >= d; i--) { if (i < f) { out[i] = e >> 5; } e = ((e << 1) & 63) | S[64 * i + e]; } }
        return out;
    }
    // ------------------------------------------------------------------ accumulateur : bit émis = somme modulo 2 des bits codés
    //   L : bits émis, La : bits codés (a priori) → apport sur les bits codés ; valeurs internes sur 11 bits
    const MD = 1023;
    function accumulateur(L, La) {
        const n = L.length, H = new Int32Array(n), ext = new Int32Array(n); let h = MD, r = 0; for (let k = 0; k < n; k++) { h = H[k] = sat(plus(h, La[k]) + L[k], MD); }
        for (let k = n - 1; k >= 0; k--) { const u = sat(L[k] + r, MD); ext[k] = plus(k ? H[k - 1] : MD, u); r = plus(La[k], u); } return ext;
    }
    // ------------------------------------------------------------------ étage : vraisemblances des bits émis → bits utiles ; apport du convolutif compté aux 3/4
    const STG = T.ETAGES.map(e => { const octets = e.bits / 8, rsw = []; for (let r = octets; r > 0 && !e.crc; r -= 188) { rsw.push(Math.min(188, r) + 16); } const nInfo = e.crc ? e.bits + 16 : 8 * (octets + 16 * rsw.length), n2 = 2 * (nInfo + 6), rang = new Int32Array(n2).fill(-1); let a = 0, k = 0; for (let i = 0; i < n2; i++) { a += e.m; if (a >= n2) { a -= n2; rang[i] = e.p[k++]; } } return { e, nInfo, n2, rang, geo: { rsw, PL: e.bits, KHP: nInfo } }; });        // rang : place de chaque bit convolutif dans l'émission, −1 : poinçonné
    const crcJuste = b => { let c = 0xFFFF; for (const v of b) { const h = (c >> 15) ^ v; c = (c << 1) & 0xFFFF; if (h) { c ^= 0x1021; } } return c === 0; };
    function finir(s, bits) { const d = T.disperser(bits); if (s.e.crc) { return { ok: crcJuste(d), info: d.slice(0, s.e.bits), corriges: 0 }; } const r = N.rsDetrame(d, s.geo); return { ok: !r.echecs, info: r.info, corriges: r.octets, justes: r.justes }; }
    function decoder(i, L) {
        const s = STG[i], X = new Int32Array(s.n2), range = V => { for (let k = 0; k < s.n2; k++) { X[k] = s.rang[k] < 0 ? 0 : sat(V[s.rang[k]], ML); } }; let r;
        if (!s.e.acc) { range(L); r = finir(s, viterbi(X, s.nInfo)); r.tours = 1; return r; }
        const La = new Int32Array(s.e.m); for (let t = 1; t <= 12; t++) { range(accumulateur(L, La)); const d = souple(X, s.nInfo); r = finir(s, d.bits); r.tours = t; if (r.ok) { break; } for (let k = 0; k < s.n2; k++) { if (s.rang[k] >= 0) { La[s.rang[k]] = sat((3 * d.ext[k]) >> 2, ML); } } } return r;
    }
    const M = { VERSION, p2, rnd, ar, sat, F, inv, rac, fo, so, cadrer, dbE, Tirage, TOUR, SIN, ATN, LN, sinE, cosE, tourE, atanE, lnE, UW, cholesky, descendre, remonter, ML, UX, TH, thE, LOGE, mxs, plus, TRL, souple, viterbi, accumulateur, STG, finir, decoder };
    if (enNode) { module.exports = M; } else { racine.NBTVPRCAL = M; }
})(typeof window !== 'undefined' ? window : this);
