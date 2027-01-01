/*
================================================================================
  Nom        : nbtv_ref.js
  Projet     : JPEG2DVB — NBTV numérique bande étroite (chantiers H1, H2, H3)
  Objet      : référence et simulateur de la chaîne complète :
               codeur vidéo MPEG-2 « allégé » progressif (4 niveaux, 4 boucles
               de prédiction) → trame (4 images / 1,024 s) → RS(204,188) de
               JPEG2DVB → FEC convolutive
               poinçonnée → 16QAM hiérarchique tournée, retard cyclique de Q,
               entrelacement de cellules → OFDM (FFT 256·k, garde 1/4, pilotes
               dispersés, préambule, symbole de signalisation) → canal (bruit,
               Watterson, décalage et dérive de fréquence, horloge, CW, filtre
               de bord) → récepteur (acquisition, synchro, estimation de canal,
               S/B par porteuse, démodulation souple, Viterbi) → décodeur vidéo
               avec validité par niveau et par macrobloc
  Auteur     : Eric PERRET
  Date       : 2026-12-17
  Version    : 0.15
  Plateforme : Node.js ou navigateur, aucune librairie
  Licence    : CC BY-NC 4.0
  Usage      : node : const N = require('./nbtv_ref.js') ;
               page : <script src="nbtv_ref.js"></script> → window.NBTV
  Historique : 0.1  2026-12-15  création (concept arrêté le 2026-12-14,
                                 prompt_nbtv.md 1.0)
               0.2  2026-12-15  option brut (Eric) : DQPSK différentiel en
                                 temps par porteuse, ni égaliseur ni CAG,
                                 HP seul
               0.3  2026-12-15  relevé trame par trame du récepteur (trace)
               0.4  2026-12-15  écart entier en différentiel entre porteuses
                                voisines du préambule (insensible au recul de
                                la fenêtre FFT, cause des faux sauts de ±2 cases)
               0.5  2026-12-15  porteuses pures (CW) : détection au périodogramme
                                d'acquisition, écrêtage du gabarit, réjection
                                par filtres coupe-bande complexes avant synchro
               0.6  2026-12-15  H2a (spec 1.0, P0 seul) : L2 et L3 à la suite de
                                L1 dans HP quand il n'y a pas de LP ; priorités
                                de régulation entières (classe, clé, MB) ;
                                fractions de budget entières (3/5) ; moyenne
                                intra entière ; mise à l'échelle d'un champ
                                BT.656 (Img.deChamp) et champ synthétique
               0.7  2026-12-15  H3a : émetteur entier (EmetteurE, SortieE) :
                                cellules entières, synthèse directe à 4·fe
                                avec fenêtre de garde, CIC 3 vers 80 MS/s,
                                décalage NCO, écrêtage ; codec inchangé
               0.8  2026-12-15  S1 embrouillé : cellule de signalisation en p
                                multipliée par 1 − 2·w[p] (suite des pilotes) ;
                                sans cela, mot de signalisation nul (compteur 0)
                                = impulsion (crête 1 010, écrêtage, débordement)
               0.9  2026-12-17  RS(204,188) de JPEG2DVB (Eric : réutiliser le
                                validé) devant la dispersion et le convolutif :
                                ⌊KHP/1 632⌋ mots par trame (1, 2, 4), charge
                                PL = 1 504 bits par mot, créneau ⌊PL/4⌋ (376,
                                752, 1 504), reste de la trame à zéro ; codeur et
                                décodeur repris de fpga_test/r1.js ; sans
                                entrelaceur de Forney (sa profondeur, 11 mots,
                                dépasserait 11 trames) ; option rs: false
                                (ancienne trame, comparaison)
               0.10 2026-12-17  images par trame réglables (Eric : la définition
                                passe avant le mouvement) : ni = 4, 2 ou 1
                                (≈ 4, 2, 1 i/s), signalé dans S1 (bits 4-5 du
                                mot, code 0 / 1 / 2 ; code 0 = ancien mot), le
                                récepteur s'adapte ; créneau ⌊PL/ni⌋ ; la source
                                est prise aux instants réels (pas de 4/ni) ;
                                L0 doublé et bords ne sont plus signalés
                                (options d'étude réglées des deux côtés)
               0.11 2026-12-17  taille de FFT réglable pour l'étude (opts.nf =
                                64, 128, 256, 512, 1 024 à k = 1 ; 256 = spec,
                                inchangé au bit près) : garde fixe 5,12 ms
                                (64·k), porteuses 2·round(25·nf/256)·k (bande
                                ≈ 2,5 kHz·k), symboles par trame round(12 800 /
                                (nf + 64)) (trame ≈ 1,024 s), S1 sur autant de
                                symboles qu'il faut pour 44 cellules ; RS : mot
                                raccourci en fin de trame si le reste dépasse 16
                                octets, seulement si nf ≠ 256 (spécification inchangée)
               0.12 2026-12-17  image strictement indépendante (Eric) : mode
                                intra (Codeur / Decodeur { intra: true }, défaut
                                de la Chaîne) : aucune prédiction, références
                                remises à 128 à chaque image, pas de recherche de
                                mouvement, L0 = image grossière entière (budget
                                hp − 9, MB classés par gain), un MB absent d'un
                                niveau reste au niveau inférieur de la même
                                image ; Codeur seul sans option : ancien mode
                                inter (vecteurs H2 inchangés), Chaîne { intra:
                                false } pour comparer
               0.13 2026-12-17  RS(204,188) aussi sur le flux LP (16QAM, L2/L3),
                                même règle de mots que HP (rswL, nRSL, PLL) ;
                                opts.rs commande les deux flux ; créneau LP
                                ⌊PLL/ni⌋ ; statistiques RS LP (rsMotsL…)
  Notes      : - le codec vidéo et la mise en trame sont au bit près (entiers) :
                 références des bancs VHDL de H2 et H3 ;
               - l'émetteur entier (§16) fait foi au bit près pour le modem
                 VHDL (H3) ; Emetteur et le récepteur restent en flottant
                 (H4 fixera la version entière du récepteur).
               0.15 2026-12-30  rsDetrame : verdict de chaque mot (justes)
================================================================================
*/
(function (racine) {
    'use strict';

    // =========================================================================
    // 1. Constantes
    // =========================================================================
    const VERSION = '0.15';
    const LY = 128, HY = 96, LC = 64, HC = 48;       // luminance, chrominance 4:2:0
    const NMBX = 8, NMBY = 6, NMB = 48;              // macroblocs 16 x 16
    const NIMG = 4;                                  // images par trame (maximum ; réglable : NI_CODE)
    const NI_CODE = [4, 2, 1];                       // code S1 (bits 4-5) → images par trame
    const NSYM = 40;                                 // symboles OFDM par trame (S0, S1, 38 de données) à nf = 256
    const NF_OK = [64, 128, 256, 512, 1024];         // tailles de FFT d'étude (k = 1), 256 = spécification
    const FE1 = 12500, N1 = 256, G1 = 64, P1 = 50;   // k = 1 : 12,5 kHz, FFT 256, garde 64, 50 porteuses
    const AMP_PIL = 4 / 3;                           // pilotes
    const RECUL = 0.125;                             // recul de la fenêtre FFT dans la garde (fraction de g)

    // Fin de bande (index zigzag) par niveau : [composante 0 = Y, 1 = C][niveau]
    const FIN = [[0, 5, 20, 63], [0, 2, 5, 5]];
    // Échelle de quantification : pas × QS[q] / 4
    const QS = [2, 3, 4, 5, 6, 8, 11, 16];
    const Q_DEFAUT = [2, 2, 2, 2];

    // Profils : modulation, rendements HP et LP, alpha (16QAM hiérarchique)
    const PROFILS = [
        { nom: 'P0 QPSK, HP 1/2', qam: false, alpha: 0, rHP: '1/2', rLP: null },
        { nom: 'P1 16QAM a2, HP 1/2, LP 2/3', qam: true, alpha: 2, rHP: '1/2', rLP: '2/3' },
        { nom: 'P2 16QAM a1, HP 1/2, LP 3/4', qam: true, alpha: 1, rHP: '1/2', rLP: '3/4' },
        { nom: 'P3 16QAM a1, HP 2/3, LP 3/4', qam: true, alpha: 1, rHP: '2/3', rLP: '3/4' }
    ];
    // Poinçonnage : info par période, motifs X et Y (1 = émis), ordre d'émission X1 Y1 X2 Y2 ...
    const POINCON = {
        '1/2': { p: 1, x: [1], y: [1] },
        '2/3': { p: 2, x: [1, 0], y: [1, 1] },
        '3/4': { p: 3, x: [1, 0, 1], y: [1, 1, 0] }
    };
    const ROT_QAM = 16.8 * Math.PI / 180, ROT_QPSK = 29.0 * Math.PI / 180;
    const KCODE = [1, 2, 4];

    // Watterson (UIT-R F.1487) : retard du 2e trajet (s), étalement Doppler (Hz)
    const WATTERSON = {
        aucun: null,
        bon: { tau: 0.0005, dop: 0.1 },
        moyen: { tau: 0.001, dop: 0.5 },
        mauvais: { tau: 0.002, dop: 1.0 }
    };

    // =========================================================================
    // 2. Outils : bits, Exp-Golomb, CRC, aléas, permutation
    // =========================================================================
    class BitW {
        constructor() { this.b = []; }
        put(v, n) { for (let i = n - 1; i >= 0; i--) { this.b.push((v >>> i) & 1); } }
        str(s) { for (let i = 0; i < s.length; i++) { this.b.push(s.charCodeAt(i) === 49 ? 1 : 0); } }
        ue(v) { const x = v + 1, n = 31 - Math.clz32(x); this.put(0, n); this.put(x, n + 1); }
        se(v) { this.ue(v > 0 ? 2 * v - 1 : -2 * v); }
        cat(a) { for (let i = 0; i < a.length; i++) { this.b.push(a[i]); } }
        get n() { return this.b.length; }
    }

    class ErreurLecture extends Error { }

    class BitR {
        constructor(bits, debut, fin) { this.b = bits; this.pos = debut || 0; this.fin = (fin === undefined) ? bits.length : fin; }
        bit() { if (this.pos >= this.fin) { throw new ErreurLecture('fin'); } return this.b[this.pos++]; }
        get(n) { let v = 0; for (let i = 0; i < n; i++) { v = (v << 1) | this.bit(); } return v >>> 0; }
        ue() { let z = 0; while (this.bit() === 0) { z++; if (z > 24) { throw new ErreurLecture('ue'); } } return ((1 << z) | this.get(z)) - 1; }
        se() { const k = this.ue(); return (k & 1) ? (k + 1) >> 1 : -(k >> 1); }
    }

    function crc8(bits, debut, fin) {                 // x^8 + x^2 + x + 1
        let c = 0;
        for (let i = debut; i < fin; i++) { const fb = ((c >> 7) & 1) ^ bits[i]; c = ((c << 1) & 0xFF) ^ (fb ? 0x07 : 0); }
        return c;
    }
    function crc6(bits, debut, fin) {                 // x^6 + x + 1
        let c = 0;
        for (let i = debut; i < fin; i++) { const fb = ((c >> 5) & 1) ^ bits[i]; c = ((c << 1) & 0x3F) ^ (fb ? 0x03 : 0); }
        return c;
    }
    function parite(x) { x ^= x >>> 16; x ^= x >>> 8; x ^= x >>> 4; x ^= x >>> 2; x ^= x >>> 1; return x & 1; }

    class Alea {                                      // xorshift32 + Box-Muller
        constructor(graine) { this.s = (graine >>> 0) || 0x2545F491; this.g = null; }
        u32() { let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this.s = s; return s; }
        unif() { return (this.u32() + 0.5) / 4294967296; }
        gauss() {
            if (this.g !== null) { const v = this.g; this.g = null; return v; }
            const u = this.unif(), v = this.unif(), r = Math.sqrt(-2 * Math.log(u));
            this.g = r * Math.sin(2 * Math.PI * v);
            return r * Math.cos(2 * Math.PI * v);
        }
    }

    // Permutation de Fisher-Yates sur un LCG 32 bits (définition de la spec, réalisable en VHDL)
    function permutation(n, graine) {
        const p = new Int32Array(n);
        for (let i = 0; i < n; i++) { p[i] = i; }
        let x = graine >>> 0;
        for (let i = n - 1; i >= 1; i--) {
            x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
            const j = Math.floor(x * (i + 1) / 4294967296);
            const t = p[i]; p[i] = p[j]; p[j] = t;
        }
        return p;
    }

    // Suite binaire du LFSR 11 bits (x^11 + x^2 + 1) : signes des pilotes et du préambule
    function lfsr11(n, graine) {
        const o = new Uint8Array(n);
        let r = graine & 0x7FF;
        for (let i = 0; i < n; i++) {
            const out = (r >> 10) & 1;
            const nb = ((r >> 10) ^ (r >> 1)) & 1;
            r = ((r << 1) | nb) & 0x7FF;
            o[i] = out;
        }
        return o;
    }

    // Dispersion d'énergie : PRBS 1 + x^14 + x^15, initialisation 100101010000000, remise à chaque trame
    function disperser(bits) {
        const o = new Uint8Array(bits.length);
        let r = 0x4A80;
        for (let i = 0; i < bits.length; i++) {
            const fb = ((r >> 13) ^ (r >> 14)) & 1;
            r = ((r << 1) | fb) & 0x7FFF;
            o[i] = bits[i] ^ fb;
        }
        return o;
    }

    // =========================================================================
    // 3. Tables MPEG-2 (zigzag, B.12, B.13, B.14), DCT et IDCT entières
    // =========================================================================
    const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
        35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];

    const DC_LUMA = ['100', '00', '01', '101', '110', '1110', '11110', '111110', '1111110', '11111110', '111111110', '111111111'];
    const DC_CHROMA = ['00', '01', '10', '110', '1110', '11110', '111110', '1111110', '11111110', '111111110', '1111111110', '1111111111'];
    const AC_VLC = {
        '0,1': '11', '1,1': '011', '0,2': '0100', '2,1': '0101', '0,3': '00101',
        '3,1': '00111', '4,1': '00110', '1,2': '000110', '5,1': '000111',
        '6,1': '000101', '7,1': '000100', '0,4': '0000110', '2,2': '0000100',
        '8,1': '0000111', '9,1': '0000101',
        '0,5': '00100110', '0,6': '00100001', '1,3': '00100101', '3,2': '00100100',
        '10,1': '00100111', '11,1': '00100011', '12,1': '00100010', '13,1': '00100000',
        '0,7': '0000001010', '1,4': '0000001100', '2,3': '0000001011', '4,2': '0000001111',
        '5,2': '0000001001', '14,1': '0000001110', '15,1': '0000001101', '16,1': '0000001000',
        '0,8': '000000011101', '0,9': '000000011000', '0,10': '000000010011', '0,11': '000000010000',
        '1,5': '000000011011', '2,4': '000000010100', '3,3': '000000011100', '4,3': '000000010010',
        '6,2': '000000011110', '7,2': '000000010101', '8,2': '000000010001', '17,1': '000000011111',
        '18,1': '000000011010', '19,1': '000000011001', '20,1': '000000010111', '21,1': '000000010110',
        '0,12': '0000000011010', '0,13': '0000000011001', '0,14': '0000000011000', '0,15': '0000000010111',
        '1,6': '0000000010110', '1,7': '0000000010101', '2,5': '0000000010100', '3,4': '0000000010011',
        '5,3': '0000000010010', '9,2': '0000000010001', '10,2': '0000000010000', '22,1': '0000000011111',
        '23,1': '0000000011110', '24,1': '0000000011101', '25,1': '0000000011100', '26,1': '0000000011011',
        '0,16': '00000000011111', '0,17': '00000000011110', '0,18': '00000000011101', '0,19': '00000000011100',
        '0,20': '00000000011011', '0,21': '00000000011010', '0,22': '00000000011001', '0,23': '00000000011000',
        '0,24': '00000000010111', '0,25': '00000000010110', '0,26': '00000000010101', '0,27': '00000000010100',
        '0,28': '00000000010011', '0,29': '00000000010010', '0,30': '00000000010001', '0,31': '00000000010000',
        '0,32': '000000000011000', '0,33': '000000000010111', '0,34': '000000000010110', '0,35': '000000000010101',
        '0,36': '000000000010100', '0,37': '000000000010011', '0,38': '000000000010010', '0,39': '000000000010001',
        '0,40': '000000000010000', '1,8': '000000000011111', '1,9': '000000000011110', '1,10': '000000000011101',
        '1,11': '000000000011100', '1,12': '000000000011011', '1,13': '000000000011010', '1,14': '000000000011001',
        '1,15': '0000000000010011', '1,16': '0000000000010010', '1,17': '0000000000010001', '1,18': '0000000000010000',
        '6,3': '0000000000010100', '11,2': '0000000000011010', '12,2': '0000000000011001', '13,2': '0000000000011000',
        '14,2': '0000000000010111', '15,2': '0000000000010110', '16,2': '0000000000010101', '27,1': '0000000000011111',
        '28,1': '0000000000011110', '29,1': '0000000000011101', '30,1': '0000000000011100', '31,1': '0000000000011011'
    };
    const AC_EOB = '10', AC_ESC = '000001';
    const AC_DEC = new Map();
    for (const k of Object.keys(AC_VLC)) { const [r, l] = k.split(',').map(Number); AC_DEC.set(AC_VLC[k], [r, l]); }
    const DCL_DEC = new Map(DC_LUMA.map((c, i) => [c, i]));
    const DCC_DEC = new Map(DC_CHROMA.map((c, i) => [c, i]));

    // Ordre du motif de blocs codés : popcount croissant puis valeur (bit b = bloc b : Y0 Y1 Y2 Y3 Cb Cr)
    const CBP_VAL = Array.from({ length: 64 }, (_, i) => i).sort((a, b) => (bitsUn(a) - bitsUn(b)) || (a - b));
    function bitsUn(x) { let c = 0; while (x) { c += x & 1; x >>>= 1; } return c; }
    const CBP_IDX = new Int32Array(64);
    CBP_VAL.forEach((v, i) => { CBP_IDX[v] = i; });

    // DCT entière de JPEG2DVB (page 02 3.0) : Ci = round(4096·c(k)/2·cos((2n+1)kπ/16))
    const CI = (function () {
        const c = new Int32Array(64);
        for (let k = 0; k < 8; k++) {
            for (let n = 0; n < 8; n++) {
                const ck = (k === 0) ? 1 / Math.SQRT2 : 1;
                c[k * 8 + n] = Math.round(4096 * ck / 2 * Math.cos((2 * n + 1) * k * Math.PI / 16));
            }
        }
        return c;
    })();
    // E : bloc 8x8 (ligne par ligne), valeurs -255..255 → S : F[v*8+u] ordre naturel
    function dct(blk) {
        const R = new Int32Array(64), F = new Int32Array(64);
        for (let y = 0; y < 8; y++) {
            for (let u = 0; u < 8; u++) {
                let s = 0;
                for (let x = 0; x < 8; x++) { s += CI[u * 8 + x] * blk[y * 8 + x]; }
                R[y * 8 + u] = (s + 32) >> 6;
            }
        }
        for (let v = 0; v < 8; v++) {
            for (let u = 0; u < 8; u++) {
                let s = 0;
                for (let y = 0; y < 8; y++) { s += CI[v * 8 + y] * R[y * 8 + u]; }
                F[v * 8 + u] = (s + 131072) >> 18;
            }
        }
        return F;
    }
    // IDCT entière (définition NBTV, identique au codeur et au décodeur : pas de dérive)
    // passe 1 : R[y][u] = (Σv Ci[v][y]·F[v][u] + 256) >> 9 ; passe 2 : f[y][x] = (Σu Ci[u][x]·R[y][u] + 16384) >> 15
    function idct(F, out) {
        const R = new Int32Array(64);
        for (let y = 0; y < 8; y++) {
            for (let u = 0; u < 8; u++) {
                let s = 0;
                for (let v = 0; v < 8; v++) { s += CI[v * 8 + y] * F[v * 8 + u]; }
                R[y * 8 + u] = (s + 256) >> 9;
            }
        }
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                let s = 0;
                for (let u = 0; u < 8; u++) { s += CI[u * 8 + x] * R[y * 8 + u]; }
                out[y * 8 + x] = (s + 16384) >> 15;
            }
        }
        return out;
    }

    // Pas de quantification : composante cp (0 Y, 1 C), niveau n, position zigzag z, échelle q ; 0 = position non autorisée
    function pas(cp, n, z, q) {
        if (z > FIN[cp][n]) { return 0; }
        let b;
        if (cp === 0) { b = (z === 0) ? [32, 16, 16, 16][n] : 16 + z; }
        else if (z === 0) { b = [256, 64, 16, 16][n]; }
        else if (z <= 2) { b = [0, 128, 32, 32][n]; }
        else { b = [0, 0, 32, 32][n]; }
        if (b === 0) { return 0; }
        return Math.max(1, (b * QS[q] + 2) >> 2);
    }
    // Table des pas [cp][n][q][z]
    const PAS = [0, 1].map(cp => [0, 1, 2, 3].map(n => QS.map((_, q) => Int32Array.from({ length: 64 }, (_, z) => pas(cp, n, z, q)))));

    // =========================================================================
    // 4. Images
    // =========================================================================
    class Img {
        constructor() { this.Y = new Uint8Array(LY * HY).fill(128); this.Cb = new Uint8Array(LC * HC).fill(128); this.Cr = new Uint8Array(LC * HC).fill(128); }
        copie() { const o = new Img(); o.Y.set(this.Y); o.Cb.set(this.Cb); o.Cr.set(this.Cr); return o; }
        static deRVB(rvb, l, h) {                     // rvb : Uint8 (r,v,b) de l x h → 128 x 96 par moyenne de boîtes
            const o = new Img(), R = new Float64Array(LY * HY), V = new Float64Array(LY * HY), B = new Float64Array(LY * HY), Nn = new Float64Array(LY * HY);
            for (let y = 0; y < h; y++) {
                const yy = Math.min(HY - 1, Math.floor(y * HY / h));
                for (let x = 0; x < l; x++) {
                    const xx = Math.min(LY - 1, Math.floor(x * LY / l)), i = yy * LY + xx, j = 3 * (y * l + x);
                    R[i] += rvb[j]; V[i] += rvb[j + 1]; B[i] += rvb[j + 2]; Nn[i]++;
                }
            }
            const cb = new Float64Array(LY * HY), cr = new Float64Array(LY * HY);
            for (let i = 0; i < LY * HY; i++) {
                const n = Nn[i] || 1, r = R[i] / n, v = V[i] / n, b = B[i] / n;
                o.Y[i] = sat(Math.round(0.299 * r + 0.587 * v + 0.114 * b));
                cb[i] = 128 - 0.168736 * r - 0.331264 * v + 0.5 * b;
                cr[i] = 128 + 0.5 * r - 0.418688 * v - 0.081312 * b;
            }
            for (let y = 0; y < HC; y++) {
                for (let x = 0; x < LC; x++) {
                    const a = 2 * y * LY + 2 * x;
                    o.Cb[y * LC + x] = sat(Math.round((cb[a] + cb[a + 1] + cb[a + LY] + cb[a + LY + 1]) / 4));
                    o.Cr[y * LC + x] = sat(Math.round((cr[a] + cr[a + 1] + cr[a + LY] + cr[a + LY + 1]) / 4));
                }
            }
            return o;
        }
        // Champ BT.656 (Y 720 x 288, Cb/Cr 360 x 288, niveaux studio conservés) → 128 x 96, 4:2:0.
        // Horizontal : 704 points actifs (Y à partir de 8, C à partir de 4) ; 11 points → 2 sorties,
        // poids 2,2,2,2,2,1 | 1,2,2,2,2,2. Vertical : 3 lignes (Y) ou 6 lignes (C) sommées.
        // Y = ((S + 16)·7944) >> 18 (S ≤ 33·255) ; C = ((S + 33)·3972) >> 18 (S ≤ 66·255).
        static deChamp(ch) {
            const o = new Img();
            const hsum = (lig, base, j, impair) => {
                const b = base + 11 * j;
                if (!impair) { return 2 * (lig[b] + lig[b + 1] + lig[b + 2] + lig[b + 3] + lig[b + 4]) + lig[b + 5]; }
                return lig[b + 5] + 2 * (lig[b + 6] + lig[b + 7] + lig[b + 8] + lig[b + 9] + lig[b + 10]);
            };
            for (let y = 0; y < HY; y++) {
                for (let x = 0; x < LY; x++) {
                    let S = 0;
                    for (let l = 0; l < 3; l++) { S += hsum(ch.Y.subarray((3 * y + l) * 720, (3 * y + l + 1) * 720), 8, x >> 1, x & 1); }
                    o.Y[y * LY + x] = ((S + 16) * 7944) >>> 18;
                }
            }
            for (const [src, dst] of [[ch.Cb, o.Cb], [ch.Cr, o.Cr]]) {
                for (let y = 0; y < HC; y++) {
                    for (let x = 0; x < LC; x++) {
                        let S = 0;
                        for (let l = 0; l < 6; l++) { S += hsum(src.subarray((6 * y + l) * 360, (6 * y + l + 1) * 360), 4, x >> 1, x & 1); }
                        dst[y * LC + x] = ((S + 33) * 3972) >>> 18;
                    }
                }
            }
            return o;
        }
        versRVB() {                                   // → Uint8Array 128 x 96 x 3
            const o = new Uint8Array(LY * HY * 3);
            for (let y = 0; y < HY; y++) {
                for (let x = 0; x < LY; x++) {
                    const Yv = this.Y[y * LY + x], c = (y >> 1) * LC + (x >> 1), cb = this.Cb[c] - 128, cr = this.Cr[c] - 128, j = 3 * (y * LY + x);
                    o[j] = sat(Math.round(Yv + 1.402 * cr));
                    o[j + 1] = sat(Math.round(Yv - 0.344136 * cb - 0.714136 * cr));
                    o[j + 2] = sat(Math.round(Yv + 1.772 * cb));
                }
            }
            return o;
        }
    }
    function sat(v) { return v < 0 ? 0 : (v > 255 ? 255 : v); }

    function psnr(a, b) {
        let s = 0;
        for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; }
        if (s === 0) { return 99; }
        return 10 * Math.log10(255 * 255 * a.length / s);
    }
    function psnrC(a, b) {                            // chrominance Cb + Cr
        let s = 0;
        for (let i = 0; i < a.Cb.length; i++) { const d = a.Cb[i] - b.Cb[i], e = a.Cr[i] - b.Cr[i]; s += d * d + e * e; }
        if (s === 0) { return 99; }
        return 10 * Math.log10(255 * 255 * 2 * a.Cb.length / s);
    }

    // Sources synthétiques (déterministes) : 'mire', 'visage', 'pano'
    // Champ BT.656 synthétique (bancs H2) : image synthétique agrandie au plus proche, plus un grain
    // déterministe de ±1 pour exercer les arrondis ; studio : Y 16..235, C 16..240
    function champSynth(type, i) {
        const im = sourceSynth(type, i), Y = new Uint8Array(720 * 288), Cb = new Uint8Array(360 * 288), Cr = new Uint8Array(360 * 288);
        let g = (0x9E3779B9 ^ (i * 2654435761)) >>> 0;
        const grain = () => { g ^= g << 13; g >>>= 0; g ^= g >>> 17; g ^= g << 5; g >>>= 0; return (g % 3) - 1; };
        const bor = (v, a, b) => Math.max(a, Math.min(b, v));
        for (let l = 0; l < 288; l++) {
            const yy = Math.min(HY - 1, (l / 3) | 0), yc = Math.min(HC - 1, (l / 6) | 0);
            for (let x = 0; x < 720; x++) {
                const xx = bor(Math.floor((x - 8) * LY / 704), 0, LY - 1);
                Y[l * 720 + x] = bor(16 + ((im.Y[yy * LY + xx] * 219 + 127) / 255 | 0) + grain(), 16, 235);
            }
            for (let x = 0; x < 360; x++) {
                const xc = bor(Math.floor((x - 4) * LC / 352), 0, LC - 1);
                Cb[l * 360 + x] = bor(16 + ((im.Cb[yc * LC + xc] * 224 + 127) / 255 | 0) + grain(), 16, 240);
                Cr[l * 360 + x] = bor(16 + ((im.Cr[yc * LC + xc] * 224 + 127) / 255 | 0) + grain(), 16, 240);
            }
        }
        return { Y, Cb, Cr };
    }
    function sourceSynth(type, i) {
        const rvb = new Uint8Array(LY * HY * 3);
        const px = (x, y, r, v, b) => { if (x < 0 || y < 0 || x >= LY || y >= HY) { return; } const j = 3 * (y * LY + x); rvb[j] = r; rvb[j + 1] = v; rvb[j + 2] = b; };
        if (type === 'mire') {
            const barres = [[235, 235, 235], [235, 235, 16], [16, 235, 235], [16, 235, 16], [235, 16, 235], [235, 16, 16], [16, 16, 235], [16, 16, 16]];
            for (let y = 0; y < HY; y++) {
                for (let x = 0; x < LY; x++) {
                    if (y < 64) { const c = barres[x >> 4]; px(x, y, c[0], c[1], c[2]); }
                    else { const g = Math.round(x * 255 / 127); px(x, y, g, g, g); }
                }
            }
            const t = (2 * i) % 192, xc = 8 + (t < 96 ? t : 192 - t);
            for (let y = 24; y < 40; y++) { for (let x = xc; x < xc + 16; x++) { px(x, y, 255, 255, 255); } }
            for (let y = 72; y < 88; y++) { for (let x = 120 - xc; x < 136 - xc; x++) { px(x, y, 200, 30, 30); } }
        } else if (type === 'visage') {
            for (let y = 0; y < HY; y++) {
                for (let x = 0; x < LY; x++) {
                    const a = 0.5 + 0.5 * Math.sin(x * 0.21) * Math.sin(y * 0.17);
                    px(x, y, Math.round(40 + 60 * a), Math.round(70 + 50 * a), Math.round(120 + 90 * (y / HY)));
                }
            }
            const cx = 64 + 6 * Math.sin(i * 0.2), cy = 50 + 3 * Math.sin(i * 0.13), ouv = 2 + 2 * Math.abs(Math.sin(i * 0.9));
            for (let y = 0; y < HY; y++) {
                for (let x = 0; x < LY; x++) {
                    const u = (x - cx) / 22, v = (y - cy) / 28;
                    if (u * u + v * v <= 1) { px(x, y, 225, 180, 150); }
                    const e1 = (x - cx + 8) * (x - cx + 8) + (y - cy + 8) * (y - cy + 8), e2 = (x - cx - 8) * (x - cx - 8) + (y - cy + 8) * (y - cy + 8);
                    if ((e1 < 9 || e2 < 9) && (i % 24) !== 0) { px(x, y, 30, 30, 60); }
                    if (Math.abs(y - (cy + 12)) < ouv && Math.abs(x - cx) < 8) { px(x, y, 150, 40, 50); }
                }
            }
        } else {
            for (let y = 0; y < HY; y++) {
                for (let x = 0; x < LY; x++) {
                    const xs = x + i, c = (((xs >> 3) + (y >> 3)) & 1) ? 200 : 60;
                    const s = Math.round(40 * Math.sin(xs * 0.3) * Math.cos(y * 0.25));
                    px(x, y, sat(c + s), sat(c - s), sat(110 + s));
                }
            }
        }
        return Img.deRVB(rvb, LY, HY);
    }

    // =========================================================================
    // 5. Codec vidéo : blocs, prédiction, reconstruction (commune codeur/décodeur)
    // =========================================================================
    // Bloc b (0..3 Y, 4 Cb, 5 Cr) du macrobloc mb : plan, largeur, hauteur, x0, y0
    function geoBloc(img, mb, b) {
        const mx = mb % NMBX, my = (mb / NMBX) | 0;
        if (b < 4) { return [img.Y, LY, HY, mx * 16 + (b & 1) * 8, my * 16 + (b >> 1) * 8]; }
        return [b === 4 ? img.Cb : img.Cr, LC, HC, mx * 8, my * 8];
    }
    function lireBloc(img, mb, b, out) {
        const [pl, l, , x0, y0] = geoBloc(img, mb, b);
        for (let y = 0; y < 8; y++) { for (let x = 0; x < 8; x++) { out[y * 8 + x] = pl[(y0 + y) * l + x0 + x]; } }
        return out;
    }
    // Prédiction : mode 2 = intra (128), sinon compensation de mouvement entière (chrominance : mv / 2 tronqué), bords répétés
    function predBloc(D, mb, b, mode, mvx, mvy, out) {
        if (mode === 2) { out.fill(128); return out; }
        const [pl, l, h, x0, y0] = geoBloc(D, mb, b);
        const dx = b < 4 ? mvx : (mvx / 2) | 0, dy = b < 4 ? mvy : (mvy / 2) | 0;
        for (let y = 0; y < 8; y++) {
            const yy = Math.min(h - 1, Math.max(0, y0 + y + dy));
            for (let x = 0; x < 8; x++) {
                const xx = Math.min(l - 1, Math.max(0, x0 + x + dx));
                out[y * 8 + x] = pl[yy * l + xx];
            }
        }
        return out;
    }
    function ecrireBloc(img, mb, b, v) {
        const [pl, l, , x0, y0] = geoBloc(img, mb, b);
        for (let y = 0; y < 8; y++) { for (let x = 0; x < 8; x++) { pl[(y0 + y) * l + x0 + x] = v[y * 8 + x]; } }
    }
    function nul64(t) { for (let i = 0; i < 64; i++) { if (t[i] !== 0) { return false; } } return true; }

    // Reconstruction d'un niveau n pour toute l'image.
    // Dprev : reconstruction précédente du niveau n ; modes/mvx/mvy : par MB ; Tbas : T du niveau n-1 (tableau [mb][b] ou null) ;
    // dq : Map mb → [6 Int32Array] des indices quantifiés (ordre naturel) ; q : échelle du niveau.
    // Retour : { T : [mb][b] Int32Array, D : Img }
    function reconstruireNiveau(n, Dprev, modes, mvx, mvy, Tbas, dq, q) {
        const D = new Img(), T = [], P = new Int32Array(64), R = new Int32Array(64), V = new Uint8Array(64);
        for (let mb = 0; mb < NMB; mb++) {
            T.push([]);
            const e = dq.get(mb);
            for (let b = 0; b < 6; b++) {
                const t = Tbas ? Int32Array.from(Tbas[mb][b]) : new Int32Array(64);
                if (e) {
                    const cp = b < 4 ? 0 : 1, ps = PAS[cp][n][q];
                    for (let z = 0; z <= FIN[cp][n]; z++) {
                        const nat = ZZ[z], v = e[b][nat];
                        if (v !== 0) { t[nat] = Math.max(-2048, Math.min(2048, t[nat] + v * ps[z])); }
                    }
                }
                T[mb].push(t);
                predBloc(Dprev, mb, b, modes[mb], mvx[mb], mvy[mb], P);
                if (nul64(t)) { for (let i = 0; i < 64; i++) { V[i] = P[i]; } }
                else { idct(t, R); for (let i = 0; i < 64; i++) { V[i] = sat(P[i] + R[i]); } }
                ecrireBloc(D, mb, b, V);
            }
        }
        return { T, D };
    }

    // =========================================================================
    // 6. Syntaxe d'un niveau (écriture / lecture)
    // =========================================================================
    // Entrée : { mb, type (L0 : 0 inter mv0, 1 inter mv, 2 intra), mvx, mvy, dq : [6 Int32Array] }
    // L0 : [en-tête 16 bits] ue(nombre) { ue(Δadresse) ue(type) [se mvx se mvy] (intra : 6 DC DPCM B.12/B.13 | ue(cbp) se(dc)...) } crc8
    // Ln : ue(nombre) { ue(Δadresse) ue(cbp-1) blocs run-level B.14 + EOB } crc8
    function ecrireNiveau(n, entrees, entete) {
        const w = new BitW();
        if (n === 0) { w.put(entete, 16); }
        w.ue(entrees.length);
        let der = -1;
        const pred = [0, 0, 0];
        for (const e of entrees) {
            w.ue(e.mb - der - 1); der = e.mb;
            if (n === 0) {
                w.ue(e.type);
                if (e.type === 1) { w.se(e.mvx); w.se(e.mvy); }
                if (e.type === 2) {
                    for (let b = 0; b < 6; b++) {
                        const c = b < 4 ? 0 : b - 3, v = e.dq[b][0], d = v - pred[c];
                        pred[c] = v;
                        ecrireDC(w, d, b < 4);
                    }
                } else {
                    let cbp = 0;
                    for (let b = 0; b < 6; b++) { if (e.dq[b][0] !== 0) { cbp |= 1 << b; } }
                    w.ue(CBP_IDX[cbp]);
                    for (let b = 0; b < 6; b++) { if (cbp & (1 << b)) { w.se(e.dq[b][0]); } }
                }
            } else {
                let cbp = 0;
                for (let b = 0; b < 6; b++) { if (!blocNul(e.dq[b], b < 4 ? 0 : 1, n)) { cbp |= 1 << b; } }
                w.ue(CBP_IDX[cbp] - 1);
                for (let b = 0; b < 6; b++) { if (cbp & (1 << b)) { ecrireRunLevel(w, e.dq[b], FIN[b < 4 ? 0 : 1][n]); } }
            }
        }
        const c = crc8(w.b, 0, w.n);
        w.put(c, 8);
        return w.b;
    }
    function blocNul(d, cp, n) { for (let z = 0; z <= FIN[cp][n]; z++) { if (d[ZZ[z]] !== 0) { return false; } } return true; }
    function ecrireDC(w, d, luma) {
        const a = Math.abs(d), taille = a === 0 ? 0 : 32 - Math.clz32(a);
        if (taille > 11) { throw new Error('DC hors plage'); }
        w.str(luma ? DC_LUMA[taille] : DC_CHROMA[taille]);
        if (taille > 0) { w.put(d > 0 ? d : d + (1 << taille) - 1, taille); }
    }
    function ecrireRunLevel(w, d, fin) {
        let run = 0;
        for (let z = 0; z <= fin; z++) {
            const v = d[ZZ[z]];
            if (v === 0) { run++; continue; }
            const a = Math.abs(v), code = AC_VLC[run + ',' + a];
            if (code) { w.str(code); w.put(v < 0 ? 1 : 0, 1); }
            else { w.str(AC_ESC); w.put(run, 6); w.put(v & 0xFFF, 12); }
            run = 0;
        }
        w.str(AC_EOB);
    }
    function lireVLC(r, table, max) {
        let s = '';
        for (let i = 0; i < max; i++) { s += r.bit() ? '1' : '0'; if (table.has(s)) { return table.get(s); } }
        throw new ErreurLecture('vlc');
    }
    function lireDC(r, luma) {
        const taille = lireVLC(r, luma ? DCL_DEC : DCC_DEC, 11);
        if (taille === 0) { return 0; }
        const v = r.get(taille);
        return (v >> (taille - 1)) ? v : v - (1 << taille) + 1;
    }
    function lireRunLevel(r, fin, d) {
        let z = 0;
        for (;;) {
            let s = '', rl = null, eob = false, esc = false;
            for (let i = 0; i < 17; i++) {
                s += r.bit() ? '1' : '0';
                if (s === AC_EOB) { eob = true; break; }
                if (s === AC_ESC) { esc = true; break; }
                if (AC_DEC.has(s)) { rl = AC_DEC.get(s); break; }
            }
            if (eob) { return; }
            let run, v;
            if (esc) { run = r.get(6); v = r.get(12); if (v >= 2048) { v -= 4096; } if (v === 0) { throw new ErreurLecture('esc'); } }
            else if (rl) { run = rl[0]; v = r.bit() ? -rl[1] : rl[1]; }
            else { throw new ErreurLecture('ac'); }
            z += run;
            if (z > fin) { throw new ErreurLecture('z'); }
            d[ZZ[z]] = v;
            z++;
        }
    }
    // Clé de régulation entière : gain SSE × 256 / bits (0 si le gain n'est pas positif)
    function cleGain(gain, lb) { return gain > 0 ? Math.floor(gain * 256 / Math.max(1, lb)) : 0; }
    // Niveau en fin de créneau : moins de 9 bits restants = niveau vide (le codeur l'a reconstruit vide)
    function lireReste(n, bits, debut) { return bits.length - debut < 9 ? { ok: true, entrees: [], fin: debut } : lireNiveau(n, bits, debut, bits.length); }
    // Lecture d'un niveau à partir de bits[debut..fin) ; retour { ok, entete, entrees, fin } (ok = CRC juste)
    function lireNiveau(n, bits, debut, fin) {
        try {
            const r = new BitR(bits, debut, fin);
            const entete = n === 0 ? r.get(16) : 0;
            const nb = r.ue();
            if (nb > NMB) { return { ok: false }; }
            const entrees = [];
            let der = -1;
            const pred = [0, 0, 0];
            for (let i = 0; i < nb; i++) {
                const mb = der + 1 + r.ue();
                if (mb >= NMB) { return { ok: false }; }
                der = mb;
                const e = { mb, type: 0, mvx: 0, mvy: 0, dq: [0, 1, 2, 3, 4, 5].map(() => new Int32Array(64)) };
                if (n === 0) {
                    e.type = r.ue();
                    if (e.type > 2) { return { ok: false }; }
                    if (e.type === 1) { e.mvx = r.se(); e.mvy = r.se(); if (Math.abs(e.mvx) > 7 || Math.abs(e.mvy) > 7) { return { ok: false }; } }
                    if (e.type === 2) {
                        for (let b = 0; b < 6; b++) { const c = b < 4 ? 0 : b - 3; pred[c] += lireDC(r, b < 4); e.dq[b][0] = pred[c]; }
                    } else {
                        const ci = r.ue();
                        if (ci > 63) { return { ok: false }; }
                        const cbp = CBP_VAL[ci];
                        for (let b = 0; b < 6; b++) { if (cbp & (1 << b)) { e.dq[b][0] = r.se(); } }
                    }
                } else {
                    const ci = r.ue() + 1;
                    if (ci > 63) { return { ok: false }; }
                    const cbp = CBP_VAL[ci];
                    for (let b = 0; b < 6; b++) { if (cbp & (1 << b)) { lireRunLevel(r, FIN[b < 4 ? 0 : 1][n], e.dq[b]); } }
                }
                entrees.push(e);
            }
            const p = r.pos, c = r.get(8);
            if (c !== crc8(bits, debut, p)) { return { ok: false }; }
            return { ok: true, entete, entrees, fin: r.pos };
        } catch (err) {
            if (err instanceof ErreurLecture) { return { ok: false }; }
            throw err;
        }
    }

    // =========================================================================
    // 7. Codeur vidéo
    // =========================================================================
    // Budgets d'une image (bits) : { hp, lp, l0sous } (l0sous > 0 : L0 doublé dans des sous-créneaux de cette taille)
    class Codeur {
        constructor(cfg) {
            cfg = cfg || {};
            this.q = (cfg.q || Q_DEFAUT).slice();
            this.ageMax = cfg.ageMax || 24;
            this.intra = cfg.intra === true;             // image indépendante (0.12)
            this.D = [new Img(), new Img(), new Img(), new Img()];
            this.age = new Int32Array(NMB).fill(1 << 20);
            this.cpt = 0;
        }
        // Recherche de mouvement ±7 sur la luminance de la reconstruction pleine (niveau 3)
        mouvement(src, mb) {
            const ref = this.D[3].Y, mx = (mb % NMBX) * 16, my = ((mb / NMBX) | 0) * 16;
            const sad = (dx, dy, borne) => {
                let s = 0;
                for (let y = 0; y < 16; y++) {
                    const yy = Math.min(HY - 1, Math.max(0, my + y + dy));
                    for (let x = 0; x < 16; x++) {
                        const xx = Math.min(LY - 1, Math.max(0, mx + x + dx));
                        s += Math.abs(src.Y[(my + y) * LY + mx + x] - ref[yy * LY + xx]);
                    }
                    if (s > borne) { return s; }
                }
                return s;
            };
            const s0 = sad(0, 0, 1e9);
            let best = s0 - 64, bx = 0, by = 0;
            for (let dy = -7; dy <= 7; dy++) {
                for (let dx = -7; dx <= 7; dx++) {
                    if (dx === 0 && dy === 0) { continue; }
                    const s = sad(dx, dy, best) + 4 * (Math.abs(dx) + Math.abs(dy));
                    if (s < best) { best = s; bx = dx; by = dy; }
                }
            }
            let moy = 0;
            for (let y = 0; y < 16; y++) { for (let x = 0; x < 16; x++) { moy += src.Y[(my + y) * LY + mx + x]; } }
            moy = (moy + 128) >> 8;                  // moyenne entière
            let sIntra = 0;
            for (let y = 0; y < 16; y++) { for (let x = 0; x < 16; x++) { sIntra += Math.abs(src.Y[(my + y) * LY + mx + x] - moy); } }
            return { s0, sb: (bx || by) ? best : s0, mvx: bx, mvy: by, sIntra };
        }
        // Indices quantifiés d'un MB au niveau n (mode, mv donnés), gain en SSE
        candidat(n, src, mb, mode, mvx, mvy, Tbas) {
            const P = new Int32Array(64), Sb = new Int32Array(64), Rr = new Int32Array(64), Rn = new Int32Array(64), diff = new Int32Array(64);
            const dq = [];
            let gain = 0, nonNul = false;
            for (let b = 0; b < 6; b++) {
                const cp = b < 4 ? 0 : 1, ps = PAS[cp][n][this.q[n]];
                predBloc(this.D[n], mb, b, mode, mvx, mvy, P);
                lireBloc(src, mb, b, Sb);
                for (let i = 0; i < 64; i++) { diff[i] = Sb[i] - P[i]; }
                const cible = dct(diff);
                const tb = Tbas ? Tbas[mb][b] : new Int32Array(64);
                const d = new Int32Array(64), t = Int32Array.from(tb);
                const rq = mode === 2 ? 2 : 1;
                for (let z = 0; z <= FIN[cp][n]; z++) {
                    const nat = ZZ[z], s = ps[z], e = cible[nat] - tb[nat], a = Math.abs(e);
                    let v = Math.floor((4 * a + rq * s) / (4 * s));
                    if (v > 2047) { v = 2047; }
                    if (v) { d[nat] = e < 0 ? -v : v; t[nat] = Math.max(-2048, Math.min(2048, t[nat] + d[nat] * s)); nonNul = true; }
                }
                dq.push(d);
                // gain : SSE avant (T bas) - SSE après (T bas + Δ)
                if (nul64(tb)) { Rr.fill(0); } else { idct(tb, Rr); }
                if (nul64(t)) { Rn.fill(0); } else { idct(t, Rn); }
                for (let i = 0; i < 64; i++) {
                    const a0 = Sb[i] - sat(P[i] + Rr[i]), a1 = Sb[i] - sat(P[i] + Rn[i]);
                    gain += a0 * a0 - a1 * a1;
                }
            }
            return { dq, gain, nonNul };
        }
        // Choix glouton des entrées d'un niveau pour tenir dans le budget (bits exacts)
        ajuster(n, cands, budget, entete) {
            cands.sort((a, b) => (b.classe - a.classe) || (b.cle - a.cle) || (a.mb - b.mb));
            let ret = cands.slice();
            let bits = ecrireNiveau(n, ret.slice().sort((a, b) => a.mb - b.mb), entete);
            while (bits.length > budget && ret.length) {
                ret.pop();
                bits = ecrireNiveau(n, ret.slice().sort((a, b) => a.mb - b.mb), entete);
            }
            return { entrees: ret.slice().sort((a, b) => a.mb - b.mb), bits };
        }
        coder(src, bud) {
            const q = this.q, cpt = this.cpt & 15;
            const entete = (cpt << 12) | (q[0] << 9) | (q[1] << 6) | (q[2] << 3) | q[3];
            const modes = new Int32Array(NMB), mvx = new Int32Array(NMB), mvy = new Int32Array(NMB), info = [];
            if (this.intra) { this.D = [new Img(), new Img(), new Img(), new Img()]; }   // aucune référence : tout à 128
            for (let mb = 0; mb < NMB; mb++) {
                if (this.intra) { modes[mb] = 2; info.push(null); continue; }
                if (this.age[mb] < (1 << 20)) { this.age[mb]++; }
                const m = this.mouvement(src, mb);
                info.push(m);
                if (this.age[mb] >= this.ageMax || m.sb > m.sIntra + 1024) { modes[mb] = 2; }
                else if (m.mvx || m.mvy) { modes[mb] = 1; mvx[mb] = m.mvx; mvy[mb] = m.mvy; }
            }
            // ---- niveau 0 (rétrogradations : intra → inter, mv → mv0 si le budget ne suffit pas)
            const budL0 = bud.l0sous > 0 ? bud.l0sous : (this.intra ? bud.hp - 9 : Math.min(Math.floor(bud.hp * 3 / 5), bud.hp - 9));
            let L0;
            for (;;) {
                const cands = [];
                for (let mb = 0; mb < NMB; mb++) {
                    const c = this.candidat(0, src, mb, modes[mb], mvx[mb], mvy[mb], null);
                    if (modes[mb] === 2 && this.intra) { const lb = ecrireNiveau(0, [{ mb: 0, type: 2, mvx: 0, mvy: 0, dq: c.dq }], 0).length - 26; cands.push({ mb, type: 2, mvx: 0, mvy: 0, dq: c.dq, classe: 2, cle: cleGain(c.gain, lb) }); }
                    else if (modes[mb] === 2) { cands.push({ mb, type: 2, mvx: 0, mvy: 0, dq: c.dq, classe: 2, cle: Math.min(this.age[mb], 1 << 20) }); }
                    else if (modes[mb] === 1) { cands.push({ mb, type: 1, mvx: mvx[mb], mvy: mvy[mb], dq: c.dq, classe: 1, cle: info[mb].s0 - info[mb].sb }); }
                    else if (c.nonNul) { const lb = ecrireNiveau(0, [{ mb: 0, type: 0, mvx: 0, mvy: 0, dq: c.dq }], 0).length - 26; cands.push({ mb, type: 0, mvx: 0, mvy: 0, dq: c.dq, classe: 0, cle: cleGain(c.gain, lb) }); }
                }
                L0 = this.ajuster(0, cands, budL0, entete);
                const garde = new Set(L0.entrees.map(e => e.mb));
                let change = false;
                for (let mb = 0; mb < NMB; mb++) {
                    if (modes[mb] !== 0 && !garde.has(mb)) { modes[mb] = 0; mvx[mb] = 0; mvy[mb] = 0; change = true; }
                }
                if (!change) { break; }
            }
            const dq0 = new Map(L0.entrees.map(e => [e.mb, e.dq]));
            const r0 = reconstruireNiveau(0, this.D[0], modes, mvx, mvy, null, dq0, q[0]);
            const parts = [L0.bits], T = [r0.T], nouv = [r0.D];
            // ---- niveaux 1 à 3
            // budgets : L1 = reste de HP ; sans LP (P0), L2 puis L3 prennent le reste de HP à la suite
            const budN = n => {
                const lg = parts.reduce((a, p) => a + p.length, 0);
                if (n === 1) { return bud.l0sous > 0 ? bud.hp - 2 * bud.l0sous : bud.hp - lg; }
                if (bud.lp <= 0) { return bud.l0sous > 0 ? 0 : bud.hp - lg; }
                if (n === 2) { return Math.min(Math.floor(bud.lp * 3 / 5), bud.lp - 9); }
                return bud.lp - parts[2].length;
            };
            for (let n = 1; n < 4; n++) {
                const budget = budN(n);
                let ent = [];
                if (budget >= 9) {
                    const cands = [];
                    for (let mb = 0; mb < NMB; mb++) {
                        const c = this.candidat(n, src, mb, modes[mb], mvx[mb], mvy[mb], T[n - 1]);
                        if (!c.nonNul) { continue; }
                        const lb = ecrireNiveau(n, [{ mb: 0, dq: c.dq }], 0).length - 10;
                        cands.push({ mb, dq: c.dq, classe: modes[mb] === 2 ? 1 : 0, cle: cleGain(c.gain, lb) });
                    }
                    const a = this.ajuster(n, cands, budget, 0);
                    ent = a.entrees;
                    parts.push(a.bits);
                } else {
                    parts.push([]);
                }
                const dqn = new Map(ent.map(e => [e.mb, e.dq]));
                const rn = reconstruireNiveau(n, this.D[n], modes, mvx, mvy, T[n - 1], dqn, q[n]);
                T.push(rn.T); nouv.push(rn.D);
            }
            for (let mb = 0; mb < NMB; mb++) { if (modes[mb] === 2) { this.age[mb] = 0; } }
            this.D = nouv;
            this.cpt++;
            // ---- créneaux
            const hp = new Uint8Array(bud.hp), lp = new Uint8Array(Math.max(0, bud.lp));
            if (bud.l0sous > 0) { hp.set(parts[0], 0); hp.set(parts[0], bud.l0sous); hp.set(parts[1], 2 * bud.l0sous); }
            else { let o = 0; for (let n = 0; n < (bud.lp > 0 ? 2 : 4); n++) { hp.set(parts[n], o); o += parts[n].length; } }
            if (bud.lp > 0) { lp.set(parts[2], 0); lp.set(parts[3], parts[2].length); }
            return { hp, lp, bits: parts.map(p => p.length), modes, D: this.D };
        }
    }

    // =========================================================================
    // 8. Décodeur vidéo (validité par niveau et par MB, affichage au meilleur niveau valide)
    // =========================================================================
    class Decodeur {
        constructor(cfg) {
            this.intra = !!(cfg && cfg.intra === true);
            this.D = [new Img(), new Img(), new Img(), new Img()];
            this.valide = [0, 1, 2, 3].map(() => new Uint8Array(NMB));
            this.attendu = -1;
            this.aff = new Img();
        }
        // MB touchés par la référence décalée d'un MB (luminance)
        refsValides(n, mb, mode, mvx, mvy) {
            if (mode === 2) { return 1; }
            const mx = (mb % NMBX) * 16 + mvx, my = ((mb / NMBX) | 0) * 16 + mvy;
            const x0 = Math.max(0, Math.min(NMBX - 1, Math.floor(mx / 16))), x1 = Math.max(0, Math.min(NMBX - 1, Math.floor((mx + 15) / 16)));
            const y0 = Math.max(0, Math.min(NMBY - 1, Math.floor(my / 16))), y1 = Math.max(0, Math.min(NMBY - 1, Math.floor((my + 15) / 16)));
            for (let y = y0; y <= y1; y++) { for (let x = x0; x <= x1; x++) { if (!this.valide[n][y * NMBX + x]) { return 0; } } }
            return 1;
        }
        // hp, lp : bits du créneau (null si trame perdue) ; bud : budgets ; retour { ok:[4], aff, D }
        decoder(hp, lp, bud) {
            const ok = [false, false, false, false];
            if (!hp) { this.toutInvalider(); this.attendu = -1; return { ok, aff: this.aff, D: this.D, cpt: -1 }; }
            let l0 = lireNiveau(0, hp, 0, bud.l0sous > 0 ? bud.l0sous : hp.length);
            if (!l0.ok && bud.l0sous > 0) { l0 = lireNiveau(0, hp, bud.l0sous, 2 * bud.l0sous); }
            if (!l0.ok) { this.toutInvalider(); this.attendu = -1; return { ok, aff: this.aff, D: this.D, cpt: -1 }; }
            const ent = l0.entete, cpt = ent >> 12, q = [(ent >> 9) & 7, (ent >> 6) & 7, (ent >> 3) & 7, ent & 7];
            if (this.attendu >= 0 && cpt !== this.attendu) { this.toutInvalider(); }
            this.attendu = (cpt + 1) & 15;
            if (this.intra) { this.D = [new Img(), new Img(), new Img(), new Img()]; }   // image indépendante : références à 128
            const modes = new Int32Array(NMB), mvx = new Int32Array(NMB), mvy = new Int32Array(NMB);
            for (const e of l0.entrees) { modes[e.mb] = e.type; mvx[e.mb] = e.mvx; mvy[e.mb] = e.mvy; }
            const niv = [l0];
            niv.push(lireReste(1, hp, bud.l0sous > 0 ? 2 * bud.l0sous : l0.fin));
            if (bud.lp > 0 && lp) {
                const l2 = lireNiveau(2, lp, 0, lp.length);
                niv.push(l2);
                niv.push(l2.ok ? lireNiveau(3, lp, l2.fin, lp.length) : { ok: false });
            } else if (bud.lp > 0) {
                niv.push({ ok: false }, { ok: false });
            } else if (bud.l0sous > 0) {
                niv.push({ ok: true, entrees: [] }, { ok: true, entrees: [] });
            } else {                                  // P0 : L2 et L3 à la suite de L1 dans HP
                const l2 = niv[1].ok ? lireReste(2, hp, niv[1].fin) : { ok: false };
                niv.push(l2, l2.ok ? lireReste(3, hp, l2.fin) : { ok: false });
            }
            let Tbas = null, perdu = false;
            for (let n = 0; n < 4; n++) {
                if (!perdu && niv[n].ok) {
                    const dq = new Map(niv[n].entrees.map(e => [e.mb, e.dq]));
                    const r = reconstruireNiveau(n, this.D[n], modes, mvx, mvy, Tbas, dq, q[n]);
                    const nv = new Uint8Array(NMB);
                    for (let mb = 0; mb < NMB; mb++) { nv[mb] = this.intra ? 1 : this.refsValides(n, mb, modes[mb], mvx[mb], mvy[mb]); }
                    this.valide[n] = nv;
                    this.D[n] = r.D; Tbas = r.T; ok[n] = true;
                } else {
                    perdu = true;
                    this.D[n] = this.D[n - 1].copie();
                    this.valide[n].fill(0);
                }
            }
            // affichage : par MB, meilleur niveau valide (niveau 0 si aucun)
            const aff = new Img(), V = new Int32Array(64);
            for (let mb = 0; mb < NMB; mb++) {
                let m = 0;
                for (let n = 3; n >= 0; n--) { if (this.valide[n][mb]) { m = n; break; } }
                for (let b = 0; b < 6; b++) { lireBloc(this.D[m], mb, b, V); ecrireBloc(aff, mb, b, V); }
            }
            this.aff = aff;
            return { ok, aff, D: this.D, cpt };
        }
        toutInvalider() { for (let n = 0; n < 4; n++) { this.valide[n].fill(0); } }
    }

    // =========================================================================
    // 9. FEC : convolutif K = 7 (171, 133), poinçonnage, Viterbi souple
    // =========================================================================
    // Registre : s7 = (bit << 6) | r6 ; X = parité(s7 & 0x79), Y = parité(s7 & 0x5B) ; r6 = s7 >> 1 (JPEG2DVB page 12)
    function convCoder(bits, rendement) {
        const pc = POINCON[rendement], out = [];
        let r6 = 0, ph = 0;
        const n = bits.length + 6;
        for (let i = 0; i < n; i++) {
            const b = i < bits.length ? bits[i] : 0, s7 = (b << 6) | r6;
            const x = parite(s7 & 0x79), y = parite(s7 & 0x5B);
            r6 = s7 >> 1;
            if (pc.x[ph]) { out.push(x); }
            if (pc.y[ph]) { out.push(y); }
            ph = (ph + 1) % pc.p;
        }
        return out;
    }
    function longueurCodee(nInfo, rendement) {       // nInfo + 6 (queue) étapes
        const pc = POINCON[rendement];
        let L = 0;
        for (let i = 0; i < nInfo + 6; i++) { const ph = i % pc.p; L += pc.x[ph] + pc.y[ph]; }
        return L;
    }
    function infoMax(cap, rendement) {               // plus grand nInfo tel que longueurCodee(nInfo) ≤ cap
        if (!rendement || cap <= 0) { return 0; }
        const pc = POINCON[rendement], parPer = pc.x.reduce((a, b) => a + b, 0) + pc.y.reduce((a, b) => a + b, 0);
        let n = Math.floor(cap / parPer) * pc.p - 6;
        while (n > 0 && longueurCodee(n + 1, rendement) <= cap) { n++; }
        while (n > 0 && longueurCodee(n, rendement) > cap) { n--; }
        return Math.max(0, n);
    }
    const VIT = (function () {
        const ox = new Uint8Array(128), oy = new Uint8Array(128);
        for (let s7 = 0; s7 < 128; s7++) { ox[s7] = parite(s7 & 0x79); oy[s7] = parite(s7 & 0x5B); }
        return { ox, oy };
    })();
    // llr : valeurs souples (> 0 : bit 0) dans l'ordre d'émission ; retour : nInfo bits
    function viterbi(llr, nInfo, rendement) {
        const pc = POINCON[rendement], n = nInfo + 6;
        const lx = new Float64Array(n), ly = new Float64Array(n);
        let k = 0;
        for (let i = 0; i < n; i++) {
            const ph = i % pc.p;
            if (pc.x[ph]) { lx[i] = k < llr.length ? llr[k] : 0; k++; }
            if (pc.y[ph]) { ly[i] = k < llr.length ? llr[k] : 0; k++; }
        }
        let pm = new Float64Array(64).fill(-1e30);
        pm[0] = 0;
        const surv = new Uint8Array(n * 64);
        for (let i = 0; i < n; i++) {
            const npm = new Float64Array(64);
            for (let ns = 0; ns < 64; ns++) {
                const s7a = ns << 1, s7b = (ns << 1) | 1;
                const ma = pm[s7a & 0x3F] + (VIT.ox[s7a] ? -lx[i] : lx[i]) + (VIT.oy[s7a] ? -ly[i] : ly[i]);
                const mb = pm[s7b & 0x3F] + (VIT.ox[s7b] ? -lx[i] : lx[i]) + (VIT.oy[s7b] ? -ly[i] : ly[i]);
                if (mb > ma) { npm[ns] = mb; surv[i * 64 + ns] = 1; } else { npm[ns] = ma; }
            }
            pm = npm;
        }
        const out = new Uint8Array(n);
        let ns = 0;
        for (let i = n - 1; i >= 0; i--) {
            const s7 = (ns << 1) | surv[i * 64 + ns];
            out[i] = (s7 >> 6) & 1;
            ns = s7 & 0x3F;
        }
        return out.slice(0, nInfo);
    }

    // =========================================================================
    // 9 bis. Reed-Solomon (204,188) de JPEG2DVB : GF(2⁸) 0x11D, racines λ⁰ à λ¹⁵
    //   (repris tel quel de fpga_test/r1.js 1.0, validé) et mise en trame
    // =========================================================================
    const RS_N = 204, RS_K = 188, RS_BN = 8 * RS_N, RS_BK = 8 * RS_K;
    const GEXP = new Uint8Array(512), GLOG = new Uint8Array(256);
    (function () { let x = 1; for (let i = 0; i < 255; i++) { GEXP[i] = x; GLOG[x] = i; x <<= 1; if (x & 256) { x ^= 0x11D; } } for (let i = 255; i < 512; i++) { GEXP[i] = GEXP[i - 255]; } })();
    function gmul(a, b) { return (a && b) ? GEXP[GLOG[a] + GLOG[b]] : 0; }
    function gdiv(a, b) { return a ? GEXP[(GLOG[a] + 255 - GLOG[b]) % 255] : 0; }
    function gevalp(p, x) { let s = 0; for (let i = p.length - 1; i >= 0; i--) { s = gmul(s, x) ^ p[i]; } return s; }
    const RS_GEN = (function () {             // g(x) = Π (x − λ^i), du plus haut degré au plus bas
        let g = [1];
        for (let i = 0; i < 16; i++) {
            const r = GEXP[i], n = new Array(g.length + 1).fill(0);
            for (let j = 0; j < g.length; j++) { n[j] ^= g[j]; n[j + 1] ^= gmul(g[j], r); }
            g = n;
        }
        return g;
    })();
    // rsCoder : paquet de 188 octets → mot de 204 octets (parité en fin)
    function rsCoder(p) {
        const c = new Uint8Array(RS_N), r = new Uint8Array(16);
        c.set(p, 0);
        for (let i = 0; i < RS_K; i++) {
            const f = p[i] ^ r[0];
            for (let j = 0; j < 15; j++) { r[j] = r[j + 1] ^ gmul(f, RS_GEN[j + 1]); }
            r[15] = gmul(f, RS_GEN[16]);
        }
        c.set(r, RS_K);
        return c;
    }
    // rsDecoder : mot de 204 octets en c[o..o+203], corrigé sur place → { n : octets
    //   corrigés (−1 : non corrigible), bits } ; erreurs seules (Berlekamp-Massey, Forney)
    function rsDecoder(c, o) {
        const Sy = new Uint8Array(16); let nul = true;
        for (let i = 0; i < 16; i++) { let s = 0; const a = GEXP[i]; for (let j = 0; j < RS_N; j++) { s = gmul(s, a) ^ c[o + j]; } Sy[i] = s; if (s) { nul = false; } }
        if (nul) { return { n: 0, bits: 0 }; }
        let Lam = [1], B = [1], Lg = 0, m = 1, b = 1;
        for (let n = 0; n < 16; n++) {
            let d = 0;
            for (let i = 0; i <= Lg && i < Lam.length; i++) { if (n - i >= 0) { d ^= gmul(Lam[i], Sy[n - i]); } }
            if (d === 0) { m++; continue; }
            const coef = gdiv(d, b), T = Lam.slice(), nl = Math.max(Lam.length, B.length + m), N = new Array(nl).fill(0);
            for (let i = 0; i < Lam.length; i++) { N[i] = Lam[i]; }
            for (let i = 0; i < B.length; i++) { N[i + m] ^= gmul(coef, B[i]); }
            Lam = N;
            if (2 * Lg <= n) { Lg = n + 1 - Lg; B = T; b = d; m = 1; } else { m++; }
        }
        while (Lam.length > 1 && Lam[Lam.length - 1] === 0) { Lam.pop(); }
        const deg = Lam.length - 1;
        if (deg !== Lg || 2 * deg > 16) { return { n: -1, bits: 0 }; }
        const Om = new Array(16).fill(0);
        for (let i = 0; i < 16; i++) { for (let j = 0; j < Lam.length && i + j < 16; j++) { Om[i + j] ^= gmul(Sy[i], Lam[j]); } }
        const dLam = Lam.map(function (v, i) { return (i & 1) ? v : 0; }).slice(1);
        const pos = [], val = [];
        for (let p = 0; p < RS_N; p++) {
            const e = RS_N - 1 - p, Xi = GEXP[(255 - e) % 255];
            if (gevalp(Lam, Xi) === 0) {
                const den = gevalp(dLam, Xi);
                if (!den) { return { n: -1, bits: 0 }; }
                pos.push(p); val.push(gmul(GEXP[e], gdiv(gevalp(Om, Xi), den)));
            }
        }
        if (pos.length !== deg) { return { n: -1, bits: 0 }; }
        for (let k = 0; k < pos.length; k++) { c[o + pos[k]] ^= val[k]; }
        for (let i = 0; i < 16; i++) {
            let s = 0; const a = GEXP[i]; for (let j = 0; j < RS_N; j++) { s = gmul(s, a) ^ c[o + j]; }
            if (s) { for (let k = 0; k < pos.length; k++) { c[o + pos[k]] ^= val[k]; } return { n: -1, bits: 0 }; }
        }
        let nb = 0, nc = 0;
        for (let k = 0; k < pos.length; k++) { let v = val[k]; if (v) { nc++; } while (v) { nb += v & 1; v >>= 1; } }
        return { n: nc, bits: nb };
    }
    // rsTrame : charge (PL bits) → bits d'information de la trame (KHP) : mots RS de
    //   geo.rsw octets (204, ou raccourci : zéros virtuels en tête), octets poids fort
    //   en premier, reste à zéro ; sans RS (nRS = 0) : recopie
    //   voie 'L' : flux LP (geo.rswL, geo.KLP, geo.PLL) (0.13)
    function rsVoie(geo, voie) {
        return voie === 'L' ? { rsw: geo.rswL, K: geo.KLP, PL: geo.PLL } : { rsw: geo.rsw, K: geo.KHP, PL: geo.PL };
    }
    function rsTrame(info, geo, voie) {
        const v = rsVoie(geo, voie);
        const o = new Uint8Array(v.K);
        if (!v.rsw.length) { o.set(info.subarray(0, v.K)); return o; }
        let bi = 0, bo = 0;
        for (const nw of v.rsw) {
            const z = RS_N - nw, p = new Uint8Array(RS_K), nk = 8 * (nw - 16);
            for (let i = 0; i < nk; i++) { const j = 8 * z + i; p[j >> 3] |= (info[bi + i] & 1) << (7 - (j & 7)); }
            const c = rsCoder(p);
            for (let i = 0; i < 8 * nw; i++) { const j = 8 * z + i; o[bo + i] = (c[j >> 3] >> (7 - (j & 7))) & 1; }
            bi += nk; bo += 8 * nw;
        }
        return o;
    }
    // rsDetrame : bits décodés (KHP) → { info (PL bits), mots, echecs, octets }
    function rsDetrame(bits, geo, voie) {
        const v = rsVoie(geo, voie);
        if (!v.rsw.length) { return { info: bits.slice(0, v.PL), mots: 0, echecs: 0, octets: 0 }; }
        const info = new Uint8Array(v.PL);
        const justes = []; let echecs = 0, octets = 0, bi = 0, bo = 0;
        for (const nw of v.rsw) {
            const z = RS_N - nw, c = new Uint8Array(RS_N), nk = 8 * (nw - 16);
            for (let i = 0; i < 8 * nw; i++) { const j = 8 * z + i; c[j >> 3] |= (bits[bo + i] & 1) << (7 - (j & 7)); }
            const r = rsDecoder(c, 0);
            let tete = false;
            for (let i = 0; i < z; i++) { if (c[i]) { tete = true; } }
            if (r.n < 0 || tete) { echecs++; justes.push(false); } else { octets += r.n; justes.push(true); }
            for (let i = 0; i < nk; i++) { const j = 8 * z + i; info[bi + i] = (c[j >> 3] >> (7 - (j & 7))) & 1; }
            bi += nk; bo += 8 * nw;
        }
        return { info, mots: v.rsw.length, echecs, octets, justes };
    }

    // =========================================================================
    // 10. FFT complexe (radix 2, en place) et filtres
    // =========================================================================
    function fft(re, im, inverse) {
        const n = re.length;
        for (let i = 1, j = 0; i < n; i++) {
            let bit = n >> 1;
            for (; j & bit; bit >>= 1) { j ^= bit; }
            j ^= bit;
            if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
        }
        for (let len = 2; len <= n; len <<= 1) {
            const ang = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
            for (let i = 0; i < n; i += len) {
                let cr = 1, ci = 0;
                for (let j = 0; j < len / 2; j++) {
                    const a = i + j, b = a + len / 2;
                    const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
                    re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
                    const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
                }
            }
        }
        const s = 1 / Math.sqrt(n);
        for (let i = 0; i < n; i++) { re[i] *= s; im[i] *= s; }
    }
    function concevoirFIR(ntaps, fc) {               // sinus cardinal fenêtré (Blackman), gain continu 1
        const h = new Float64Array(ntaps), m = (ntaps - 1) / 2;
        let s = 0;
        for (let i = 0; i < ntaps; i++) {
            const t = i - m, w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / (ntaps - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (ntaps - 1));
            h[i] = (t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t)) * w;
            s += h[i];
        }
        for (let i = 0; i < ntaps; i++) { h[i] /= s; }
        return h;
    }
    class TamponC {                                   // tampon complexe extensible
        constructor() { this.re = new Float64Array(4096); this.im = new Float64Array(4096); this.n = 0; }
        ajouter(r, i) {
            if (this.n >= this.re.length) {
                const nr = new Float64Array(this.re.length * 2), ni = new Float64Array(this.re.length * 2);
                nr.set(this.re); ni.set(this.im); this.re = nr; this.im = ni;
            }
            this.re[this.n] = r; this.im[this.n] = i; this.n++;
        }
        retirer(k) { this.re.copyWithin(0, k, this.n); this.im.copyWithin(0, k, this.n); this.n -= k; }
    }

    // =========================================================================
    // 11. Géométrie de la trame OFDM
    // =========================================================================
    const _geo = new Map();
    function geometrie(k, profil, bords, opts) {
        opts = opts || {};
        const brut = opts.brut === true;
        const cle = [k, profil, bords ? 1 : 0, opts.rotation === false ? 0 : 1, opts.entrelace === false ? 0 : 1, brut ? 1 : 0, opts.rs === false ? 0 : 1, opts.nf || N1].join(',');
        if (_geo.has(cle)) { return _geo.get(cle); }
        const nf = NF_OK.indexOf(opts.nf) >= 0 ? opts.nf : N1;
        const n = nf * k, g = G1 * k, ns = n + g, P = 2 * Math.round(P1 * nf / (2 * N1)) * k, demi = P / 2, fe = FE1 * k;
        const nsym = Math.round(NSYM * (N1 + G1) / (nf + G1));
        const binDe = p => { const c = p < demi ? p - demi : p - demi + 1; return (c + n) % n; };
        const cDe = p => (p < demi ? p - demi : p - demi + 1);
        const pilote = (p, s) => p === 0 || p === P - 1 || (p % 12) === 3 * (s % 4);
        // signalisation : 44 cellules au moins, symboles 1..s1n
        let s1n = 0;
        const sig = [], sigc = [];
        while (sigc.length < 44) {
            s1n++;
            for (let p = 0; p < P; p++) { if (!pilote(p, s1n)) { sigc.push(s1n * P + p); if (s1n === 1) { sig.push(p); } } }
        }
        const w = lfsr11(P, 0x7FF), u = lfsr11(P, 0x2AB);
        const vPil = Float64Array.from({ length: P }, (_, p) => (1 - 2 * w[p]) * AMP_PIL);
        const vPre = Float64Array.from({ length: P }, (_, p) => ((cDe(p) & 1) === 0 ? Math.SQRT2 * (1 - 2 * u[p]) : 0));
        const Pe = (bords && PROFILS[profil].qam && !brut) ? Math.round(P / 10) : 0;
        const centre = [], bord = [];
        for (let s = 1 + s1n; s < nsym; s++) {
            for (let p = 0; p < P; p++) {
                if (pilote(p, s)) { continue; }
                ((p < Pe || p >= P - Pe) ? bord : centre).push(s * P + p);
            }
        }
        const pr = PROFILS[profil];
        const ens = [
            { cellules: Int32Array.from(centre), mod: brut ? 'dqpsk' : (pr.qam ? 'qam' : 'qpsk') },
            { cellules: Int32Array.from(bord), mod: 'qpsk' }
        ];
        ens.forEach((e, i) => {
            e.perm = opts.entrelace === false ? Int32Array.from({ length: e.cellules.length }, (_, j) => j) : permutation(e.cellules.length, 1 + 7919 * i + 104729 * k);
            e.pts = e.mod === 'dqpsk' ? constellation('qpsk', 0, 0) : constellation(e.mod, pr.alpha, opts.rotation === false ? 0 : (e.mod === 'qam' ? ROT_QAM : ROT_QPSK));
        });
        const nC = centre.length, nB = bord.length;
        const capHP = 2 * (nC + nB), capLP = (pr.qam && !brut) ? 2 * nC : 0;
        const KHP = infoMax(capHP, pr.rHP), KLP = infoMax(capLP, pr.rLP);
        const vSig = Int8Array.from({ length: P }, (_, p) => 1 - 2 * w[p]);   // embrouillage de S1 (0.8)
        // RS (0.9) : mots de 204 octets ; étude nf ≠ 256 : plus un mot raccourci si le reste dépasse 16 octets (0.11)
        const motsRS = (K) => {
            const m = [];
            if (opts.rs !== false) {
                for (let w = 0; w < Math.floor(K / RS_BN); w++) { m.push(RS_N); }
                const reste = Math.floor((K - m.length * RS_BN) / 8);
                if (reste > 16 && nf !== N1) { m.push(reste); }   // nf = 256 : spécification 1.3 inchangée
            }
            return m;
        };
        const charge = (m, K) => (m.length ? m.reduce((a, nw) => a + 8 * (nw - 16), 0) : K);
        const rsw = motsRS(KHP), rswL = motsRS(KLP);          // LP protégé aussi (0.13)
        const nRS = rsw.length, PL = charge(rsw, KHP), nRSL = rswL.length, PLL = charge(rswL, KLP);
        const geo = { k, nf, nsym, s1n, sigc, n, g, ns, P, demi, fe, df: fe / n, binDe, cDe, pilote, vPil, vPre, sig, vSig, ens, capHP, capLP, KHP, KLP, nRS, rsw, PL, nRSL, rswL, PLL, profil, bords: !!bords, brut, longTrame: nsym * ns };
        _geo.set(cle, geo);
        return geo;
    }
    // Points : { I, Q (tournés), b : [h0, h1, l0, l1] ou [h0, h1] }
    function constellation(mod, alpha, theta) {
        const pts = [], c = Math.cos(theta), s = Math.sin(theta);
        if (mod === 'qam') {
            const nrm = Math.sqrt(alpha * alpha + (alpha + 2) * (alpha + 2));
            for (let v = 0; v < 16; v++) {
                const h0 = (v >> 3) & 1, h1 = (v >> 2) & 1, l0 = (v >> 1) & 1, l1 = v & 1;
                const I = (1 - 2 * h0) * (l0 ? alpha + 2 : alpha) / nrm, Q = (1 - 2 * h1) * (l1 ? alpha + 2 : alpha) / nrm;
                pts.push({ I: I * c - Q * s, Q: I * s + Q * c, b: [h0, h1, l0, l1] });
            }
        } else {
            for (let v = 0; v < 4; v++) {
                const h0 = (v >> 1) & 1, h1 = v & 1, I = (1 - 2 * h0) / Math.SQRT2, Q = (1 - 2 * h1) / Math.SQRT2;
                pts.push({ I: I * c - Q * s, Q: I * s + Q * c, b: [h0, h1] });
            }
        }
        return pts;
    }
    // Capacités et budgets d'image : { KHP, KLP, hp, lp, l0sous }
    function capacites(k, profil, dup, bords, opts) {
        const geo = geometrie(k, profil, bords, opts);
        const ni = (opts && opts.ni) || NIMG;
        const hp = Math.floor(geo.PL / ni), lp = Math.floor(geo.PLL / ni);
        return { KHP: geo.KHP, KLP: geo.KLP, PL: geo.PL, nRS: geo.nRS, PLL: geo.PLL, nRSL: geo.nRSL, ni, hp, lp, l0sous: dup ? Math.floor(hp * 0.3) : 0 };
    }
    // Mot de signalisation : profil 2, k 2, code images par trame 2 (NI_CODE), compteur 4
    //   → 10 bits + CRC-6 (nic = 0 : 4 images, mot identique à l'ancien)
    function motSig(profil, kc, nic, cpt) {
        const v = profil | (kc << 2) | ((nic & 3) << 4) | ((cpt & 15) << 6);
        const b = [];
        for (let i = 9; i >= 0; i--) { b.push((v >> i) & 1); }
        const c = crc6(b, 0, 10);
        for (let i = 5; i >= 0; i--) { b.push((c >> i) & 1); }
        return b;
    }

    // =========================================================================
    // 12. Émetteur OFDM
    // =========================================================================
    class Emetteur {
        constructor(k, opts) { this.k = k; this.opts = opts || {}; this.cpt = 0; }
        // hpInfo, lpInfo : charges HP (PL bits) et LP (PLL bits), RS ajouté ici → { re, im } à fe
        trame(profil, dup, bords, hpInfo, lpInfo, ni) {
            const geo = geometrie(this.k, profil, bords, this.opts), pr = PROFILS[profil], qdel = this.opts.qdelay !== false;
            const hc = new Uint8Array(geo.capHP), lc = new Uint8Array(geo.capLP);
            hc.set(convCoder(disperser(rsTrame(hpInfo, geo)), pr.rHP));
            if (geo.capLP) { lc.set(convCoder(disperser(rsTrame(lpInfo, geo, 'L')), pr.rLP)); }
            const X = []; // cellules [s][p] complexes
            for (let s = 0; s < geo.nsym; s++) { X.push({ re: new Float64Array(geo.P), im: new Float64Array(geo.P) }); }
            for (let p = 0; p < geo.P; p++) { X[0].re[p] = geo.vPre[p]; }
            for (let s = 1; s < geo.nsym; s++) { for (let p = 0; p < geo.P; p++) { if (geo.pilote(p, s)) { X[s].re[p] = geo.vPil[p]; } } }
            const nic = Math.max(0, NI_CODE.indexOf(ni || NIMG));
            const sigc = convCoder(motSig(profil, KCODE.indexOf(this.k), nic, this.cpt), '1/2');
            geo.sigc.forEach((c, j) => { const p = c % geo.P; X[(c / geo.P) | 0].re[p] = (1 - 2 * sigc[j % sigc.length]) * geo.vSig[p]; });
            // mode brut : symboles D (DQPSK) posés à part puis codés en différentiel temporel par porteuse
            const D = geo.brut ? X.map(() => ({ re: new Float64Array(geo.P), im: new Float64Array(geo.P) })) : null;
            let hpos = 0;
            geo.ens.forEach((e, ie) => {
                const nPt = e.cellules.length;
                if (!nPt) { return; }
                const pts = new Array(nPt);
                for (let i = 0; i < nPt; i++) {
                    let v;
                    if (e.mod === 'qam') { v = (hc[hpos + 2 * i] << 3) | (hc[hpos + 2 * i + 1] << 2) | (lc[2 * i] << 1) | lc[2 * i + 1]; }
                    else { v = (hc[hpos + 2 * i] << 1) | hc[hpos + 2 * i + 1]; }
                    pts[i] = e.pts[v];
                }
                hpos += 2 * nPt;
                for (let j = 0; j < nPt; j++) {
                    const cel = e.cellules[e.perm[j]], s = (cel / geo.P) | 0, p = cel % geo.P;
                    if (D) { D[s].re[p] = pts[j].I; D[s].im[p] = pts[j].Q; continue; }
                    X[s].re[p] = pts[j].I;
                    X[s].im[p] = qdel ? pts[(j - 1 + nPt) % nPt].Q : pts[j].Q;
                }
            });
            if (D) {   // X[s] = D[s] · X[s-1] / |X[s-1]| (référence : symbole précédent, pilote ou signalisation compris)
                for (let s = 1 + geo.s1n; s < geo.nsym; s++) {
                    for (let p = 0; p < geo.P; p++) {
                        if (geo.pilote(p, s)) { continue; }
                        const ar = X[s - 1].re[p], ai = X[s - 1].im[p], m = Math.hypot(ar, ai) || 1, dr = D[s].re[p], di = D[s].im[p];
                        X[s].re[p] = (dr * ar - di * ai) / m; X[s].im[p] = (dr * ai + di * ar) / m;
                    }
                }
            }
            this.cpt = (this.cpt + 1) & 15;
            // OFDM
            const L = geo.longTrame, re = new Float64Array(L), im = new Float64Array(L);
            const br = new Float64Array(geo.n), bi = new Float64Array(geo.n);
            for (let s = 0; s < geo.nsym; s++) {
                br.fill(0); bi.fill(0);
                for (let p = 0; p < geo.P; p++) { const b = geo.binDe(p); br[b] = X[s].re[p]; bi[b] = X[s].im[p]; }
                fft(br, bi, true);
                const o = s * geo.ns;
                for (let t = 0; t < geo.g; t++) { re[o + t] = br[geo.n - geo.g + t]; im[o + t] = bi[geo.n - geo.g + t]; }
                for (let t = 0; t < geo.n; t++) { re[o + geo.g + t] = br[t]; im[o + geo.g + t] = bi[t]; }
            }
            return { re, im, X };
        }
    }
    // Forme temporelle utile du préambule (n échantillons) : référence de la synchro fine
    const _pre = new Map();
    function preambuleTemps(k, nf) {
        const cle = k + ',' + (nf || N1);
        if (_pre.has(cle)) { return _pre.get(cle); }
        const geo = geometrie(k, 0, false, { nf }), re = new Float64Array(geo.n), im = new Float64Array(geo.n);
        for (let p = 0; p < geo.P; p++) { re[geo.binDe(p)] = geo.vPre[p]; }
        fft(re, im, true);
        const r = { re, im };
        _pre.set(cle, r);
        return r;
    }

    // =========================================================================
    // 13. Canal (à 4·fe) : ×4, horloge, Watterson, fréquence, CW, bruit, filtre de bord
    // =========================================================================
    class Canal {
        // o : { cn (dB, null = sans bruit), fading, cfo (Hz), derive (Hz/s), ppm, cwF (Hz), cwJS (dB, null = sans), bord (0 = sans, 1 = -6 dB au bord), graine }
        constructor(k, o) {
            this.k = k; this.o = o || {};
            this.fe = FE1 * k; this.fr = 4 * this.fe;
            this.al = new Alea(this.o.graine || 12345);
            this.hUp = concevoirFIR(97, 0.35 * this.fe / this.fr);
            this.hist = { re: new Float64Array(97), im: new Float64Array(97), p: 0 };
            this.ib = new TamponC(); this.lect = 0; this.eps = (this.o.ppm || 0) * 1e-6;
            this.t = 0; this.ps = 0; this.nps = 0;
            const w = WATTERSON[this.o.fading || 'aucun'];
            this.chemins = [];
            if (w) {
                const M = 16;
                for (let c = 0; c < 2; c++) {
                    const f = [], ph = [];
                    for (let m = 0; m < M; m++) { f.push(this.al.gauss() * w.dop / 2); ph.push(this.al.unif() * 2 * Math.PI); }
                    this.chemins.push({ ret: c === 0 ? 0 : Math.round(w.tau * this.fr), f, ph, a: Math.sqrt(0.5 / M) });
                }
                this.retMax = this.chemins[1].ret;
            } else { this.retMax = 0; }
            this.lr = new Float64Array(this.retMax + 1); this.li = new Float64Array(this.retMax + 1); this.lp = 0;
            const geo = geometrie(k, 0, false);
            this.bocc = geo.P * geo.df;
            if (this.o.bord) {
                this.hB = concevoirFIR(129, (this.bocc / 2) * this.o.bord / this.fr);
                this.hb = { re: new Float64Array(129), im: new Float64Array(129), p: 0 };
            }
            this.phi = 0;
        }
        pousser(xr, xi) {
            const L = 4, up = this.hUp, H = this.hist, nt = up.length;
            const yr = [], yi = [];
            // ×4 : insertion de zéros et filtre (gain 4)
            for (let i = 0; i < xr.length; i++) {
                for (let ph = 0; ph < L; ph++) {
                    H.re[H.p] = ph === 0 ? xr[i] : 0; H.im[H.p] = ph === 0 ? xi[i] : 0;
                    let sr = 0, si = 0;
                    for (let m = 0; m < nt; m++) { const j = (H.p - m + nt) % nt; sr += up[m] * H.re[j]; si += up[m] * H.im[j]; }
                    H.p = (H.p + 1) % nt;
                    this.ib.ajouter(L * sr, L * si);
                }
            }
            // horloge (rééchantillonnage cubique)
            const B = this.ib;
            while (this.lect + 2 < B.n) {
                const i = Math.floor(this.lect), f = this.lect - i;
                const at = (a, k2) => (k2 < 0 ? a[0] : a[k2]);
                const c = (a) => {
                    const p0 = at(a, i - 1), p1 = a[i], p2 = a[i + 1], p3 = a[i + 2];
                    return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
                };
                yr.push(c(B.re)); yi.push(c(B.im));
                this.lect += 1 + this.eps;
            }
            const jete = Math.max(0, Math.floor(this.lect) - 2);
            if (jete > 0) { B.retirer(jete); this.lect -= jete; }
            // puissance de référence (avant évanouissement)
            for (let i = 0; i < yr.length; i++) { this.ps += yr[i] * yr[i] + yi[i] * yi[i]; this.nps++; }
            const Ps = this.ps / Math.max(1, this.nps);
            const out = { re: new Float64Array(yr.length), im: new Float64Array(yr.length) };
            const sig = (this.o.cn === null || this.o.cn === undefined) ? 0 : Math.sqrt(Ps * this.fr / (this.bocc * Math.pow(10, this.o.cn / 10)) / 2);
            const cwA = (this.o.cwJS === null || this.o.cwJS === undefined) ? 0 : Math.sqrt(Ps * Math.pow(10, this.o.cwJS / 10));
            for (let i = 0; i < yr.length; i++) {
                const t = this.t / this.fr;
                let r = yr[i], im = yi[i];
                if (this.chemins.length) {
                    this.lr[this.lp] = r; this.li[this.lp] = im;
                    let sr = 0, si = 0;
                    for (const c of this.chemins) {
                        let gr = 0, gi = 0;
                        for (let m = 0; m < c.f.length; m++) { const a = 2 * Math.PI * c.f[m] * t + c.ph[m]; gr += Math.cos(a); gi += Math.sin(a); }
                        gr *= c.a; gi *= c.a;
                        const j = (this.lp - c.ret + this.lr.length) % this.lr.length;
                        sr += gr * this.lr[j] - gi * this.li[j]; si += gr * this.li[j] + gi * this.lr[j];
                    }
                    this.lp = (this.lp + 1) % this.lr.length;
                    r = sr; im = si;
                }
                // fréquence : cfo + dérive
                const f = (this.o.cfo || 0) + (this.o.derive || 0) * t;
                this.phi += 2 * Math.PI * f / this.fr;
                if (this.phi > Math.PI) { this.phi -= 2 * Math.PI; } else if (this.phi < -Math.PI) { this.phi += 2 * Math.PI; }
                const cr = Math.cos(this.phi), ci = Math.sin(this.phi);
                let or = r * cr - im * ci, oi = r * ci + im * cr;
                if (cwA) { const a = 2 * Math.PI * (this.o.cwF || 0) * t; or += cwA * Math.cos(a); oi += cwA * Math.sin(a); }
                if (sig) { or += sig * this.al.gauss(); oi += sig * this.al.gauss(); }
                if (this.hB) {
                    const hb = this.hb, nb = this.hB.length;
                    hb.re[hb.p] = or; hb.im[hb.p] = oi;
                    let sr = 0, si = 0;
                    for (let m = 0; m < nb; m++) { const j = (hb.p - m + nb) % nb; sr += this.hB[m] * hb.re[j]; si += this.hB[m] * hb.im[j]; }
                    hb.p = (hb.p + 1) % nb;
                    or = sr; oi = si;
                }
                out.re[i] = or; out.im[i] = oi;
                this.t++;
            }
            return out;
        }
    }

    // =========================================================================
    // 14. Récepteur
    // =========================================================================
    class Recepteur {
        // o : { ponderation (S/B par porteuse), rotation, qdelay, entrelace }
        constructor(k, o) {
            this.k = k; this.o = o || {};
            this.fe = FE1 * k; this.fr = 4 * this.fe;
            this.geo0 = geometrie(k, 0, false, this.o);
            this.fb = new TamponC();                     // à fr, avant acquisition
            this.db = new TamponC();                     // à fe
            this.etat = 0; this.nco = 0; this.ncoPh = 0;
            this.raies = [];                             // coupe-bandes : { c, s (e^{jω}), y1r, y1i, x1r, x1i }
            this.hDec = concevoirFIR(97, 0.35 * this.fe / this.fr);
            this.hd = { re: new Float64Array(97), im: new Float64Array(97), p: 0, ph: 0 };
            this.t0 = 0; this.cfoRes = 0; this.echecs = 0; this.dernierSig = null;
            this.journal = [];
            this.trace = [];                             // relevé par trame (diagnostic)
        }
        pousser(re, im) {
            const sorties = [];
            if (this.etat === 0) {
                for (let i = 0; i < re.length; i++) { this.fb.ajouter(re[i], im[i]); }
                if (this.fb.n >= Math.ceil(1.25 * this.geo0.longTrame * 4)) {
                    this.acquisition();
                    this.decimer(this.fb.re.subarray(0, this.fb.n), this.fb.im.subarray(0, this.fb.n));
                    this.fb = new TamponC();
                    this.etat = 1;
                }
            } else {
                this.decimer(re, im);
            }
            for (;;) {
                const g = this.geo0;
                if (this.etat === 1) {
                    if (this.db.n < g.longTrame + 2 * g.n + 4 * g.g) { break; }
                    this.recherche();
                    this.etat = 2;
                }
                if (this.etat === 2) {
                    if (this.db.n < this.t0 + g.longTrame + g.n + 4 * g.g) { break; }
                    const r = this.demodulerTrame();
                    if (r) { sorties.push(r); }
                    if (this.etat !== 2) { continue; }
                    const garde = Math.max(0, this.t0 - 2 * g.ns);
                    if (garde > 0) { this.db.retirer(garde); this.t0 -= garde; }
                }
                if (this.etat === 0) { break; }
            }
            return sorties;
        }
        // Acquisition grossière : périodogramme (FFT 4n à fr, résolution = espacement), corrélation avec le gabarit occupé
        acquisition() {
            const g = this.geo0, Nf = 4 * g.n, pw = new Float64Array(Nf), br = new Float64Array(Nf), bi = new Float64Array(Nf);
            let nb = 0;
            for (let o = 0; o + Nf <= this.fb.n; o += Nf) {
                for (let i = 0; i < Nf; i++) { br[i] = this.fb.re[o + i]; bi[i] = this.fb.im[o + i]; }
                fft(br, bi, false);
                for (let i = 0; i < Nf; i++) { pw[i] += br[i] * br[i] + bi[i] * bi[i]; }
                nb++;
            }
            // niveau S d'une case de signal : rang P/2 des cases triées ; raie = maximum local > 8·S
            const tri = Float64Array.from(pw).sort().reverse(), S = Math.max(1e-30, tri[Math.min(Nf - 1, g.P >> 1)]);
            const raiesF = [];
            for (let b = 0; b < Nf; b++) {
                const a = pw[(b - 1 + Nf) % Nf], c = pw[(b + 1) % Nf];
                if (pw[b] > 8 * S && pw[b] >= a && pw[b] > c) {
                    const den = a - 2 * pw[b] + c, d = den !== 0 ? 0.5 * (a - c) / den : 0;
                    raiesF.push({ f: ((b < Nf / 2 ? b : b - Nf) + Math.max(-0.5, Math.min(0.5, d))) * g.df, v: pw[b] });
                }
            }
            raiesF.sort((x, y) => y.v - x.v);
            const pc = Float64Array.from(pw, v => Math.min(v, 2 * S));   // gabarit écrêté : une raie ne tire plus l'accord
            const lim = Nf / 2 - g.demi - 2;
            let best = -1, bsh = 0;
            for (let sh = -lim; sh <= lim; sh++) {
                let s = 0;
                for (let p = 0; p < g.P; p++) { s += pc[(g.cDe(p) + sh + Nf) % Nf]; }
                s -= 2 * pc[(sh + Nf) % Nf];
                if (s > best) { best = s; bsh = sh; }
            }
            this.nco = bsh * g.df;
            // coupe-bandes à fe (zéro sur la raie, pôle r·e^{jω}, largeur ≈ 1,5 case)
            const r = 1 - 1.5 * Math.PI / g.n;
            this.raies = raiesF.slice(0, 8).filter(x => Math.abs(x.f - this.nco) < this.fe / 2).map(x => {
                const w = 2 * Math.PI * (x.f - this.nco) / this.fe;
                return { f: x.f, r, cr: Math.cos(w), ci: Math.sin(w), x1r: 0, x1i: 0, y1r: 0, y1i: 0 };
            });
            if (this.raies.length) { this.journal.push('raies rejetées : ' + this.raies.map(x => x.f.toFixed(1) + ' Hz').join(', ')); }
            this.journal.push('acquisition : décalage grossier ' + this.nco.toFixed(1) + ' Hz (' + nb + ' blocs)');
        }
        decimer(re, im) {
            const h = this.hDec, H = this.hd, nt = h.length, w = -2 * Math.PI * this.nco / this.fr;
            for (let i = 0; i < re.length; i++) {
                const c = Math.cos(this.ncoPh), s = Math.sin(this.ncoPh);
                this.ncoPh += w;
                if (this.ncoPh > Math.PI) { this.ncoPh -= 2 * Math.PI; } else if (this.ncoPh < -Math.PI) { this.ncoPh += 2 * Math.PI; }
                H.re[H.p] = re[i] * c - im[i] * s; H.im[H.p] = re[i] * s + im[i] * c;
                H.p = (H.p + 1) % nt;
                if (++H.ph === 4) {
                    H.ph = 0;
                    let sr = 0, si = 0;
                    for (let m = 0; m < nt; m++) { const j = (H.p - 1 - m + 2 * nt) % nt; sr += h[m] * H.re[j]; si += h[m] * H.im[j]; }
                    for (const q of this.raies) {      // y = x − e^{jω}·x1 + r·e^{jω}·y1
                        const yr = sr - (q.cr * q.x1r - q.ci * q.x1i) + q.r * (q.cr * q.y1r - q.ci * q.y1i);
                        const yi = si - (q.cr * q.x1i + q.ci * q.x1r) + q.r * (q.cr * q.y1i + q.ci * q.y1r);
                        q.x1r = sr; q.x1i = si; q.y1r = yr; q.y1i = yi; sr = yr; si = yi;
                    }
                    this.db.ajouter(sr, si);
                }
            }
        }
        // Copie corrigée en fréquence (f Hz) de db[a..a+L), phase nulle en tref
        segment(a, L, f, tref) {
            const re = new Float64Array(L), im = new Float64Array(L), w = -2 * Math.PI * f / this.fe;
            for (let i = 0; i < L; i++) {
                const j = a + i, ph = w * (j - tref), c = Math.cos(ph), s = Math.sin(ph);
                const xr = j >= 0 && j < this.db.n ? this.db.re[j] : 0, xi = j >= 0 && j < this.db.n ? this.db.im[j] : 0;
                re[i] = xr * c - xi * s; im[i] = xr * s + xi * c;
            }
            return { re, im };
        }
        // Schmidl et Cox sur [a, b) : métrique lissée sur g, retour { d (centre du plateau), P (corrélation au centre) }
        schmidl(x, a, b) {
            const g = this.geo0, h = g.n / 2, M = new Float64Array(b - a), Pr = new Float64Array(b - a), Pi = new Float64Array(b - a);
            let pr = 0, pi = 0, rr = 0;
            for (let m = 0; m < h; m++) {
                const i = a + m, j = i + h;
                pr += x.re[i] * x.re[j] + x.im[i] * x.im[j]; pi += x.re[i] * x.im[j] - x.im[i] * x.re[j];
                rr += x.re[j] * x.re[j] + x.im[j] * x.im[j];
            }
            for (let d = a; d < b; d++) {
                const k = d - a;
                Pr[k] = pr; Pi[k] = pi; M[k] = (pr * pr + pi * pi) / Math.max(1e-30, rr * rr);
                const i0 = d, j0 = d + h, i1 = d + h, j1 = d + 2 * h;
                pr += x.re[i1] * x.re[j1] + x.im[i1] * x.im[j1] - (x.re[i0] * x.re[j0] + x.im[i0] * x.im[j0]);
                pi += x.re[i1] * x.im[j1] - x.im[i1] * x.re[j1] - (x.re[i0] * x.im[j0] - x.im[i0] * x.re[j0]);
                rr += x.re[j1] * x.re[j1] + x.im[j1] * x.im[j1] - (x.re[j0] * x.re[j0] + x.im[j0] * x.im[j0]);
            }
            let best = -1, bk = 0, acc = 0;
            const L = g.g;
            for (let k = 0; k < M.length; k++) {
                acc += M[k]; if (k >= L) { acc -= M[k - L]; }
                if (k >= L - 1 && acc > best) { best = acc; bk = k - (L >> 1); }
            }
            return { d: a + bk, pr: Pr[bk], pi: Pi[bk], m: best / L };
        }
        recherche() {
            const g = this.geo0;
            const x = { re: this.db.re.subarray(0, this.db.n), im: this.db.im.subarray(0, this.db.n) };
            const r = this.schmidl(x, 0, Math.min(g.longTrame, this.db.n - g.n - 1));
            this.t0 = r.d + g.g / 2;         // centre du plateau (CP + g/2) → début de la partie utile de S0 (≈)
            if (this.t0 < 3 * g.g + g.n) { this.t0 += g.longTrame; }
            this.cfoRes = 0;
            this.journal.push('recherche : S0 vers ' + this.t0 + ' (métrique ' + r.m.toFixed(2) + ')');
        }
        demodulerTrame() {
            const g = this.geo0, n = g.n, ns = g.ns, gg = g.g;
            // fenêtre de travail
            const a = this.t0 - 3 * gg - n, L = g.longTrame + 6 * gg + 2 * n;
            let x = this.segment(a, L, this.cfoRes, this.t0);
            const loc = this.t0 - a;
            // synchro fine : Schmidl autour du plateau attendu, puis corrélation avec la forme du préambule
            const sc = this.schmidl(x, loc - gg - gg, loc + gg);
            let resid = Math.atan2(sc.pi, sc.pr) * this.fe / (Math.PI * n);
            const wr = -2 * Math.PI * resid / this.fe;
            for (let i = 0; i < L; i++) {
                const ph = wr * (i - loc), c = Math.cos(ph), s = Math.sin(ph), xr = x.re[i], xi = x.im[i];
                x.re[i] = xr * c - xi * s; x.im[i] = xr * s + xi * c;
            }
            const u = preambuleTemps(this.k, g.nf), cor = new Float64Array(2 * gg + 1);
            let cmax = 0;
            for (let d = -gg; d <= gg; d++) {
                let sr = 0, si = 0;
                for (let m = 0; m < n; m++) { const i = loc + d + m; sr += u.re[m] * x.re[i] + u.im[m] * x.im[i]; si += u.re[m] * x.im[i] - u.im[m] * x.re[i]; }
                const v = sr * sr + si * si;
                cor[d + gg] = v; if (v > cmax) { cmax = v; }
            }
            let dPrem = 0;
            for (let d = -gg; d <= gg; d++) { if (cor[d + gg] >= 0.5 * cmax) { dPrem = d; break; } }
            // remonter jusqu'au sommet local de ce premier pic
            while (dPrem < gg && cor[dPrem + 1 + gg] > cor[dPrem + gg]) { dPrem++; }
            const recul = Math.round(RECUL * gg);
            let deb = loc + dPrem - recul;
            // écart entier : préambule (porteuses paires) décalé de -2..2 cases
            const Y0 = this.fftA(x, deb);
            let bsh = 0, bv = -1;
            // produit de porteuses voisines : la pente de phase due au recul devient une constante
            for (let sh = -2; sh <= 2; sh++) {
                let sr = 0, si = 0, ar = 0, ai = 0, prem = true;
                for (let p = 0; p < g.P; p++) {
                    if (g.vPre[p] === 0) { continue; }
                    const b = (g.binDe(p) + sh + n) % n, cr = Y0.re[b] * g.vPre[p], ci = Y0.im[b] * g.vPre[p];
                    if (!prem) { sr += cr * ar + ci * ai; si += ci * ar - cr * ai; }
                    ar = cr; ai = ci; prem = false;
                }
                const v = sr * sr + si * si; if (v > bv) { bv = v; bsh = sh; }
            }
            if (bsh) {
                const f = bsh * g.df, w2 = -2 * Math.PI * f / this.fe;
                for (let i = 0; i < L; i++) {
                    const ph = w2 * (i - loc), c = Math.cos(ph), s = Math.sin(ph), xr = x.re[i], xi = x.im[i];
                    x.re[i] = xr * c - xi * s; x.im[i] = xr * s + xi * c;
                }
                resid += f;
            }
            this.cfoRes += resid;
            // FFT des 40 symboles
            const Y = [];
            for (let s = 0; s < g.nsym; s++) { Y.push(this.fftA(x, deb + s * ns)); }
            const t0abs = a + deb;
            const res = this.demodulerCellules(Y);
            this.trace.push({ t0: t0abs, metrique: sc.m, resid, bsh, dPrem, recul, cfo: this.nco + this.cfoRes, sigOk: res.sigOk, mer: res.mer });
            if (this.trace.length > 64) { this.trace.shift(); }
            res.cfo = this.nco + this.cfoRes;
            res.t0 = t0abs;
            this.t0 = t0abs + g.longTrame;      // prédiction de la trame suivante (S0 utile)
            if (!res.sigOk) {
                this.echecs++;
                if (this.echecs >= 3) { this.etat = 1; this.echecs = 0; this.journal.push('perte de synchro : nouvelle recherche'); }
            } else { this.echecs = 0; }
            return res;
        }
        fftA(x, deb) {
            const n = this.geo0.n, re = new Float64Array(n), im = new Float64Array(n);
            for (let i = 0; i < n; i++) { re[i] = x.re[deb + i]; im[i] = x.im[deb + i]; }
            fft(re, im, false);
            return { re, im };
        }
        // Estimation de canal, bruit par porteuse, signalisation, démodulation souple, Viterbi
        demodulerCellules(Y) {
            const g = this.geo0, P = g.P;
            const cel = (s, p) => { const b = g.binDe(p); return [Y[s].re[b], Y[s].im[b]]; };
            // pilotes et ancres (p multiple de 3, plus P-1)
            const ancres = [];
            for (let p = 0; p < P; p++) { if (p % 3 === 0 || p === P - 1) { ancres.push(p); } }
            const Hr = [], Hi = [];
            const NS = g.nsym;
            for (let s = 0; s < NS; s++) { Hr.push(new Float64Array(P)); Hi.push(new Float64Array(P)); }
            const bruitA = new Float64Array(P).fill(-1);
            for (const p of ancres) {
                const ss = [], vr = [], vi = [];
                for (let s = 1; s < NS; s++) { if (g.pilote(p, s)) { const [yr, yi] = cel(s, p); ss.push(s); vr.push(yr / g.vPil[p]); vi.push(yi / g.vPil[p]); } }
                // interpolation en temps
                for (let s = 1; s < NS; s++) {
                    let j = 0;
                    while (j < ss.length - 1 && ss[j + 1] <= s) { j++; }
                    if (s <= ss[0]) { Hr[s][p] = vr[0]; Hi[s][p] = vi[0]; }
                    else if (s >= ss[ss.length - 1]) { Hr[s][p] = vr[ss.length - 1]; Hi[s][p] = vi[ss.length - 1]; }
                    else { const f = (s - ss[j]) / (ss[j + 1] - ss[j]); Hr[s][p] = vr[j] + f * (vr[j + 1] - vr[j]); Hi[s][p] = vi[j] + f * (vi[j + 1] - vi[j]); }
                }
                // bruit : écart d'un pilote à la moyenne de ses voisins en temps (variance × 1,5)
                let e = 0, ne = 0;
                for (let j = 1; j < ss.length - 1; j++) {
                    const mr = (vr[j - 1] + vr[j + 1]) / 2, mi = (vi[j - 1] + vi[j + 1]) / 2, dr = vr[j] - mr, di = vi[j] - mi;
                    e += dr * dr + di * di; ne++;
                }
                if (ne) { bruitA[p] = g.vPil[p] * g.vPil[p] * e / ne / 1.5; }
            }
            // interpolation en fréquence
            for (let s = 1; s < NS; s++) {
                for (let j = 0; j < ancres.length - 1; j++) {
                    const p0 = ancres[j], p1 = ancres[j + 1];
                    for (let p = p0 + 1; p < p1; p++) {
                        const f = (p - p0) / (p1 - p0);
                        Hr[s][p] = Hr[s][p0] + f * (Hr[s][p1] - Hr[s][p0]); Hi[s][p] = Hi[s][p0] + f * (Hi[s][p1] - Hi[s][p0]);
                    }
                }
            }
            // bruit par porteuse
            const valsA = ancres.map(p => bruitA[p]).filter(v => v >= 0).sort((a, b) => a - b);
            const med = valsA.length ? valsA[valsA.length >> 1] : 1e-3;
            const sig2 = new Float64Array(P);
            for (let j = 0; j < ancres.length - 1; j++) {
                const p0 = ancres[j], p1 = ancres[j + 1];
                for (let p = p0; p <= p1; p++) {
                    let v = Math.max(bruitA[p0] < 0 ? med : bruitA[p0], bruitA[p1] < 0 ? med : bruitA[p1]);
                    if (this.o.ponderation === false) { v = med; }
                    sig2[p] = Math.max(v, 0.5 * med, 1e-9);
                }
            }
            let pH = 0;
            for (let s = 1; s < NS; s++) { for (let p = 0; p < P; p++) { pH += Hr[s][p] * Hr[s][p] + Hi[s][p] * Hi[s][p]; } }
            pH /= (NS - 1) * P;
            const mer = 10 * Math.log10(pH / med);
            // signalisation (S1)
            const L44 = new Float64Array(44);
            g.sigc.forEach((c, j) => {
                const s1 = (c / P) | 0, p = c % P, [yr, yi] = cel(s1, p);
                L44[j % 44] += 2 * g.vSig[p] * (yr * Hr[s1][p] + yi * Hi[s1][p]) / sig2[p];
            });
            const sb = viterbi(L44, 16, '1/2');
            const sigOk = crc6(sb, 0, 10) === ((sb[10] << 5) | (sb[11] << 4) | (sb[12] << 3) | (sb[13] << 2) | (sb[14] << 1) | sb[15]);
            let v = 0;
            for (let i = 0; i < 10; i++) { v = (v << 1) | sb[i]; }
            let sig = { profil: v & 3, kc: (v >> 2) & 3, ni: NI_CODE[(v >> 4) & 3] || 0, cpt: (v >> 6) & 15 };
            if (!sigOk || KCODE[sig.kc] !== this.k || !sig.ni) {
                if (!this.dernierSig) { return { sigOk: false, mer }; }
                sig = Object.assign({}, this.dernierSig, { cpt: (this.dernierSig.cpt + 1) & 15 });
            }
            this.dernierSig = sig;
            // données
            const geo = geometrie(this.k, sig.profil, !!this.o.bords, this.o), pr = PROFILS[sig.profil], qdel = this.o.qdelay !== false;
            const llrH = new Float64Array(geo.capHP), llrL = new Float64Array(geo.capLP);
            const nuage = [];
            let hpos = 0;
            // mode brut : ni égaliseur ni CAG, détection différentielle z = Y[s]·conj(Y[s-1]), échelle brute (|H|² pondère seul)
            if (geo.brut) {
                let am = 0, na = 0;
                geo.ens.forEach((e) => {
                    const nPt = e.cellules.length;
                    for (let i = 0; i < nPt; i++) {
                        const c = e.cellules[e.perm[i]], s = (c / P) | 0, p = c % P, [yr, yi] = cel(s, p), [ar, ai] = cel(s - 1, p);
                        const zr = yr * ar + yi * ai, zi = yi * ar - yr * ai;
                        llrH[hpos + 2 * i] = zr; llrH[hpos + 2 * i + 1] = zi;
                        am += Math.hypot(zr, zi); na++;
                    }
                    hpos += 2 * nPt;
                });
                am = na ? am / na : 1;
                for (let i = 0; i < llrH.length && nuage.length < 2000; i += 2) { nuage.push([llrH[i] / am, llrH[i + 1] / am]); }
                const hpR = rsDetrame(disperser(viterbi(llrH, geo.KHP, pr.rHP)), geo);
                return { sigOk, sig, hpInfo: hpR.info, rs: hpR, lpInfo: new Uint8Array(0), mer, nuage, KHP: geo.KHP, KLP: 0 };
            }
            geo.ens.forEach((e) => {
                const nPt = e.cellules.length;
                if (!nPt) { return; }
                const zr = new Float64Array(nPt), zi = new Float64Array(nPt), vr = new Float64Array(nPt);
                for (let j = 0; j < nPt; j++) {
                    const c = e.cellules[e.perm[j]], s = (c / P) | 0, p = c % P, [yr, yi] = cel(s, p);
                    const hr = Hr[s][p], hi = Hi[s][p], h2 = Math.max(1e-12, hr * hr + hi * hi);
                    zr[j] = (yr * hr + yi * hi) / h2; zi[j] = (yi * hr - yr * hi) / h2; vr[j] = sig2[p] / h2;
                }
                const nb = e.mod === 'qam' ? 4 : 2;
                for (let i = 0; i < nPt; i++) {
                    const jq = qdel ? (i + 1) % nPt : i;
                    const zI = zr[i], vI = vr[i], zQ = zi[jq], vQ = vr[jq];
                    if (nuage.length < 2000) { nuage.push([zI, zQ]); }
                    const m0 = [1e30, 1e30, 1e30, 1e30], m1 = [1e30, 1e30, 1e30, 1e30];
                    for (const pt of e.pts) {
                        const dI = zI - pt.I, dQ = zQ - pt.Q, d = dI * dI / vI + dQ * dQ / vQ;
                        for (let b = 0; b < nb; b++) { if (pt.b[b]) { if (d < m1[b]) { m1[b] = d; } } else if (d < m0[b]) { m0[b] = d; } }
                    }
                    llrH[hpos + 2 * i] = (m1[0] - m0[0]) / 2; llrH[hpos + 2 * i + 1] = (m1[1] - m0[1]) / 2;
                    if (nb === 4) { llrL[2 * i] = (m1[2] - m0[2]) / 2; llrL[2 * i + 1] = (m1[3] - m0[3]) / 2; }
                }
                hpos += 2 * nPt;
            });
            const hpR = rsDetrame(disperser(viterbi(llrH, geo.KHP, pr.rHP)), geo), hpInfo = hpR.info;
            const lpR = pr.qam ? rsDetrame(disperser(viterbi(llrL, geo.KLP, pr.rLP)), geo, 'L') : null;
            const lpInfo = lpR ? lpR.info : new Uint8Array(0);
            return { sigOk, sig, hpInfo, rs: hpR, rsL: lpR, lpInfo, mer, nuage, KHP: geo.KHP, KLP: geo.KLP };
        }
    }

    // =========================================================================
    // 15. Chaîne complète (banc et page)
    // =========================================================================
    // cfg : { k, profil, dup, bords, rotation, qdelay, entrelace, ponderation, q, ageMax, canal:{...}, source (type ou fonction i → Img), nTrames, modem (false : sans modem) }
    const horloge = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    class Chaine {
        constructor(cfg) {
            this.cfg = cfg;
            const o = { rotation: cfg.rotation !== false, qdelay: cfg.qdelay !== false, entrelace: cfg.entrelace !== false, ponderation: cfg.ponderation !== false, brut: cfg.brut === true, rs: cfg.rs !== false, bords: !!cfg.bords, nf: cfg.nf || N1 };
            this.opts = o;
            this.ni = NI_CODE.indexOf(cfg.ni) >= 0 ? cfg.ni : NIMG;
            this.bud = capacites(cfg.k, cfg.profil, cfg.dup, cfg.bords, Object.assign({}, o, { ni: this.ni }));
            this.budRx = capacites(cfg.k, cfg.profil, cfg.dup, cfg.bords, Object.assign({}, o, { ni: NIMG }));   // le RX apprend ni par S1
            this.intra = cfg.intra !== false;            // défaut : images indépendantes (0.12)
            this.codeur = new Codeur({ q: cfg.q, ageMax: cfg.ageMax, intra: this.intra });
            this.decodeur = new Decodeur({ intra: this.intra });
            this.tx = new Emetteur(cfg.k, o);
            this.canal = new Canal(cfg.k, cfg.canal || {});
            this.rx = new Recepteur(cfg.k, o);
            this.envoyees = [];       // par trame : { cpt, hp, lp, srcs, bits }
            this.iImg = 0; this.iTrame = 0;
            this.stats = { trames: 0, recues: 0, sigOk: 0, rsMots: 0, rsEchecs: 0, rsOctets: 0, rsMotsL: 0, rsEchecsL: 0, rsOctetsL: 0, errHP: 0, nHP: 0, errLP: 0, nLP: 0, niv: [0, 0, 0, 0], nImg: 0, psnrAff: 0, psnrAffC: 0, psnrNiv: [0, 0, 0, 0], nPsnr: 0, bits: [0, 0, 0, 0], mer: [], cfo: [], msRx: 0, nRx: 0 };
            this.dernierAff = new Img();
        }
        source(i) {
            const s = this.cfg.source;
            if (typeof s === 'function') { return s(i); }
            if (typeof s === 'string' && s.startsWith('champ:')) { return Img.deChamp(champSynth(s.slice(6), i)); }   // chemin BT.656 → 128 x 96
            return sourceSynth(s || 'mire', i);
        }
        // Une trame : codage, émission, canal, réception ; retour des événements { tx, rx[] }
        pas() {
            const cfg = this.cfg, b = this.bud;
            const srcs = [], hp = new Uint8Array(b.PL), lp = new Uint8Array(b.PLL), bits = [];
            // ni images par trame, prises aux instants réels (index source = 4 par trame)
            for (let i = 0; i < this.ni; i++) {
                const src = this.source(this.iTrame * NIMG + i * (NIMG / this.ni));
                this.iImg++;
                srcs.push(src);
                const c = this.codeur.coder(src, b);
                hp.set(c.hp, i * b.hp); if (b.lp > 0) { lp.set(c.lp, i * b.lp); }
                bits.push(c.bits);
                for (let n = 0; n < 4; n++) { this.stats.bits[n] += c.bits[n]; }
            }
            const cpt = this.tx.cpt;
            this.envoyees.push({ cpt, hp, lp, srcs, bits, it: this.iTrame++ });
            if (this.envoyees.length > 12) { this.envoyees.shift(); }
            const evts = [];
            if (cfg.modem !== false && !this.amorce) {
                // amorce : 2 trames de remplissage pour l'acquisition (le récepteur saute la 1re trame du flux)
                this.amorce = true;
                this.cptAmorce = new Set([this.tx.cpt, (this.tx.cpt + 1) & 15]);
                const al = new Alea(99);
                for (let a = 0; a < 2; a++) {
                    const h = Uint8Array.from({ length: b.PL }, () => al.u32() & 1), l = Uint8Array.from({ length: b.PLL }, () => al.u32() & 1);
                    const ta = this.tx.trame(cfg.profil, cfg.dup, cfg.bords, h, l, this.ni);
                    const ya = this.canal.pousser(ta.re, ta.im);
                    this.rx.pousser(ya.re, ya.im);
                }
                this.envoyees[this.envoyees.length - 1].cpt = this.tx.cpt;
            }
            if (cfg.modem === false) {
                evts.push(this.recevoir({ sigOk: true, sig: { cpt }, hpInfo: hp, lpInfo: lp, mer: 99 }));
                return evts;
            }
            const t = this.tx.trame(cfg.profil, cfg.dup, cfg.bords, hp, lp, this.ni);
            const y = this.canal.pousser(t.re, t.im);
            const t0 = horloge();
            const r = this.rx.pousser(y.re, y.im);
            this.stats.msRx += horloge() - t0; this.stats.nRx++;
            for (const fr of r) { evts.push(this.recevoir(fr)); }
            return evts;
        }
        recevoir(fr) {
            const st = this.stats;
            // le récepteur suit le nombre d'images par trame signalé (S1)
            if (fr.sig && fr.sig.ni && fr.sig.ni !== this.budRx.ni) {
                this.budRx = capacites(this.cfg.k, this.cfg.profil, this.cfg.dup, this.cfg.bords, Object.assign({}, this.opts, { ni: fr.sig.ni }));
            }
            const b = this.budRx;
            if (!this.reelRecu && fr.sig && this.cptAmorce && this.cptAmorce.has(fr.sig.cpt)) { return { fr, imgs: [] }; }   // trame d'amorce
            st.recues++;
            if (fr.mer !== undefined) { st.mer.push(fr.mer); }
            if (fr.cfo !== undefined) { st.cfo.push(fr.cfo); }
            if (!fr.hpInfo) { return { fr, imgs: [] }; }
            if (fr.sigOk) { st.sigOk++; }
            let env = null;
            for (let i = this.envoyees.length - 1; i >= 0; i--) { if (this.envoyees[i].cpt === fr.sig.cpt) { env = this.envoyees[i]; break; } }
            if (env) {
                this.reelRecu = true;
                for (let i = 0; i < b.PL; i++) { if (env.hp[i] !== fr.hpInfo[i]) { st.errHP++; } }
                st.nHP += b.PL;
                if (fr.rs) { st.rsMots += fr.rs.mots; st.rsEchecs += fr.rs.echecs; st.rsOctets += fr.rs.octets; }
                if (fr.rsL) { st.rsMotsL += fr.rsL.mots; st.rsEchecsL += fr.rsL.echecs; st.rsOctetsL += fr.rsL.octets; }
                for (let i = 0; i < b.PLL && i < fr.lpInfo.length; i++) { if (env.lp[i] !== fr.lpInfo[i]) { st.errLP++; } }
                st.nLP += Math.min(b.PLL, fr.lpInfo.length);
            }
            const imgs = [];
            for (let i = 0; i < b.ni; i++) {
                const hp = fr.hpInfo.slice(i * b.hp, (i + 1) * b.hp), lp = b.lp > 0 ? fr.lpInfo.slice(i * b.lp, (i + 1) * b.lp) : null;
                const d = this.decodeur.decoder(hp, lp, b);
                for (let n = 0; n < 4; n++) { if (d.ok[n]) { st.niv[n]++; } }
                st.nImg++;
                const src = env ? env.srcs[i] : null;
                if (src && env.it >= 2) {
                    st.psnrAff += psnr(src.Y, d.aff.Y); st.psnrAffC += psnrC(src, d.aff);
                    for (let n = 0; n < 4; n++) { st.psnrNiv[n] += psnr(src.Y, d.D[n].Y); }
                    st.nPsnr++;
                }
                imgs.push({ src, aff: d.aff, D: d.D.map(x => x), ok: d.ok });
                this.dernierAff = d.aff;
            }
            return { fr, imgs, env };
        }
        resume() {
            const s = this.stats, n = Math.max(1, s.nPsnr), m = Math.max(1, s.nImg);
            const moy = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
            return {
                trames: this.iTrame, recues: s.recues, sigOk: s.sigOk,
                rsMots: s.rsMots, rsEchecs: s.rsEchecs, rsOctets: s.rsOctets, rsMotsL: s.rsMotsL, rsEchecsL: s.rsEchecsL, rsOctetsL: s.rsOctetsL,
                berHP: s.nHP ? s.errHP / s.nHP : NaN, berLP: s.nLP ? s.errLP / s.nLP : NaN,
                okNiv: s.niv.map(v => v / m), psnrAff: s.psnrAff / n, psnrAffC: s.psnrAffC / n, psnrNiv: s.psnrNiv.map(v => v / n),
                bitsImg: s.bits.map(v => v / Math.max(1, this.iImg)), mer: moy(s.mer.slice(1)), cfo: moy(s.cfo.slice(-1)),
                msRx: s.nRx ? s.msRx / s.nRx : NaN,             // calcul du récepteur (démodulation seule) par trame, ms
                bud: this.bud, budRx: this.budRx
            };
        }
    }

    // =========================================================================
    // 16. Émetteur entier (H3) : référence au bit près du modem VHDL
    // =========================================================================
    // Cellules entières : échelle SC[k] (écart type ≈ 120 par voie à la sortie) ;
    // données QPSK tournée de 29° : composantes ±A, ±B ; pilotes ±PIL ; préambule
    // ±PRE ; signalisation ±SC. Synthèse directe à 4·fe (fr) : v = Σ X·e^{+jθ},
    // θ = 2π·c·τ/(4n), table de quart d'onde TCOS (8 191·cos, 4 096 pas par tour),
    // arrondi (Σ + 2^18) >> 19 ; fenêtre en cosinus surélevé sur les W4 = 64·k
    // premiers échantillons du symbole (garde) : y = (w·v_s + (16 384 − w)·v_{s−1}
    // + 8 192) >> 14, v_{s−1} prolongé cycliquement ; écrêtage ±VCIC.
    // Sortie 80 MS/s : CIC d'ordre 3, R = 1 600/k (insertion de zéros), gain
    // ramené par (y·M[k] + 2^31) >> 32 ; décalage de fréquence par NCO 32 bits
    // (pas = (dec·3 518 437 + 2^15) >> 16, dec en Hz), phase sur 12 bits,
    // (r + 4 096) >> 13 ; écrêtage ±VMAX ; inversion de Q (inv) en dernier.
    const EI = (function () {
        const a = (Math.cos(ROT_QPSK) - Math.sin(ROT_QPSK)) / Math.SQRT2, b = (Math.cos(ROT_QPSK) + Math.sin(ROT_QPSK)) / Math.SQRT2;
        const amp = {};
        for (const [k, sc] of [[1, 1469], [2, 1039], [4, 735]]) {
            amp[k] = { SC: sc, A: Math.round(sc * a), B: Math.round(sc * b), PIL: Math.round(sc * AMP_PIL), PRE: Math.round(sc * Math.SQRT2) };
        }
        const TCOS = Int32Array.from({ length: 1024 }, (_, r) => Math.round(8191 * Math.cos(2 * Math.PI * r / 4096)));
        const WIN = Int32Array.from({ length: 256 }, (_, i) => Math.round(16384 * 0.5 * (1 - Math.cos(Math.PI * (i + 0.5) / 256))));
        return { amp, TCOS, WIN, M: { 1: 1678, 2: 6711, 4: 26844 }, VMAX: 481, VCIC: 2047, KINC: 3518437 };
    })();
    // cos(2π·i/4 096), i = 0..4 095 → entier (quart d'onde, TCOS[1 024] = 0)
    function cosE(i) {
        const q = (i >> 10) & 3, r = i & 1023;
        if (q === 0) { return EI.TCOS[r]; }
        if (q === 1) { return r === 0 ? 0 : -EI.TCOS[1024 - r]; }
        if (q === 2) { return -EI.TCOS[r]; }
        return r === 0 ? 0 : EI.TCOS[1024 - r];
    }
    const sinE = i => cosE((i - 1024) & 4095);
    const _invp = new Map();
    function permInverse(k) {                        // inv[d] = j tel que perm[j] = d (centre, P0)
        if (_invp.has(k)) { return _invp.get(k); }
        const perm = geometrie(k, 0, false).ens[0].perm, inv = new Int32Array(perm.length);
        for (let j = 0; j < perm.length; j++) { inv[perm[j]] = j; }
        _invp.set(k, inv);
        return inv;
    }
    class EmetteurE {
        constructor(k) {
            this.k = k; this.geo = geometrie(k, 0, false); this.cpt = 0;
            const P = this.geo.P;
            this.prev = { re: new Int32Array(P), im: new Int32Array(P) };   // cellules du symbole précédent (0 au départ)
        }
        // hpInfo (charge, PL bits ; RS ajouté ici) → 40 symboles de P cellules entières { re, im }, bits codés hc
        cellules(hpInfo) {
            const g = this.geo, P = g.P, am = EI.amp[this.k], inv = permInverse(this.k), nPt = g.ens[0].cellules.length;
            const hc = new Uint8Array(g.capHP);
            hc.set(convCoder(disperser(rsTrame(hpInfo, g)), '1/2'));
            const sigc = convCoder(motSig(0, KCODE.indexOf(this.k), 0, this.cpt), '1/2');
            const X = [];
            let d = 0;
            const vI = [am.A, am.B, -am.B, -am.A], vQ = [am.B, -am.A, am.A, -am.B];
            for (let s = 0; s < NSYM; s++) {
                const re = new Int32Array(P), im = new Int32Array(P);
                let js = 0;
                for (let p = 0; p < P; p++) {
                    if (s === 0) { re[p] = (g.cDe(p) & 1) === 0 ? (g.vPre[p] > 0 ? am.PRE : -am.PRE) : 0; continue; }
                    if (g.pilote(p, s)) { re[p] = g.vPil[p] > 0 ? am.PIL : -am.PIL; continue; }
                    if (s === 1) { re[p] = (sigc[js % sigc.length] ^ (g.vSig[p] < 0 ? 1 : 0)) ? -am.SC : am.SC; js++; continue; }
                    const j = inv[d++], j1 = (j - 1 + nPt) % nPt;
                    re[p] = vI[(hc[2 * j] << 1) | hc[2 * j + 1]];
                    im[p] = vQ[(hc[2 * j1] << 1) | hc[2 * j1 + 1]];
                }
                X.push({ re, im });
            }
            this.cpt = (this.cpt + 1) & 15;
            return { X, hc };
        }
        // un symbole : cellules X (et précédent) → 4·(n + g) échantillons à fr
        synthese(X, outR, outI, o) {
            const g = this.geo, k = this.k, P = g.P, n4 = 4 * g.n, g4 = 4 * g.g, ns4 = n4 + g4, W4 = 64 * k, sh = 4 / k;
            const pr = this.prev, cc = new Int32Array(P);
            for (let p = 0; p < P; p++) { cc[p] = g.cDe(p); }
            const evalue = (Y, tau) => {
                let sr = 0, si = 0;
                for (let p = 0; p < P; p++) {
                    const xr = Y.re[p], xi = Y.im[p];
                    if (xr === 0 && xi === 0) { continue; }
                    const ia = (cc[p] * tau * sh) & 4095, c = cosE(ia), s = sinE(ia);
                    sr += xr * c - xi * s; si += xr * s + xi * c;
                }
                return [Math.floor((sr + 262144) / 524288), Math.floor((si + 262144) / 524288)];
            };
            const cl = v => Math.max(-EI.VCIC, Math.min(EI.VCIC, v));
            for (let q = 0; q < ns4; q++) {
                const tau = (q - g4 + n4) % n4;
                let [vr, vi] = evalue(X, tau);
                if (q < W4) {
                    const w = EI.WIN[q * sh], [pr2, pi2] = evalue(pr, q % n4);
                    vr = Math.floor((w * vr + (16384 - w) * pr2 + 8192) / 16384);
                    vi = Math.floor((w * vi + (16384 - w) * pi2 + 8192) / 16384);
                }
                outR[o + q] = cl(vr); outI[o + q] = cl(vi);
            }
            pr.re.set(X.re); pr.im.set(X.im);
        }
        // trame complète : hpInfo → { X, hc, re, im } à fr (Int32, 40·4·(n + g) échantillons)
        trame(hpInfo) {
            const g = this.geo, ns4 = 4 * g.ns, c = this.cellules(hpInfo);
            const re = new Int32Array(NSYM * ns4), im = new Int32Array(NSYM * ns4);
            for (let s = 0; s < NSYM; s++) { this.synthese(c.X[s], re, im, s * ns4); }
            return { X: c.X, hc: c.hc, re, im };
        }
    }
    // Étage de sortie : échantillons à fr → 80 MS/s (CIC 3, NCO, écrêtage) ;
    // pousser(re, im, f) appelle f(vi, vq) pour chaque échantillon à 80 MS/s
    class SortieE {
        constructor(k, dec, inv) {
            this.k = k; this.R = 1600 / k; this.M = EI.M[k]; this.inv = !!inv;
            this.inc = Math.floor(((dec || 0) * EI.KINC + 32768) / 65536);
            this.inc = ((this.inc % 4294967296) + 4294967296) % 4294967296;
            this.ph = 0;
            this.x1 = [0, 0]; this.c1 = [0, 0]; this.c2 = [0, 0];   // retards des peignes
            this.i1 = [0, 0]; this.i2 = [0, 0]; this.i3 = [0, 0];   // intégrateurs
            this.nClip = 0; this.n = 0;
        }
        pousser(re, im, f) {
            const R = this.R, M = this.M, V = EI.VMAX;
            const u = [0, 0], y = [0, 0];
            for (let t = 0; t < re.length; t++) {
                const x = [re[t], im[t]], c3 = [0, 0];
                for (let v = 0; v < 2; v++) {
                    const a = x[v] - this.x1[v]; this.x1[v] = x[v];
                    const b = a - this.c1[v]; this.c1[v] = a;
                    c3[v] = b - this.c2[v]; this.c2[v] = b;
                }
                for (let r = 0; r < R; r++) {
                    for (let v = 0; v < 2; v++) {
                        u[v] = r === 0 ? c3[v] : 0;
                        this.i3[v] += this.i2[v]; this.i2[v] += this.i1[v]; this.i1[v] += u[v];
                        y[v] = Math.floor((this.i3[v] * M + 2147483648) / 4294967296);
                    }
                    const ai = this.ph >>> 20, C = cosE(ai), S = sinE(ai);
                    let oi = Math.floor((y[0] * C - y[1] * S + 4096) / 8192), oq = Math.floor((y[0] * S + y[1] * C + 4096) / 8192);
                    if (oi > V || oi < -V || oq > V || oq < -V) { this.nClip++; }
                    oi = Math.max(-V, Math.min(V, oi)); oq = Math.max(-V, Math.min(V, oq));
                    if (this.inv) { oq = -oq; }
                    this.ph = (this.ph + this.inc) >>> 0;
                    this.n++;
                    f(oi, oq);
                }
            }
        }
    }

    const NBTV = {
        VERSION, LY, HY, LC, HC, NMB, NIMG, NI_CODE, NSYM, NF_OK, FE1, N1, G1, P1, PROFILS, WATTERSON, KCODE, FIN, QS, ZZ,
        BitW, BitR, crc8, crc6, permutation, lfsr11, disperser, dct, idct, pas, Img, psnr, psnrC, sourceSynth, champSynth, cleGain, lireReste,
        ecrireNiveau, lireNiveau, reconstruireNiveau, Codeur, Decodeur,
        convCoder, viterbi, infoMax, rsCoder, rsDecoder, rsTrame, rsDetrame, longueurCodee, fft, concevoirFIR,
        geometrie, constellation, capacites, motSig, Emetteur, preambuleTemps, Canal, Recepteur, Chaine,
        EI, cosE, sinE, permInverse, EmetteurE, SortieE
    };
    if (typeof module !== 'undefined' && module.exports) { module.exports = NBTV; } else { racine.NBTV = NBTV; }
})(typeof window !== 'undefined' ? window : this);
