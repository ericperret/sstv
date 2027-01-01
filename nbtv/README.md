<!--
  Nom        : README.md
  Projet     : JPEG2DVB - NBTV numérique bande étroite
  Objet      : présentation du dossier nbtv du dépôt sstv
  Auteur     : Eric PERRET
  Date       : 2027-01-01
  Version    : 1.2
  Licence    : CC BY-NC 4.0
  Historique : 1.0  2026-12-27  création
               1.1  2026-12-27  liens vers les pages et les sources
               1.2  2027-01-01  récepteur : simulateur, spécification, VHDL (dossier rx)
-->
# NBTV, GMSK en poupées

▶️ **Simulateurs : [émission](https://ericperret.github.io/sstv/nbtv/nbtv_poupees.html) · [réception](https://ericperret.github.io/sstv/nbtv/nbtv_prx.html)** · 📄 **Spécifications : [émission](https://ericperret.github.io/sstv/nbtv/nbtv_pspec.html) · [réception](https://ericperret.github.io/sstv/nbtv/nbtv_rx_spec.html)** · 📁 [Dossier sur GitHub](https://github.com/ericperret/sstv/tree/main/nbtv)

Télévision à bande étroite pour la grande distance : une image par seconde, émise en quatre tailles à la fois. Plus le signal est fort, plus l'image reçue est grande. L'amplitude est constante, l'ampli peut être saturé.

| Étage | Image | Place | Lue à partir de (C/N dans 15 kHz) |
|---|---|---|---|
| Pic | 64 × 48, noir et blanc | 2 kHz au centre | -3 dB |
| Socle | 128 × 96 | ± 4 kHz | 2,5 dB |
| Côté 1 | 192 × 144 | ± 17 kHz | 11,5 dB |
| Côté 2 | 320 × 240 | ± 38,5 kHz | 21 dB |

Seuils mesurés en simulation, bruit seul, sur 11 à 20 images par point.

## Émission

- [nbtv_poupees.html](https://ericperret.github.io/sstv/nbtv/nbtv_poupees.html) 0.5 : simulateur. Film, webcam ou mire ; bruit, écho, vitesse, décalage, brouilleur.
- [nbtv_pspec.html](https://ericperret.github.io/sstv/nbtv/nbtv_pspec.html) 1.1 : spécification de l'émission. Elle se contrôle elle-même à l'ouverture.

## Réception

- [nbtv_prx.html](https://ericperret.github.io/sstv/nbtv/nbtv_prx.html) 0.16 : simulateur du récepteur, en entiers comme dans le FPGA.
- [nbtv_rx_spec.html](https://ericperret.github.io/sstv/nbtv/nbtv_rx_spec.html) 1.10 : spécification du récepteur.
- [rx/vhdl](rx/vhdl) : récepteur en VHDL-2008, entièrement câblé, sans processeur, avec l'étage 320 × 240. Entité de tête : `nbtv_prx`.

Le récepteur ne connaît ni l'heure, ni la fréquence, ni le type d'image :

1. **Rien reçu** : le canal de 15 kHz est additionné sur 60 s, le centre est calculé, puis l'apex (64 × 48) est empilé jusqu'à être lu.
2. **Image fixe** : les secondes sont empilées pour lire 128, puis 192 ; la 320 est lue sur une seule seconde, ses morceaux justes sont gardés.
3. **Film** : chaque seconde est lue seule, la plus grande image lue est affichée.

## Vecteurs pour les bancs VHDL

    node nbtv_pvec.js

Écrit 125 fichiers texte dans `vecteurs/`, une valeur par ligne :

- `poupees_t{trame}_{etage}_{etape}.txt` : signal, deux trames
- `poupees_image_{etage}_{etape}.txt` : image d'essai
- `poupees_rom_{nom}.txt` : tables

## Sources de l'émission

| Fichier | Version | Rôle |
|---|---|---|
| [nbtv_ptx.js](nbtv_ptx.js) | 1.1 | émetteur en entiers, référence du VHDL |
| [nbtv_pcod.js](nbtv_pcod.js) | 1.0 | codage de l'image en entiers, référence du VHDL |
| [nbtv_pvec.js](nbtv_pvec.js) | 1.1 | vecteurs de contrôle |
| [nbtv_pmod.js](nbtv_pmod.js) | 0.5 | récepteur et canal du simulateur |
| [nbtv_ref.js](nbtv_ref.js) | 0.13 | fonctions communes (Reed-Solomon, FFT) |
| [nbtv_poupees.src.html](nbtv_poupees.src.html), [fab_poupees.js](fab_poupees.js) | 0.5 | fabriquent `nbtv_poupees.html` |
| [nbtv_pspec.src.html](nbtv_pspec.src.html), [fab_pspec.js](fab_pspec.js) | 1.1 | fabriquent `nbtv_pspec.html` |

Refaire les pages : `node fab_poupees.js` et `node fab_pspec.js`. Il faut Node.js, sans aucune librairie.

## Sources de la réception

Le dossier `rx` a ses propres copies des fichiers communs, dans d'autres versions.

| Fichier | Version | Rôle |
|---|---|---|
| [nbtv_prxe.js](nbtv_prxe.js) | 0.10 | récepteur en entiers |
| [nbtv_palgo.js](nbtv_palgo.js) | 0.5 | algorithmes allégés pour le FPGA |
| [nbtv_prcal.js](nbtv_prcal.js) | 0.2 | calculs en entiers, décodeurs |
| [nbtv_pcod.js](nbtv_pcod.js) | 1.2 | image en entiers |
| [nbtv_ptx.js](nbtv_ptx.js) | 1.1 | émetteur en entiers |
| [nbtv_pmod.js](nbtv_pmod.js) | 0.7 | canal du simulateur |
| [nbtv_ref.js](nbtv_ref.js) | 0.15 | fonctions communes |
| [nbtv_prx.src.html](nbtv_prx.src.html), [fab_prx.js](fab_prx.js) | 0.16 | fabriquent `nbtv_prx.html` |

Refaire la page : `node fab_prx.js` dans le dossier `rx`.

## État

| Partie | État |
|---|---|
| Émission, spécification | figée |
| Émetteur VHDL | terminé, bancs conformes, tient dans un PolarFire MPF050TC ; pas encore publié ici, pas encore essayé sur la carte |
| Réception, simulateur | validé |
