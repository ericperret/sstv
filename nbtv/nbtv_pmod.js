/*******************************************************************************
 * Nom        : nbtv_pmod.js
 * Projet     : JPEG2DVB - NBTV numérique bande étroite
 * Objet      : modem NBTV « poupées » (calcul flottant, pour nbtv_poupees.html)
 *                pic      GMSK BT 0,5 à 1 600 bauds, 2 kHz, 30 % de la puissance ; porte
 *                         la vignette ; 24 repères connus de 4 symboles par seconde pour
 *                         trouver l'heure et la fréquence et suivre le canal
 *                socle    QPSK 5 kbauds sur une sous-porteuse à 4 kHz (15 kHz en tout)
 *                côté 1   QPSK 10 kbauds sur une sous-porteuse à 17 kHz
 *                côté 2   QPSK 25 kbauds sur une sous-porteuse à 38,5 kHz
 *              socle et côtés, avec leurs propres repères, sont ajoutés à la phase du
 *              pic : amplitude constante, même contenu de part et d'autre du pic ;
 *              chaque moitié est lue à part et pesée selon son niveau et son bruit
 *              émission continue, trame de 1 s ; convolutif K = 7 poinçonné + mélange,
 *              RS(204,188) (pic : CRC 16)
 *              canal : bruit, trajet direct et réflexions, écho, vitesse, décalage de
 *              fréquence, brouilleur
 * Auteur     : Eric PERRET
 * Date       : 2026-12-29
 * Version    : 0.7
 * Plateforme : navigateur ou Node.js, sans librairie ; nbtv_ref.js 0.13
 * Licence    : CC BY-NC 4.0
 * Historique : 0.1  2026-12-27  création
 *              0.2  2026-12-27  pic pilote de 2 kHz, socle sur sous-porteuse, moitiés
 *                               lues séparément, brouilleur
 *              0.3  2026-12-27  émission continue, repères répartis dans chaque étage,
 *                               recherche du signal, écho et vitesse ; pic à 30 %
 *              0.4  2026-12-27  mélange des bits par formule, sans table
 *              0.5  2026-12-27  côté 1 plus fort de 5 dB, amplitude du socle ajustée
 *              0.6  2026-12-28  lecture découpée (filtrage, puis décodage) pour additionner
 *                               plusieurs secondes ; canal du pic retourné pour la moitié
 *                               gauche ; heure d'arrivée et écart d'horloge
 *              0.7  2026-12-29  trajet direct : Doppler entier
 ******************************************************************************/
