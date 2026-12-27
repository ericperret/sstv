<!--
  Nom        : README.md
  Projet     : JPEG2DVB - NBTV numérique bande étroite
  Objet      : contenu du dossier nbtv_poupees
  Auteur     : Eric PERRET
  Date       : 2026-12-27
  Version    : 1.0
  Licence    : CC BY-NC 4.0
  Historique : 1.0  2026-12-27  création
-->
# NBTV, GMSK en poupées

Télévision à bande étroite pour la grande distance : une image par seconde, émise en quatre tailles à la fois. Plus le signal est fort, plus l'image reçue est grande. L'amplitude est constante, l'ampli peut être saturé.

| Étage | Image | Place | Lue à partir de (C/N dans 15 kHz) |
|---|---|---|---|
| Pic | 64 × 48, noir et blanc | 2 kHz au centre | -3 dB |
| Socle | 128 × 96 | ± 4 kHz | 2,5 dB |
| Côté 1 | 192 × 144 | ± 17 kHz | 11,5 dB |
| Côté 2 | 320 × 240 | ± 38,5 kHz | 21 dB |

Seuils mesurés en simulation, bruit seul, sur 11 à 20 images par point.

## À ouvrir dans le navigateur

- `nbtv_poupees.html` 0.5 : simulateur. Film, webcam ou mire ; bruit, écho, vitesse, décalage, brouilleur.
- `nbtv_pspec.html` 1.1 : spécification de l'émission. Elle se contrôle elle-même à l'ouverture.

## Vecteurs pour les bancs VHDL

    node nbtv_pvec.js

Écrit 125 fichiers texte dans `vecteurs/`, une valeur par ligne :

- `poupees_t{trame}_{etage}_{etape}.txt` : signal, deux trames
- `poupees_image_{etage}_{etape}.txt` : image d'essai
- `poupees_rom_{nom}.txt` : tables

## Sources

| Fichier | Version | Rôle |
|---|---|---|
| `nbtv_ptx.js` | 1.1 | émetteur en entiers, référence du VHDL |
| `nbtv_pcod.js` | 1.0 | codage de l'image en entiers, référence du VHDL |
| `nbtv_pvec.js` | 1.1 | vecteurs de contrôle |
| `nbtv_pmod.js` | 0.5 | récepteur et canal du simulateur |
| `nbtv_ref.js` | 0.13 | fonctions communes (Reed-Solomon, FFT) |
| `nbtv_poupees.src.html`, `fab_poupees.js` | 0.5 | fabriquent `nbtv_poupees.html` |
| `nbtv_pspec.src.html`, `fab_pspec.js` | 1.1 | fabriquent `nbtv_pspec.html` |

Refaire les pages : `node fab_poupees.js` et `node fab_pspec.js`. Il faut Node.js, sans aucune librairie.

## État

Émission figée. Le VHDL de l'émetteur et le récepteur FPGA restent à faire.