(function (racine) {
    'use strict';
    const enNode = typeof module !== 'undefined' && module.exports, N = enNode ? require('./nbtv_ref.js') : racine.NBTV, VERSION = '0.7';
    const PI2 = 2 * Math.PI, FS = 200000, SPS = 125, NSY = 1600, BP = 1000, B0 = 5504, B1 = 9400, B2 = 30080, V1 = 0.107, V2 = 0.05, RET = 480;       // RET : retard commun des étages dans l'émission
    const alea = g => { let s = g >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
    const melange = (m, [f1, f2]) => { const p = new Int32Array(m); let r = 0, d = f1 + f2; for (let i = 0; i < m; i++) { p[i] = r; r = (r + d) % m; d = (d + 2 * f2) % m; } return p; };        // rang f1·i + f2·i² modulo m
    // ------------------------------------------------------------------ codage d'un bloc : octets utiles → mots RS → convolutif poinçonné
    const geo = b => { const o = b / 8, rsw = []; for (let r = o; r > 0; r -= 188) { rsw.push(Math.min(188, r) + 16); } return { rsw, PL: b, KHP: 8 * (o + 16 * rsw.length) }; };
    const par = v => { v ^= v >> 4; v ^= v >> 2; v ^= v >> 1; return v & 1; }, SORT = Uint8Array.from({ length: 128 }, (_, r) => 2 * par(r & 0o133) + par(r & 0o171));
    const garde = (i, m, t) => Math.floor((i + 1) * m / t) !== Math.floor(i * m / t);
    function conv(bits, m) { const n = bits.length + 6, o = new Uint8Array(m); let r = 0, k = 0; for (let i = 0; i < n; i++) { r = ((r << 1) | (i < bits.length ? bits[i] : 0)) & 127; const s = SORT[r]; if (garde(2 * i, m, 2 * n)) { o[k++] = s >> 1; } if (garde(2 * i + 1, m, 2 * n)) { o[k++] = s & 1; } } return o; }
    function depoinconner(L, n) { const m = L.length, o = new Float64Array(2 * n); let k = 0; for (let i = 0; i < 2 * n; i++) { if (garde(i, m, 2 * n)) { o[i] = L[k++]; } } return o; }
    // vraisemblances positives : bit 0
    function viterbi(L, nu) {
        const n = nu + 6, X = depoinconner(L, n), dec = new Uint8Array(n * 64), g = new Float64Array(4); let a = new Float64Array(64).fill(-1e30), b = new Float64Array(64); a[0] = 0;
        for (let i = 0; i < n; i++) {
            const x = X[2 * i], y = X[2 * i + 1]; g[0] = x + y; g[1] = x - y; g[2] = y - x; g[3] = -x - y;
            for (let e = 0; e < 64; e++) { const u = e & 1, p0 = e >> 1, p1 = p0 | 32, m0 = a[p0] + g[SORT[(p0 << 1) | u]], m1 = a[p1] + g[SORT[(p1 << 1) | u]]; if (m1 > m0) { b[e] = m1; dec[64 * i + e] = 1; } else { b[e] = m0; } } [a, b] = [b, a];
        }
        const o = new Uint8Array(n); let e = 0; for (let i = n - 1; i >= 0; i--) { o[i] = e & 1; e = (e >> 1) | (dec[64 * i + e] ? 32 : 0); } return o.subarray(0, nu);
    }
    const JT = Float64Array.from({ length: 512 }, (_, i) => Math.log(1 + Math.exp(-(i + 0.5) / 64))), jac = (a, b) => { const d = a - b; return d > 0 ? (d < 8 ? a + JT[(d * 64) | 0] : a) : (d > -8 ? b + JT[(-d * 64) | 0] : b); };
    // décodeur à sorties souples du convolutif : L (m valeurs) → ext (m valeurs), bits utiles
    function souple(L, nu) {
        const n = nu + 6, X = depoinconner(L, n), A = new Float64Array((n + 1) * 64).fill(-1e9), g = new Float64Array(4), E = new Float64Array(2 * n), bits = new Uint8Array(nu); A[0] = 0;
        const G = i => { const x = X[2 * i] / 2, y = X[2 * i + 1] / 2; g[0] = x + y; g[1] = x - y; g[2] = y - x; g[3] = -x - y; };
        for (let i = 0; i < n; i++) { G(i); const o = 64 * i, q = o + 64; let mx = -1e30; for (let e = 0; e < 64; e++) { const u = e & 1, p = e >> 1, v = jac(A[o + p] + g[SORT[(p << 1) | u]], A[o + p + 32] + g[SORT[((p + 32) << 1) | u]]); A[q + e] = v; if (v > mx) { mx = v; } } for (let e = 0; e < 64; e++) { A[q + e] -= mx; } }
        let B = new Float64Array(64).fill(-1e9), C = new Float64Array(64); B[0] = 0; const S = new Float64Array(4);
        for (let i = n - 1; i >= 0; i--) {
            G(i); const o = 64 * i, u1 = i < nu ? 1 : 0; S.fill(-1e30); C.fill(-1e30); let b0 = -1e30, b1 = -1e30, mx = -1e30;
            for (let p = 0; p < 64; p++) { for (let u = 0; u <= u1; u++) { const s = SORT[(p << 1) | u], w = g[s] + B[((p << 1) | u) & 63], v = A[o + p] + w; C[p] = u ? jac(C[p], w) : w; S[s] = jac(S[s], v); if (u) { if (v > b1) { b1 = v; } } else if (v > b0) { b0 = v; } } if (C[p] > mx) { mx = C[p]; } }
            for (let p = 0; p < 64; p++) { C[p] -= mx; } [B, C] = [C, B]; if (i < nu) { bits[i] = b1 > b0 ? 1 : 0; }
            E[2 * i] = jac(S[0], S[1]) - jac(S[2], S[3]) - X[2 * i]; E[2 * i + 1] = jac(S[0], S[2]) - jac(S[1], S[3]) - X[2 * i + 1];
        }
        const ext = new Float64Array(L.length); let k = 0; for (let i = 0; i < 2 * n; i++) { if (garde(i, L.length, 2 * n)) { ext[k++] = E[i]; } } return { ext, bits };
    }
    const crc16 = b => { let c = 0xFFFF; for (const v of b) { c = ((c << 1) ^ (((c >> 15) ^ v) & 1 ? 0x1021 : 0)) & 0xFFFF; } return c; };
    class Bloc {                                       // b bits utiles → m bits transmis ; crc : CRC 16 au lieu des mots RS
        constructor(b, m, f, crc) { this.b = b; this.m = m; this.crc = crc; this.geo = crc ? { KHP: b + 16 } : geo(b); this.p = melange(m, f); }
        coder(info) { let u; if (this.crc) { u = new Uint8Array(this.b + 16); u.set(info); const c = crc16(info); for (let i = 0; i < 16; i++) { u[this.b + i] = (c >> (15 - i)) & 1; } } else { u = N.rsTrame(info, this.geo); } const c = conv(N.disperser(u), this.m), o = new Uint8Array(this.m); for (let i = 0; i < this.m; i++) { o[this.p[i]] = c[i]; } return o; }
        ranger(L) { const o = new Float64Array(this.m); for (let i = 0; i < this.m; i++) { o[i] = L[this.p[i]]; } return o; }
        melanger(L) { const o = new Float64Array(this.m); for (let i = 0; i < this.m; i++) { o[this.p[i]] = L[i]; } return o; }
        finir(bits) { const d = N.disperser(bits); if (this.crc) { const info = d.slice(0, this.b); let c = 0; for (let i = 0; i < 16; i++) { c = 2 * c + d[this.b + i]; } return { info, ok: c === crc16(info) }; } const r = N.rsDetrame(d, this.geo); return { info: r.info, ok: !r.echecs }; }
        // égaliseur ou accumulateur (a priori → apport) et décodeur souple, en boucle
        boucler(inner, tours) { let La = new Float64Array(this.m), r = null, t = 0; while (t < tours) { const d = souple(this.ranger(inner(La)), this.geo.KHP); t++; r = this.finir(d.bits); if (r.ok) { break; } La = this.melanger(d.ext); } r.tours = t; return r; }
        decoder(L) { return this.finir(viterbi(this.ranger(L), this.geo.KHP)); }
    }
    // accumulateur : bit émis = somme modulo 2 des bits codés ; L : vraisemblances des bits émis → apport sur les bits codés, vraisemblance des bits émis sans leur propre mesure
    function accumulateur(L, La) {
        const n = L.length, A = new Float64Array(2 * n + 2), ext = new Float64Array(n), tot = new Float64Array(n); A[1] = -1e9;
        for (let k = 0; k < n; k++) { const l = L[k] / 2, a = La[k] / 2, x = A[2 * k], y = A[2 * k + 1], u = jac(x + a, y - a) + l, v = jac(x - a, y + a) - l, m = u > v ? u : v; A[2 * k + 2] = u - m; A[2 * k + 3] = v - m; }
        let x = 0, y = 0; for (let k = n - 1; k >= 0; k--) { tot[k] = A[2 * k + 2] + x - A[2 * k + 3] - y - L[k]; const l = L[k] / 2, a = La[k] / 2, u = x + l, v = y - l, p = A[2 * k], q = A[2 * k + 1]; ext[k] = jac(p + u, q + v) - jac(p + v, q + u); x = jac(u + a, v - a); y = jac(u - a, v + a); const m = x > y ? x : y; x -= m; y -= m; } return { ext, tot };
    }
    // ------------------------------------------------------------------ canal lent : moyenne triangulaire des repères (et des symboles déjà estimés)
    // p = reçu · conj(symbole), q = |symbole|² ; m : demi-largeur en symboles
    function lisser(p, m) { const n = p.length; if (m >= n) { let s = 0; for (let i = 0; i < n; i++) { s += p[i]; } return new Float64Array(n).fill(s); } let a = p; for (let t = 0; t < 2; t++) { const c = new Float64Array(n + 1), o = new Float64Array(n); for (let i = 0; i < n; i++) { c[i + 1] = c[i] + a[i]; } const g = t ? m - 1 - (m >> 1) : m >> 1; for (let i = 0; i < n; i++) { o[i] = c[Math.min(n, Math.max(0, i - g + m))] - c[Math.max(0, i - g)]; } a = o; } return a; }
    const DUREES = [9, 0.5, 0.2, 0.08, 0.035, 0.016, 0.008];          // secondes
    // choix de la largeur : celle qui prédit le mieux chaque repère d'après les autres
    function choisir(pr, pi, q, idx, baud) { let b = null; for (const d of DUREES) { const m = Math.max(2, Math.round(d * baud / 2)); if (m < 1.2 * pr.length / idx.length) { break; } const c = m >= pr.length ? 1 : m, a = lisser(pr, m), e = lisser(pi, m), w = lisser(q, m); let s = 0, t = 0; for (const i of idx) { const g = w[i] - c * q[i]; if (g < 1e-9) { continue; } const x = (a[i] - c * pr[i]) / g, y = (e[i] - c * pi[i]) / g; s += 2 * (x * pr[i] + y * pi[i]) - (x * x + y * y) * q[i]; t++; } s /= t || 1; if (!b || s > b.s) { b = { s, m }; } } return b; }
    // canal h par symbole et bruit moyen ; rr, ri : référence multipliée par le canal ; g : puissance du signal par unité de |h|²
    function canalLent(vr, vi, pr, pi, q, m, g, rr, ri) { const n = vr.length, a = lisser(pr, m), e = lisser(pi, m), w = lisser(q, m), c = m >= n ? 1 : m; let P = 0, H = 0, z = 0; for (let i = 0; i < n; i++) { const s = 1 / (w[i] + 0.3 * (rr ? rr[i] ** 2 + ri[i] ** 2 : 1)); a[i] *= s; e[i] *= s; if (rr) { const x = a[i], y = e[i]; a[i] = x * rr[i] - y * ri[i]; e[i] = x * ri[i] + y * rr[i]; } P += vr[i] ** 2 + vi[i] ** 2; H += a[i] ** 2 + e[i] ** 2; z += (m >= n ? 1 : 0.67 * c) * s * (rr ? rr[i] ** 2 + ri[i] ** 2 : 1); } P /= n; H /= n; z = Math.min(0.9, z / n); return { hr: a, hi: e, bruit: Math.max((P - g * H) / (1 - g * z), 0.01 * P) }; }
    // ------------------------------------------------------------------ pic GMSK : impulsion de phase sur 3 symboles, bits émis = signes absolus
    const LG = 3, Qf = (() => { const s = 0.5 * PI2 / Math.sqrt(Math.log(2)), Q = x => { const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + z / 2), e = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); return x > 0 ? e / 2 : 1 - e / 2; }, n = LG * SPS, g = Array.from({ length: n }, (_, i) => { const t = (i + 0.5) / SPS - LG / 2; return Q(s * (t - 0.5)) - Q(s * (t + 0.5)); }), t = g.reduce((a, b) => a + b, 0), o = new Float64Array(n); let c = 0; for (let i = 0; i < n; i++) { o[i] = (c + g[i] / 2) / t * Math.PI / 2; c += g[i]; } return o; })();
    // forme linéaire équivalente : s(t) = Σ j^k·d(k)·C0(t − kT)
    const NC0 = (LG + 1) * SPS, C0 = (() => { const S = i => (i < LG * SPS ? Math.sin(Qf[i]) : i < 2 * LG * SPS ? Math.cos(Qf[i - LG * SPS]) : 0); return Float64Array.from({ length: NC0 }, (_, i) => { let p = 1; for (let l = 0; l < LG; l++) { p *= S(i + l * SPS); } return p; }); })(), RC = [0, 1, 2, 3].map(m => { let s = 0; for (let i = 0; i + m * SPS < NC0; i++) { s += C0[i] * C0[i + m * SPS]; } return s; }), R1 = RC[1] / RC[0], R2 = RC[2] / RC[0], GP = 1 + 2 * R1 * R1 + 2 * R2 * R2;
    const NG = 24, LR = 4, REP = (() => { const r = alea(29), pos = [], d = new Int8Array(NSY); for (let g = 0; g < NG; g++) { const p = 66 * g + 10 + Math.floor(56 * r()); pos.push(p); for (let i = 0; i < LR; i++) { d[p + i] = r() < 0.5 ? 1 : -1; } } return { pos, d, lib: Int32Array.from(Array.from({ length: NSY }, (_, k) => k).filter(k => !d[k])), idx: Int32Array.from(pos, p => p + 1) }; })(), PIC = new Bloc(BP, NSY - LR * NG, [183, 94], true);
    // treillis phase du canal (16 pas) × signe émis : décode sans connaître le canal ; saut : probabilité d'un pas d'un symbole au suivant
    function rotation(vr, vi, La, saut) {
        const Q = 16, S = 2 * Q, n = NSY, pw = new Float64Array(n), G = new Float64Array(S * n), A = new Float64Array(S * (n + 1)), ls = Math.log(saut), l0 = Math.log(1 - 2 * saut), ext = new Float64Array(REP.lib.length), tot = new Float64Array(REP.lib.length), rang = new Int32Array(n).fill(-1); REP.lib.forEach((k, i) => { rang[k] = i; });
        for (let k = 0; k < n; k++) { pw[k] = vr[k] ** 2 + vi[k] ** 2; } const am = lisser(pw, 48), un = lisser(new Float64Array(n).fill(1), 48); let pm = 0; for (let k = 0; k < n; k++) { pm += pw[k] / n; } let eg = 0; for (const p of REP.pos) { let x = 0, y = 0; for (let i = p; i < p + LR; i++) { x += REP.d[i] * vr[i]; y += REP.d[i] * vi[i]; } eg += (x * x + y * y) / NG; } const br = Math.min(0.9, Math.max(0.02, 1 - GP * Math.max(0, eg / pm - LR) / (LR * (LR + 2 * R1 * R1) - LR * GP))) * pm;
        for (let k = 0; k < n; k++) { const h = Math.sqrt(Math.max(0.05 * pm, (am[k] / un[k] - br) / GP)), sg = br + 2 * R1 * R1 * h * h; for (let f = 0; f < Q; f++) { const g = 2 * h * (vr[k] * Math.cos(PI2 * f / Q) + vi[k] * Math.sin(PI2 * f / Q)) / sg; G[S * k + 2 * f] = REP.d[k] < 0 ? -g : g; G[S * k + 2 * f + 1] = REP.d[k] ? G[S * k + 2 * f] : -g; } }
        const tourner = (e, o) => { for (let f = 0; f < Q; f++) { const p = 2 * ((f + 1) % Q), m = 2 * ((f + Q - 1) % Q); for (let a = 0; a < 2; a++) { o[2 * f + a] = jac(e[2 * f + a] + l0, jac(e[p + a], e[m + a]) + ls); } } }, normer = e => { let m = -1e9; for (let i = 0; i < S; i++) { m = Math.max(m, e[i]); } for (let i = 0; i < S; i++) { e[i] -= m; } };
        const t = new Float64Array(S), u = new Float64Array(S); let e = new Float64Array(S); for (let f = 0; f < Q; f++) { e[2 * f + 1] = -1e6; }
        for (let k = 0; k < n; k++) { A.set(e, S * k); const a = rang[k] < 0 ? 0 : La[rang[k]] / 2; for (let f = 0; f < Q; f++) { const x = e[2 * f], y = e[2 * f + 1], l = rang[k] < 0; u[2 * f] = (l ? x : jac(x + a, y - a)) + G[S * k + 2 * f]; u[2 * f + 1] = (l ? y : jac(x - a, y + a)) + G[S * k + 2 * f + 1]; } tourner(u, t); normer(t); e = Float64Array.from(t); }
        e = new Float64Array(S); for (let k = n - 1; k >= 0; k--) { tourner(e, t); for (let i = 0; i < S; i++) { t[i] += G[S * k + i]; } const r = rang[k], a = r < 0 ? 0 : La[r] / 2; let p = -1e9, q = -1e9, x0 = -1e9, x1 = -1e9; for (let f = 0; f < Q; f++) { const i = 2 * f, x = A[S * k + i], y = A[S * k + i + 1], z = t[i], w = t[i + 1]; if (r < 0) { e[i] = z; e[i + 1] = w; continue; } p = jac(p, jac(x + z, y + w)); q = jac(q, jac(x + w, y + z)); x0 = jac(x0, jac(x + a, y - a) + z - G[S * k + i]); x1 = jac(x1, jac(x - a, y + a) + w - G[S * k + i + 1]); e[i] = jac(z + a, w - a); e[i + 1] = jac(z - a, w + a); } if (r >= 0) { ext[r] = p - q; tot[r] = x0 - x1; } normer(e); }
        return { ext, tot };
    }
    function signesPic(info) { const c = PIC.coder(info), d = new Int8Array(NSY); let a = 0; REP.lib.forEach((k, i) => { a ^= c[i]; d[k] = a ? -1 : 1; }); for (let k = 0; k < NSY; k++) { if (REP.d[k]) { d[k] = REP.d[k]; } } return d; }
    // phase du pic ; e : { base, b: 3 dernières marches, d: dernier signe } gardé d'une trame à l'autre
    function phasePic(d, e) { const o = new Float64Array(NSY * SPS), b = e.b; for (let k = 0; k < NSY; k++) { const a = d[k] * e.d; e.d = d[k]; e.base = (e.base + b[2]) & 3; b[2] = b[1]; b[1] = b[0]; b[0] = a; const p = e.base * Math.PI / 2, i0 = k * SPS; for (let i = 0; i < SPS; i++) { o[i0 + i] = p + b[0] * Qf[i] + b[1] * Qf[SPS + i] + b[2] * Qf[2 * SPS + i]; } } return o; }
    const depart = () => ({ base: 0, b: [1, 1, 1], d: 1 });
    // ------------------------------------------------------------------ sous-porteuses : QPSK en racine de cosinus surélevé
    function racineCos(sps, r, span) { const n = span * sps + 1, o = new Float64Array(n); let e = 0; for (let i = 0; i < n; i++) { const t = (i - (n - 1) / 2) / sps, d = 4 * r * t; let v; if (Math.abs(t) < 1e-9) { v = 1 - r + 4 * r / Math.PI; } else if (Math.abs(Math.abs(d) - 1) < 1e-9) { v = r / Math.SQRT2 * ((1 + 2 / Math.PI) * Math.sin(Math.PI / 4 / r) + (1 - 2 / Math.PI) * Math.cos(Math.PI / 4 / r)); } else { v = (Math.sin(Math.PI * t * (1 - r)) + d * Math.cos(Math.PI * t * (1 + r))) / (Math.PI * t * (1 - d * d)); } o[i] = v; e += v * v; } return o.map(v => v / Math.sqrt(e)); }
    class SousPorteuse {                               // sps échantillons par symbole, fp porteuse (Hz, multiple de 500), r arrondi, pas : un repère tous les « pas » symboles ; acc : accumulateur et décodage en boucle
        constructor(sps, fp, r, b, g, pas, f, acc) {
            this.sps = sps; this.fp = fp; this.ns = FS / sps; this.acc = acc; this.h = racineCos(sps, r, 24); this.d = (this.h.length - 1) / 2; this.co = Float64Array.from({ length: 400 }, (_, n) => Math.cos(PI2 * ((fp * n / FS) % 1))); this.si = Float64Array.from({ length: 400 }, (_, n) => Math.sin(PI2 * ((fp * n / FS) % 1)));
            const a = alea(g + 40), idx = [], lib = []; this.rx = new Float64Array(this.ns); this.ry = new Float64Array(this.ns); for (let k = 0; k < this.ns; k++) { if (k % pas === pas >> 1) { idx.push(k); this.rx[k] = (a() < 0.5 ? 1 : -1) * Math.SQRT1_2; this.ry[k] = (a() < 0.5 ? 1 : -1) * Math.SQRT1_2; } else { lib.push(k); } } this.idx = Int32Array.from(idx); this.lib = Int32Array.from(lib); this.bloc = new Bloc(b, 2 * lib.length, f);
        }
        symboles(info) { const c = this.bloc.coder(info), x = this.rx.slice(), y = this.ry.slice(); if (this.acc) { for (let i = 1; i < c.length; i++) { c[i] ^= c[i - 1]; } } this.lib.forEach((k, i) => { x[k] = c[2 * i] ? -Math.SQRT1_2 : Math.SQRT1_2; y[k] = c[2 * i + 1] ? -Math.SQRT1_2 : Math.SQRT1_2; }); return { x, y }; }
        // ondulation de variance 1 ajoutée dans o, symbole k centré en d0 + k·sps ; o est limité à sa longueur
        phase(o, s, g, d0) { const { h, sps, ns, d } = this, a = g * Math.sqrt(2 * sps), n = o.length, br = new Float64Array(n), bi = new Float64Array(n); for (let k = 0; k < ns; k++) { const x = a * s.x[k], y = a * s.y[k], q = d0 + k * sps - d; for (let i = Math.max(0, -q), f = Math.min(h.length, n - q); i < f; i++) { br[q + i] += h[i] * x; bi[q + i] += h[i] * y; } } for (let i = 0; i < n; i++) { const q = (i - d0 + 400000) % 400; o[i] += br[i] * this.co[q] - bi[i] * this.si[q]; } }
        // moitié droite (m = 0) ou gauche (1) : filtre adapté aux symboles « liste », décalage dt échantillons
        moitie(zr, zi, m, liste, dt) { const { h, sps, d, co, si } = this, n = liste.length, u = new Float64Array(n), v = new Float64Array(n), s = m ? -1 : 1; for (let j = 0; j < n; j++) { const q = liste[j] * sps - d + dt; let a = 0, b = 0; for (let i = Math.max(0, -q), f = Math.min(h.length, FS - q); i < f; i++) { const t = q + i, w = (t - dt + 400) % 400, c = co[w], e = si[w], x = zr[t], y = s * zi[t]; a += h[i] * (x * c + y * e); b += h[i] * (y * c - x * e); } u[j] = a; v[j] = b; } return [u, v]; }
        // cr, ci : canal au centre, donné par le pic décodé
        lire(zr, zi, cr, ci) {
            const { idx, ns, rx, ry, sps } = this, baud = FS / sps, nv = idx.length;
            // instant : le meilleur accord des repères
            let dt = 0, mx = -1; const pas = Math.max(1, sps >> 3), un = new Float64Array(nv).fill(1), ii = Int32Array.from({ length: nv }, (_, i) => i); for (let t = -Math.min(10, sps >> 1); t <= Math.max(10, sps >> 1); t += pas) { let e = 0; for (let m = 0; m < 2; m++) { const [u, v] = this.moitie(zr, zi, m, idx, t), pr = new Float64Array(nv), pi = new Float64Array(nv); let P = 0; for (let i = 0; i < nv; i++) { const x = rx[idx[i]], y = ry[idx[i]]; pr[i] = u[i] * x + v[i] * y; pi[i] = v[i] * x - u[i] * y; P += u[i] ** 2 + v[i] ** 2; } e += Math.max(0, choisir(pr, pi, un, ii, baud * nv / ns).s) / (P / nv); } if (e > mx) { mx = e; dt = t; } }
            const f = this.filtrer(zr, zi, cr, ci, dt), o = this.decoderV(f.V, f.hr, f.hi); o.dt = dt; return o;
        }
        // les deux moitiés, tous symboles, et le canal du pic à l'instant de chacun
        filtrer(zr, zi, cr, ci, dt) { const { ns, sps } = this, tous = Int32Array.from({ length: ns }, (_, i) => i), V = [0, 1].map(m => this.moitie(zr, zi, m, tous, dt)), hr = new Float64Array(ns), hi = new Float64Array(ns); for (let k = 0; k < ns; k++) { const n = Math.min(FS - 1, Math.max(0, k * sps + dt)); hr[k] = cr[n]; hi[k] = ci[n]; } return { V, hr, hi }; }
        // V : moitiés filtrées, hr, hi : canal du pic
        decoderV(V, hr, hi) {
            const { idx, lib, ns, rx, ry, sps } = this, baud = FS / sps, q0 = new Float64Array(ns), h2 = new Float64Array(ns); for (const i of idx) { q0[i] = 1; } for (let k = 0; k < ns; k++) { h2[k] = hr[k] ** 2 + hi[k] ** 2; }
            let sx = rx, sy = ry, q = q0, M = null, poids = 0.5; const nl = lib.length;
            // canal plat : g constant ou lent, seul ou multiplié par le canal du pic
            const plat = () => { const L = new Float64Array(2 * nl), g = [0, 0], choix = !M; M = M || []; for (let m = 0; m < 2; m++) { const [u, v] = V[m], hg = m ? hi.map(x => -x) : hi, pr = new Float64Array(ns), pi = new Float64Array(ns), qr = new Float64Array(ns), qi = new Float64Array(ns), qq = new Float64Array(ns); for (let k = 0; k < ns; k++) { const a = u[k] * sx[k] + v[k] * sy[k], b = v[k] * sx[k] - u[k] * sy[k]; pr[k] = a; pi[k] = b; qr[k] = a * hr[k] + b * hg[k]; qi[k] = b * hr[k] - a * hg[k]; qq[k] = q[k] * h2[k]; }
                if (choix) { const a = choisir(pr, pi, q0, idx, baud), b = choisir(qr, qi, qq, idx, baud); M[m] = b.s >= a.s ? { m: b.m, pic: true } : { m: a.m, pic: false }; }
                const c = M[m].pic ? canalLent(u, v, qr, qi, qq, M[m].m, 1, hr, hg) : canalLent(u, v, pr, pi, q, M[m].m, 1), f = 2 * Math.SQRT2 / c.bruit; for (let i = 0; i < nl; i++) { const k = lib[i], a = c.hr[k], b = c.hi[k]; L[2 * i] += f * (a * u[k] + b * v[k]); L[2 * i + 1] += f * (a * v[k] - b * u[k]); g[m] += f * (a * a + b * b); } } poids = g[0] / (g[0] + g[1]); return L; };
            const E = new Egaliseur(this, V), noter = r => { sx = rx.slice(); sy = ry.slice(); q = q0.slice(); lib.forEach((k, i) => { sx[k] = Math.SQRT1_2 * Math.tanh(r[2 * i] / 2); sy[k] = Math.SQRT1_2 * Math.tanh(r[2 * i + 1] / 2); q[k] = sx[k] ** 2 + sy[k] ** 2; }); };
            E.estimer(sx, sy, q); const lent = () => { const r = E.lire(sx, sy, this.acc && sx !== rx); poids = r.poids; return r.L; };
            let o; if (!this.acc) { let L; if (E.echo) { for (let t = 0; t < 2; t++) { noter(lent()); E.estimer(sx, sy, q); } sx = rx; L = lent(); } else { L = plat(); } o = this.bloc.decoder(L); }
            else { let tour = 0, L; o = this.bloc.boucler(La => { if (E.echo) { if (tour) { E.estimer(sx, sy, q); } L = lent(); } else { L = plat(); } tour++; const r = accumulateur(L, La); noter(r.tot); return r.ext; }, 12); }
            o.poids = poids; o.echo = E.echo; o.m = E.echo ? [E.m / baud] : M.map(m => (m.pic ? 1 : -1) * m.m / baud); return o;
        }
    }
    // ------------------------------------------------------------------ écho plus long qu'une fraction de symbole : canal à plusieurs retards par moitié, égaliseur MMSE sur les deux moitiés
    class Egaliseur {
        constructor(p, V) { this.p = p; this.V = V; const T = 1e6 * p.sps / FS; this.l0 = -2; this.nl = 4 + Math.ceil(170 / T); this.m = 0; this.echo = false; this.h = null; }
        estimer(sx, sy, q) {
            const { p, V, l0, nl } = this, ns = p.ns, baud = FS / p.sps, premier = !this.m;
            // durée de moyenne : jugée sur les repères au retard le plus fort
            if (premier) { let b = null; for (let m = 0; m < 2; m++) { const [u, v] = V[m]; for (let l = -1; l <= nl + l0 - 1; l++) { const pr = new Float64Array(ns), pi = new Float64Array(ns); for (const k of p.idx) { const j = k + l; if (j >= 0 && j < ns) { pr[k] = u[j] * p.rx[k] + v[j] * p.ry[k]; pi[k] = v[j] * p.rx[k] - u[j] * p.ry[k]; } } const c = choisir(pr, pi, q, p.idx, baud); if (!b || c.s > b.s) { b = c; } } } this.m = b.m; }
            const m = this.m, B = this.B = m >= ns ? ns : Math.max(32, Math.min(ns >> 2, m >> 2)), nb = this.nb = Math.ceil(ns / B), w = lisser(q, m), H = []; this.P = [0, 0]; this.S = [0, 0]; let hors = 0;
            for (let a = 0; a < 2; a++) {
                const [u, v] = V[a], er = u.slice(), ei = v.slice(), h = Array.from({ length: nl }, () => new Float64Array(2 * nb)); H.push(h); let P = 0; for (let k = 0; k < ns; k++) { P += (u[k] ** 2 + v[k] ** 2) / ns; }
                for (let t = 0; t < (premier ? 1 : 3); t++) { const D = []; for (let l = 0; l < nl; l++) { const d = l + l0, pr = new Float64Array(ns), pi = new Float64Array(ns), dh = new Float64Array(2 * nb); for (let k = Math.max(0, -d); k < Math.min(ns, ns - d); k++) { const x = sx[k], y = sy[k]; if (x || y) { pr[k] = er[k + d] * x + ei[k + d] * y; pi[k] = ei[k + d] * x - er[k + d] * y; } } const c = lisser(pr, m), e = lisser(pi, m); for (let b = 0; b < nb; b++) { const k = Math.min(ns - 1, b * B + (B >> 1)); dh[2 * b] = c[k] / (w[k] + 0.3); dh[2 * b + 1] = e[k] / (w[k] + 0.3); } D.push(dh); }
                    for (let l = 0; l < nl; l++) { const d = l + l0, z = h[l], dh = D[l]; for (let b = 0; b < 2 * nb; b++) { z[b] += dh[b]; } for (let k = Math.max(0, -d); k < Math.min(ns, ns - d); k++) { const b = 2 * Math.floor(k / B), x = sx[k], y = sy[k], f = dh[b], g = dh[b + 1]; er[k + d] -= f * x - g * y; ei[k + d] -= f * y + g * x; } } }
                // retards sans signal écartés
                let wm = 0; for (let k = 0; k < ns; k++) { wm += w[k] / ns; } wm = wm / (m >= ns ? 1 : 0.67 * m) + 1e-9; const nr = (m >= ns ? 1 : ns / (1.5 * m)), seuil = P / wm * (1 + 7 / Math.sqrt(nr)); let S = 0; for (let l = 0; l < nl; l++) { let e = 0; for (let b = 0; b < nb; b++) { e += (h[l][2 * b] ** 2 + h[l][2 * b + 1] ** 2) / nb; } if (e < (l + l0 ? 1 : 0) * seuil) { h[l].fill(0); } else { S += e; if (l + l0) { hors += e; } } } this.P[a] = P; this.S[a] = S;
            }
            this.h = H; if (premier) { this.echo = hors > 0.02 * (this.S[0] + this.S[1]); }
        }
        // cumul : les symboles déjà estimés (sx, sy) servent à retirer l'écho
        lire(sx, sy, cumul) {
            const { p, V, l0, nl, B, nb, h } = this, ns = p.ns, a0 = -3, na = nl + 3, D = 2 * na, sg = [0, 1].map(a => Math.max(this.P[a] - this.S[a], 0.003 * this.P[a])), zr = new Float64Array(ns), zi = new Float64Array(ns), mu = new Float64Array(nb); let vj = 1, g0 = 0, g1 = 0; if (cumul) { let e = 0; for (let k = 0; k < ns; k++) { e += sx[k] ** 2 + sy[k] ** 2; } vj = Math.max(0.001, 1 - e / ns); }
            for (let b = 0; b < nb; b++) {
                // observation (moitié a, instant k + a0 + i) = somme des symboles k + j vus au retard a0 + i − j
                const col = (j, o) => { o.fill(0); for (let a = 0; a < 2; a++) { for (let i = 0; i < na; i++) { const l = a0 + i - j - l0; if (l >= 0 && l < nl) { o[2 * (a * na + i)] = h[a][l][2 * b]; o[2 * (a * na + i) + 1] = h[a][l][2 * b + 1]; } } } return o; };
                const A = Array.from({ length: D }, () => new Float64Array(2 * D)), c = new Float64Array(2 * D), C0v = col(0, new Float64Array(2 * D)); for (let j = a0 - l0 - nl; j <= a0 + na - l0; j++) { col(j, c); const w = j ? vj : 1; for (let x = 0; x < D; x++) { const r = c[2 * x] * w, s = c[2 * x + 1] * w; if (!r && !s) { continue; } for (let y = 0; y <= x; y++) { A[x][2 * y] += r * c[2 * y] + s * c[2 * y + 1]; A[x][2 * y + 1] += s * c[2 * y] - r * c[2 * y + 1]; } } } for (let x = 0; x < D; x++) { A[x][2 * x] += sg[x < na ? 0 : 1]; }
                const w = cholesky(A, C0v, D); let u = 0; for (let x = 0; x < D; x++) { const t = w[2 * x] * C0v[2 * x] + w[2 * x + 1] * C0v[2 * x + 1]; u += t; if (x < na) { g0 += t; } else { g1 += t; } } mu[b] = Math.min(0.999, u);
                // réponse globale du filtre, pour retirer les symboles voisins estimés
                const G = []; if (cumul) { for (let j = a0 - l0 - nl; j <= a0 + na - l0; j++) { if (!j) { continue; } col(j, c); let x = 0, y = 0; for (let i = 0; i < D; i++) { x += w[2 * i] * c[2 * i] + w[2 * i + 1] * c[2 * i + 1]; y += w[2 * i] * c[2 * i + 1] - w[2 * i + 1] * c[2 * i]; } G.push([j, x, y]); } }
                for (let k = b * B; k < Math.min(ns, b * B + B); k++) { let x = 0, y = 0; for (let a = 0; a < 2; a++) { const [r, s] = V[a]; for (let i = Math.max(0, -k - a0); i < na && k + a0 + i < ns; i++) { const e = 2 * (a * na + i), f = w[e], g = w[e + 1], n = k + a0 + i; x += f * r[n] + g * s[n]; y += f * s[n] - g * r[n]; } } for (const [j, f, g] of G) { const n = k + j; if (n >= 0 && n < ns) { x -= f * sx[n] - g * sy[n]; y -= f * sy[n] + g * sx[n]; } } zr[k] = x; zi[k] = y; }
            }
            const L = new Float64Array(2 * p.lib.length); p.lib.forEach((k, i) => { const f = 2 * Math.SQRT2 / (1 - mu[Math.floor(k / B)]); L[2 * i] = f * zr[k]; L[2 * i + 1] = f * zi[k]; }); return { L, poids: g0 / (g0 + g1) };
        }
    }
    const SOCLE = new SousPorteuse(40, 4000, 0.15, B0, 6, 20, [607, 190], true), C1 = new SousPorteuse(20, 17000, 0.2, B1, 7, 20, [2281, 190]), C2 = new SousPorteuse(8, 38500, 0.15, B2, 8, 40, [5003, 390]);
    // amplitude du socle, figée : le pic garde 30 % de la puissance
    const AMP = 0.9725;
    // ------------------------------------------------------------------ émetteur : une trame de 1 s à la fois, sans coupure
    class Emetteur {
        constructor() { this.e = depart(); this.pic = new Float64Array(RET); this.th = new Float64Array(FS + 2 * RET); }
        trame(bp, b0, b1, b2) {
            const p = phasePic(signesPic(bp), this.e), th = new Float64Array(FS + 2 * RET), re = new Float64Array(FS), im = new Float64Array(FS); th.set(this.th.subarray(FS)); SOCLE.phase(th, SOCLE.symboles(b0), AMP, RET); C1.phase(th, C1.symboles(b1), Math.sqrt(V1), RET); C2.phase(th, C2.symboles(b2), Math.sqrt(V2), RET);
            for (let n = 0; n < FS; n++) { const f = (n < RET ? this.pic[n] : p[n - RET]) + th[n]; re[n] = Math.cos(f); im[n] = Math.sin(f); } this.pic = p.slice(FS - RET); this.th = th; return { re, im };
        }
    }
    // ------------------------------------------------------------------ heure d'arrivée quelconque et écart d'horloge (ppm) entre émetteur et récepteur : retard variable, interpolé
    const IL = 16, IP = 128, IT = Float64Array.from({ length: IL * (IP + 1) }, (_, j) => { const t = (j % IL) - IL / 2 + 1 - Math.floor(j / IL) / IP, w = 0.5 + 0.5 * Math.cos(Math.PI * t / (IL / 2 + 0.5)); return (Math.abs(t) < 1e-9 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t)) * w; });
    class Retard {
        constructor(d) { this.d = d; this.r = new Float64Array(FS); this.i = new Float64Array(FS); }
        passer(x, ppm) { const R = new Float64Array(2 * FS), I = new Float64Array(2 * FS), re = new Float64Array(FS), im = new Float64Array(FS); R.set(this.r); I.set(this.i); R.set(x.re, FS); I.set(x.im, FS); this.r = R.slice(FS); this.i = I.slice(FS); for (let k = 0; k < FS; k++) { this.d = Math.max(20, Math.min(FS - 20, this.d + ppm * 1e-6)); const p = FS + k - this.d, n = Math.floor(p), o = IL * Math.round((p - n) * IP); let a = 0, b = 0; for (let j = 0; j < IL; j++) { const h = IT[o + j], q = n - IL / 2 + 1 + j; a += h * R[q]; b += h * I[q]; } re[k] = a; im[k] = b; } return { re, im }; }
    }
    // ------------------------------------------------------------------ canal à 200 kHz ; r : { cn, kmh, mhz, k (dB, null : pas de trajet direct), km, edb, cfo, br: { f, db } }
    const HB = racineCos(50, 0.25, 12), NR = 24;
    class Canal {
        constructor(g) { const a = alea(g || Math.floor(4e9 * Math.random())); this.u = a; this.r = null; this.n = 0; this.ph = PI2 * a(); this.pb = 0; this.hr = new Float64Array(64); this.hi = new Float64Array(64); this.qb = [new Float64Array(HB.length), new Float64Array(HB.length)]; this.tr = [1, -0.7].map(c => ({ c, p: 0, cs: Array.from({ length: NR }, (_, m) => Math.cos(PI2 * (m + a()) / NR)), ph: Array.from({ length: NR }, () => PI2 * a()) })); }
        gauss() { if (this.r !== null) { const r = this.r; this.r = null; return r; } const a = Math.sqrt(-2 * Math.log(1 - this.u())), b = PI2 * this.u(); this.r = a * Math.sin(b); return a * Math.cos(b); }
        gains(r, dt) { const fd = (r.kmh || 0) / 3.6 * (r.mhz || 0) * 1e6 / 299792458, K = r.k === null || r.k === undefined ? 0 : Math.pow(10, r.k / 10), ae = r.km ? Math.pow(10, r.edb / 20) : 0; return this.tr.map((t, n) => { const a = n ? ae : 1; if (!a) { return [0, 0]; } if (!fd) { return [a * Math.cos(1.1 * n), a * Math.sin(1.1 * n)]; } t.p = (t.p + PI2 * fd * t.c * dt) % PI2; let x = 0, y = 0; for (let m = 0; m < NR; m++) { t.ph[m] = (t.ph[m] + PI2 * fd * t.cs[m] * dt) % PI2; x += Math.cos(t.ph[m]); y += Math.sin(t.ph[m]); } const d = a / Math.sqrt(NR * (1 + K)), l = a * Math.sqrt(K / (1 + K)); return [x * d + l * Math.cos(t.p), y * d + l * Math.sin(t.p)]; }); }
        passer(x, r) {
            const n = x.re.length, R = new Float64Array(64 + n), I = new Float64Array(64 + n), re = new Float64Array(n), im = new Float64Array(n), s = Math.sqrt(FS / 15000 / Math.pow(10, r.cn / 10) / 2), D = Math.min(60, Math.round((r.km || 0) * 1e3 / 299792458 * FS)); R.set(this.hr); I.set(this.hi); R.set(x.re, 64); I.set(x.im, 64); this.hr = R.slice(n); this.hi = I.slice(n); let g0 = this.g || this.gains(r, 0), g1 = g0; const w = PI2 * (r.cfo || 0) / FS; this.niv = [];
            for (let k = 0; k < n; k++) { const z = k & 31; if (!z) { g0 = g1; g1 = this.gains(r, 32 / FS); if (!(k & 4095)) { this.niv.push(10 * Math.log10((g1[0][0] + g1[1][0]) ** 2 + (g1[0][1] + g1[1][1]) ** 2 + 1e-9)); } } const q = z / 32, j = 64 + k, a = g0[0][0] + q * (g1[0][0] - g0[0][0]), b = g0[0][1] + q * (g1[0][1] - g0[0][1]); let u = a * R[j] - b * I[j], v = a * I[j] + b * R[j]; if (r.km) { const c = g0[1][0] + q * (g1[1][0] - g0[1][0]), d = g0[1][1] + q * (g1[1][1] - g0[1][1]); u += c * R[j - D] - d * I[j - D]; v += c * I[j - D] + d * R[j - D]; } this.ph += w; const c = Math.cos(this.ph), d = Math.sin(this.ph); re[k] = u * c - v * d + s * this.gauss(); im[k] = u * d + v * c + s * this.gauss(); } this.g = g1; this.ph %= PI2;
            if (r.br) { const L = HB.length, g = Math.sqrt(50 / 2 * Math.pow(10, r.br.db / 10)), ur = new Float64Array(n + L), ui = new Float64Array(n + L); ur.set(this.qb[0]); ui.set(this.qb[1]); for (let k = 0; k < n; k += 50) { const p = this.u() < 0.5 ? -g : g, q = this.u() < 0.5 ? -g : g; for (let i = 0; i < L; i++) { ur[k + i] += p * HB[i]; ui[k + i] += q * HB[i]; } } this.qb = [ur.slice(n), ui.slice(n)]; const wb = PI2 * r.br.f / FS; for (let k = 0; k < n; k++) { this.pb += wb; const e = Math.cos(this.pb), f = Math.sin(this.pb); re[k] += ur[k] * e - ui[k] * f; im[k] += ur[k] * f + ui[k] * e; } this.pb %= PI2; }
            return { re, im };
        }
    }
    // ------------------------------------------------------------------ récepteur : recherche → pic → socle → côtés
    const MARGE = 1200, FD = N.concevoirFIR(101, 3900 / FS), JK = [[1, 0], [0, -1], [-1, 0], [0, 1]];             // JK : j^(−k)
    class Recepteur {
        constructor() { this.r = new Float64Array(0); this.i = new Float64Array(0); this.t0 = -1; this.f = 0; this.perdu = 0; }
        pousser(y) {
            const n = this.r.length, R = new Float64Array(n + y.re.length), I = new Float64Array(n + y.re.length), out = []; R.set(this.r); I.set(this.i); R.set(y.re, n); I.set(y.im, n); this.r = R; this.i = I;
            for (;;) {
                if (this.t0 < 0) { if (this.r.length < 2 * FS + MARGE) { break; } if (!this.chercher()) { this.oter(this.r.length - FS - MARGE); out.push({ pic: null, socle: null, c1: null, c2: null }); break; } }
                if (this.r.length < this.t0 + FS + MARGE) { break; }
                const o = this.trame(); out.push(o); if (o.pic.ok) { this.perdu = 0; } else if (++this.perdu >= 3) { this.t0 = -1; this.perdu = 0; continue; } this.t0 += FS; const k = this.t0 - MARGE; if (k > 0) { this.oter(k); this.t0 -= k; }
            }
            return out;
        }
        oter(k) { k = Math.max(0, k); this.r = this.r.slice(k); this.i = this.i.slice(k); }
        // une seconde d'instants possibles, ±3 kHz : énergie des repères du pic
        chercher() {
            const n = 16000, x = new Float64Array(n), y = new Float64Array(n); for (let k = 0; k < n; k++) { let a = 0, b = 0; const o = 25 * k - 38; for (let i = Math.max(0, -o); i < 101; i++) { a += FD[i] * this.r[o + i]; b += FD[i] * this.i[o + i]; } x[k] = a; y[k] = b; }          // point k : milieu de l'échantillon 25·k + 12
            const c0 = Float64Array.from({ length: 20 }, (_, i) => C0[25 * i + 12]); let cand = []; const E = new Float64Array(8000);
            for (let f = -3000; f <= 3000; f += 200) {
                const w = -PI2 * f / 8000, a = new Float64Array(n), b = new Float64Array(n), u = new Float64Array(n), v = new Float64Array(n); for (let k = 0; k < n; k++) { const c = Math.cos(w * k), d = Math.sin(w * k); a[k] = x[k] * c - y[k] * d; b[k] = x[k] * d + y[k] * c; } for (let k = 0; k < n - 20; k++) { let p = 0, q = 0; for (let i = 0; i < 20; i++) { p += c0[i] * a[k + i]; q += c0[i] * b[k + i]; } u[k] = p; v[k] = q; }
                E.fill(0); for (const p of REP.pos) { const d0 = REP.d[p], d1 = REP.d[p + 1], d2 = REP.d[p + 2], d3 = REP.d[p + 3], o = 5 * p; for (let k = 0; k < 8000 - 15; k++) { const m = k + o, s = d0 * u[m] + d1 * v[m + 5] - d2 * u[m + 10] - d3 * v[m + 15], t = d0 * v[m] - d1 * u[m + 5] - d2 * v[m + 10] + d3 * u[m + 15]; E[k] += s * s + t * t; } }        // d·j^(−k), à une phase commune près
                let som = 0; for (let k = 0; k < 7985; k++) { som += E[k]; } som /= 7985; for (let k = 1; k < 7984; k++) { const e = E[k] / som - 1; if (e > 0.3 && E[k] >= E[k - 1] && E[k] > E[k + 1]) { cand.push({ e, k, f }); } }
            }
            // signal filtré à ±4 kHz, un point sur 5
            const nf = Math.floor(this.r.length / 5) - 30, R5 = new Float64Array(nf), I5 = new Float64Array(nf); for (let k = 11; k < nf; k++) { let a = 0, b = 0; const o = 5 * k - 48; for (let i = 0; i < 101; i++) { a += FD[i] * this.r[o + i]; b += FD[i] * this.i[o + i]; } R5[k] = a; I5[k] = b; } this.R5 = R5; this.I5 = I5;
            // les plus probables départagés par l'accord des repères entre eux
            cand = cand.sort((a, b) => b.e - a.e).slice(0, 50); let b = { z: 0 }; for (const c of cand) { for (let t = -25; t <= 25; t += 25) { const a = this.accord(25 * c.k + t, c.f, 150, true); if (a.z > b.z) { b = { z: a.z, t: 25 * c.k + t, f: c.f + a.f }; } } } this.q = b.z; this.qe = cand.length ? cand[0].e : 0; if (b.z < 11) { if (!cand.length || cand[0].e < 1.5) { return false; } b.t = 25 * cand[0].k; b.f = cand[0].f; }
            this.t0 = b.t; this.f = b.f; while (this.t0 < 300) { this.t0 += FS; } this.neuf = true; this.suivi = false; return true;
        }
        reperes(t0, f, vite) { const r = new Float64Array(NG), i = new Float64Array(NG), w = -PI2 * f / FS; for (let g = 0; g < NG; g++) { const p = REP.pos[g]; let a = 0, b = 0; for (let l = 0; l < LR; l++) { const k = p + l, o = t0 + k * SPS, [c, d] = JK[k & 3], s = REP.d[k]; let u = 0, v = 0; for (let n = vite ? 2 : 0; n < NC0; n += vite ? 5 : 1) { const x = vite ? this.R5[(o + n - 2) / 5] || 0 : this.r[o + n], y = vite ? this.I5[(o + n - 2) / 5] || 0 : this.i[o + n], z = w * (k * SPS + n), e = Math.cos(z), h = Math.sin(z); u += C0[n] * (x * e - y * h); v += C0[n] * (x * h + y * e); } a += s * (u * c - v * d); b += s * (u * d + v * c); } r[g] = a; i[g] = b; } return { r, i }; }
        // fréquence : repères cumulés par tranches de 1 s, 1/4 s ou 1/12 s, la plus nette l'emporte
        accord(t0, f0, plage, vite) {
            const g = this.reperes(t0, f0, vite); let b = { z: 0, f: 0 }; for (const L of [24, 6, 2]) { const pas = 12 / L; let mx = 0, mf = 0, som = 0, nb = 0; for (let f = -150; f <= 150; f += pas) { let e = 0; for (let k = 0; k < NG;) { let x = 0, y = 0; for (let i = 0; i < L; i++, k++) { const w = -PI2 * f * (REP.pos[k] + 3.5) * SPS / FS, c = Math.cos(w), d = Math.sin(w); x += g.r[k] * c - g.i[k] * d; y += g.r[k] * d + g.i[k] * c; } e += x * x + y * y; } som += e; nb++; if (Math.abs(f) <= plage && e > mx) { mx = e; mf = f; } } const z = (mx * nb / som - 1) * Math.sqrt(NG / L); if (z > b.z) { b = { z, f: mf }; } }
            return b;
        }
        symbolesPic() {
            const t0 = this.t0, vr = new Float64Array(NSY), vi = new Float64Array(NSY), w = -PI2 * this.f / FS; for (let k = 0; k < NSY; k++) { const o = t0 + k * SPS, [c, d] = JK[k & 3]; let u = 0, v = 0; for (let n = 0; n < NC0; n++) { const x = this.r[o + n], y = this.i[o + n], z = w * (k * SPS + n), e = Math.cos(z), h = Math.sin(z); u += C0[n] * (x * e - y * h); v += C0[n] * (x * h + y * e); } u /= RC[0]; v /= RC[0]; vr[k] = u * c - v * d; vi[k] = u * d + v * c; }
            return [vr, vi];
        }
        lirePic() { const [vr, vi] = this.symbolesPic(); return this.decoderPic(vr, vi, true); }
        // mobile : essaie aussi les canaux rapides
        decoderPic(vr, vi, mobile) {
            const s = Float64Array.from(REP.d), q = Float64Array.from(REP.d, v => v * v), pr = new Float64Array(NSY), pi = new Float64Array(NSY); let m = 0, L = null;
            // voisins connus ou estimés retirés : m = ±1 en quadrature, ±2 en phase
            const mesurer = c => { const ur = vr.slice(), ui = vi.slice(); if (c) { for (let k = 0; k < NSY; k++) { const a = R1 * ((s[k + 1] || 0) - (s[k - 1] || 0)), b = -R2 * ((s[k + 2] || 0) + (s[k - 2] || 0)); ur[k] -= c.hr[k] * b - c.hi[k] * a; ui[k] -= c.hr[k] * a + c.hi[k] * b; } } for (let k = 0; k < NSY; k++) { pr[k] = ur[k] * s[k]; pi[k] = ui[k] * s[k]; } if (!m) { const a = new Float64Array(NSY), b = new Float64Array(NSY), z = new Float64Array(NSY); REP.pos.forEach((k, g) => { let x = 0, y = 0; for (let i = 0; i < LR; i++) { x += pr[k + i] / LR; y += pi[k + i] / LR; } k = REP.idx[g]; a[k] = x; b[k] = y; z[k] = 1; }); m = choisir(a, b, z, REP.idx, 1600).m; } const d = canalLent(vr, vi, pr, pi, q, m, GP), l = new Float64Array(REP.lib.length); REP.lib.forEach((k, i) => { l[i] = 4 * (d.hr[k] * ur[k] + d.hi[k] * ui[k]) / d.bruit; }); L = l; return d; };
            let c, tour = 0; const noter = r => { REP.lib.forEach((k, i) => { s[k] = Math.tanh(r.tot[i] / 2); q[k] = s[k] * s[k]; }); return r.ext; };
            c = mesurer(null); c = mesurer(c); let o = PIC.boucler(La => { if (tour++) { c = mesurer(c); } return noter(accumulateur(L, La)); }, 12);
            // canal rapide : premiers tours sur la rotation d'un symbole à l'autre, puis canal suivi sur les symboles trouvés
            for (const [mf, saut] of [[0.03, 0.12], [0.012, 0.3]]) { if (o.ok || !mobile) { break; } m = Math.round(mf * 1600); tour = 0; o = PIC.boucler(La => { if (tour++ < 3) { return noter(rotation(vr, vi, La, saut, tour)); } c = mesurer(c); return noter(accumulateur(L, La)); }, 12); if (!c) { c = mesurer(null); } }
            o.m = m / 1600; o.canal = c; return o;
        }
        // écart d'instant (échantillons) mesuré sur le pic décodé
        instant(d, c) { const pas = 30, e = [-pas, 0, pas].map(dt => { let u = 0, v = 0, t = 0; const w = -PI2 * this.f / FS; for (let k = 0; k < NSY; k++) { const o = this.t0 + dt + k * SPS, [cc, dd] = JK[k & 3]; let a = 0, b = 0; for (let n = 0; n < NC0; n++) { const x = this.r[o + n], y = this.i[o + n], z = w * (dt + k * SPS + n), p = Math.cos(z), q = Math.sin(z); a += C0[n] * (x * p - y * q); b += C0[n] * (x * q + y * p); } const x = d[k] * (a * cc - b * dd), y = d[k] * (a * dd + b * cc); u += x * c.hr[k] + y * c.hi[k]; v += y * c.hr[k] - x * c.hi[k]; if (k % 100 === 99) { t += Math.hypot(u, v); u = 0; v = 0; } } return t; }), q = e[0] + e[2] - 2 * e[1]; return q < 0 ? Math.max(-15, Math.min(15, pas / 2 * (e[0] - e[2]) / q)) : 0; }
        trame() {
            const o = { pic: null, socle: null, c1: null, c2: null }; if (!this.neuf) { this.f += this.accord(this.t0, this.f, 8).f; } this.neuf = false; o.pic = this.lirePic(); if (!o.pic.ok) { return o; }
            // le pic est connu : on le retire, il laisse le canal au centre
            const dp = signesPic(o.pic.info), di = this.instant(dp, o.pic.canal); this.t0 += Math.round(this.suivi ? di / 3 : di); this.suivi = true; const t0 = this.t0, e = depart(), p = phasePic(dp, e), w = PI2 * this.f / FS, yr = new Float64Array(FS), yi = new Float64Array(FS), zr = new Float64Array(FS), zi = new Float64Array(FS); for (let n = 0; n < FS; n++) { const c = Math.cos(w * n), d = -Math.sin(w * n), x = this.r[t0 + n], y = this.i[t0 + n], a = x * c - y * d, b = x * d + y * c, g = Math.cos(p[n]), h = -Math.sin(p[n]); yr[n] = a; yi[n] = b; zr[n] = a * g - b * h; zi[n] = a * h + b * g; }
            const ar = new Float64Array(NSY), ai = new Float64Array(NSY); for (let n = 0; n < FS; n++) { const k = Math.floor(n / SPS); ar[k] += zr[n] / SPS; ai[k] += zi[n] / SPS; } o.pic.m = choisir(ar, ai, new Float64Array(NSY).fill(1), Int32Array.from({ length: NSY }, (_, k) => k), 1600).m / 1600; const mp = Math.max(1000, Math.min(FS, Math.round(o.pic.m * FS))), cr = lisser(zr, mp), ci = lisser(zi, mp), un = lisser(new Float64Array(FS).fill(1), mp), sr = new Float64Array(FS), si = new Float64Array(FS); let P = 0; for (let n = 0; n < FS; n++) { cr[n] /= un[n]; ci[n] /= un[n]; sr[n] = zr[n] - cr[n]; si[n] = zi[n] - ci[n]; P += cr[n] ** 2 + ci[n] ** 2; }
            // dérive de fréquence restante, pour la trame suivante
            let a = 0, b = 0; for (let n = 2000; n < FS; n += 200) { a += cr[n] * cr[n - 2000] + ci[n] * ci[n - 2000]; b += ci[n] * cr[n - 2000] - cr[n] * ci[n - 2000]; } const df = Math.atan2(b, a) / PI2 * FS / 2000; this.f += 0.5 * df;
            o.di = di; o.socle = SOCLE.lire(sr, si, cr, ci); if (!o.socle.ok) { return o; }
            const th = new Float64Array(FS); SOCLE.phase(th, SOCLE.symboles(o.socle.info), AMP, 0); const qr = new Float64Array(FS), qi = new Float64Array(FS); for (let n = 0; n < FS; n++) { qr[n] = Math.cos(p[n] + th[n]); qi[n] = Math.sin(p[n] + th[n]); }
            this.soustraire(yr, yi, qr, qi, Math.min(o.pic.m, 1)); for (let n = 0; n < FS; n++) { const x = yr[n], y = yi[n]; zr[n] = x * qr[n] + y * qi[n]; zi[n] = y * qr[n] - x * qi[n]; }
            o.c1 = C1.lire(zr, zi, cr, ci); o.c2 = C2.lire(zr, zi, cr, ci); return o;
        }
        // y − h * q : pic et socle, tous trajets compris, retirés par moindres carrés sur des tranches ; 17 retards de 20 µs à partir de −60 µs
        soustraire(yr, yi, qr, qi, m) {
            const K = 17, T = Math.max(2000, Math.min(FS / 4, Math.round(m * FS / 2 / 1000) * 1000)), nb = Math.floor(FS / T), H = [];
            for (let b = 0; b < nb; b++) { const A = Array.from({ length: K }, () => new Float64Array(2 * K)), v = new Float64Array(2 * K), d = b * T, f = b === nb - 1 ? FS : d + T, ur = new Float64Array(K), ui = new Float64Array(K); for (let n = Math.max(d, 56); n < Math.min(f, FS - 12); n += 3) { for (let i = 0; i < K; i++) { ur[i] = qr[n - 4 * i + 12]; ui[i] = qi[n - 4 * i + 12]; } const x = yr[n], y = yi[n]; for (let i = 0; i < K; i++) { const p = ur[i], q = ui[i], L = A[i]; v[2 * i] += p * x + q * y; v[2 * i + 1] += p * y - q * x; for (let j = 0; j <= i; j++) { L[2 * j] += p * ur[j] + q * ui[j]; L[2 * j + 1] += p * ui[j] - q * ur[j]; } } }
                const r = 1e-3 * A[0][0]; for (let i = 0; i < K; i++) { A[i][2 * i] += r; } H.push(cholesky(A, v, K)); }
            for (let n = 56; n < FS - 12; n++) { const x = Math.max(0, Math.min(nb - 1, n / T - 0.5)), b = Math.min(nb - 1, Math.floor(x)), c = Math.min(nb - 1, b + 1), g = x - b, U = H[b], V = H[c]; let a = 0, e = 0; for (let i = 0; i < K; i++) { const hr = U[2 * i] + g * (V[2 * i] - U[2 * i]), hi = U[2 * i + 1] + g * (V[2 * i + 1] - U[2 * i + 1]), p = qr[n - 4 * i + 12], q = qi[n - 4 * i + 12]; a += hr * p - hi * q; e += hr * q + hi * p; } yr[n] -= a; yi[n] -= e; }
        }
    }
    // A x = v, A hermitienne (moitié basse, complexes entrelacés)
    function cholesky(A, v, n) { for (let j = 0; j < n; j++) { for (let i = j; i < n; i++) { let u = A[i][2 * j], w = A[i][2 * j + 1]; for (let k = 0; k < j; k++) { const a = A[i][2 * k], b = A[i][2 * k + 1], c = A[j][2 * k], d = -A[j][2 * k + 1]; u -= a * c - b * d; w -= a * d + b * c; } if (i === j) { A[i][2 * i] = Math.sqrt(Math.max(u, 1e-12)); A[i][2 * i + 1] = 0; } else { A[i][2 * j] = u / A[j][2 * j]; A[i][2 * j + 1] = w / A[j][2 * j]; } } } const x = Float64Array.from(v); for (let i = 0; i < n; i++) { let u = x[2 * i], w = x[2 * i + 1]; for (let k = 0; k < i; k++) { const a = A[i][2 * k], b = A[i][2 * k + 1]; u -= a * x[2 * k] - b * x[2 * k + 1]; w -= a * x[2 * k + 1] + b * x[2 * k]; } x[2 * i] = u / A[i][2 * i]; x[2 * i + 1] = w / A[i][2 * i]; } for (let i = n - 1; i >= 0; i--) { let u = x[2 * i], w = x[2 * i + 1]; for (let k = i + 1; k < n; k++) { const a = A[k][2 * i], b = -A[k][2 * i + 1]; u -= a * x[2 * k] - b * x[2 * k + 1]; w -= a * x[2 * k + 1] + b * x[2 * k]; } x[2 * i] = u / A[i][2 * i]; x[2 * i + 1] = w / A[i][2 * i]; } return x; }
    const M = { VERSION, FS, BP, B0, B1, B2, PIC, SOCLE, C1, C2, AMP, V1, V2, R1, R2, GP, C0, REP, JK, FD, NSY, SPS, NG, LR, MARGE, Emetteur, Retard, Canal, Recepteur, lisser, choisir, canalLent, phasePic, signesPic, depart };
    if (enNode) { module.exports = M; } else { racine.NBTVP = M; }
})(typeof window !== 'undefined' ? window : this);
