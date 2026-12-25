<!--
  Nom      : LISEZMOI.md
  Objet    : Présentation du dépôt sstv (émission et réception SSTV)
  Auteur   : Eric PERRET
  Date     : 2026-12-25
  Version  : 2.2
  Licence  : CC BY-NC 4.0
-->

# 📻 SSTV — la pièce n'est plus une excuse

🇬🇧 [English version: README.md](README.md)

> **Sauf erreur de ma part, le premier décodeur SSTV analogique qui mesure la pièce et corrige son écho en direct.**
> Dans une page web. Sur un téléphone. Sans librairie.

La télévision à balayage lent transmet des images par le son depuis plus d'un demi-siècle. Tout ce temps, l'usage a été formel : l'écho brouille l'image, prenez un câble.

Nous avons préféré écouter la pièce.

▶️ **[Émettre](https://ericperret.github.io/sstv/sstv_tx_multimode_v4.html#tx)** · ▶️ **[Recevoir](https://ericperret.github.io/sstv/sstv_tx_multimode_v4.html#rx)**

---

## La preuve par l'adversité

![Image reçue au micro d'un téléphone posé à plat, écho corrigé automatiquement](photo_rx.png)

*Réception réelle : un téléphone posé à plat, l'écho de la pièce, et personne pour toucher à quoi que ce soit. Aucun câble n'a été maltraité pendant cette prise de vue.*

## Le principe, exposé aux mortels

1. **L'émetteur se présente.** Il joue 5 s d'un bruit blanc que le récepteur connaît par cœur, une fois avant l'image, une fois après.
2. **Le récepteur ausculte la pièce.** Il compare ce qu'il entend à ce qui a été émis et en déduit la réponse de la pièce : réverbération, part de son direct, écart d'horloge.
3. **La pièce s'efface.** Un filtre de 330 ms remet les échos en phase avec le son direct, puis s'applique en direct à toute l'image.
4. **Le second bruit a le dernier mot.** En Robot36, il clôt l'image : elle est reprise avec les deux mesures, en passant de l'une à l'autre du haut vers le bas, car une main tremble et une pièce change. La meilleure version reste. Sans toucher à rien.
5. **Rien n'est jeté.** On écoute, on traite. On ne filtre pas en amont pour se simplifier la vie en aval.

Entre les deux bruits, le code VIS et l'image restent strictement standard.

## Et si personne n'a mesuré la pièce ?

Le bouton **🧠 Retrouver la pièce** la déduit, après STOP, de l'image elle-même : aucun signal de mesure, un calcul réparti sur tous les cœurs du processeur, une image qui s'améliore à chaque progrès. Robot36 seulement, la modestie ayant tout de même ses droits.

## Quelques chiffres, puisqu'il en faut

| Épreuve | Résultat |
|---|---|
| Capture réelle, téléphone tenu d'une main tremblante, bruit de fin | Signal / bruit des synchros porté de 6 à 11 dB |
| La même, réception commencée en pleine image | Partie reçue corrigée et remise à sa place |
| « Retrouver la pièce » sur deux captures réelles, sans mesure | 113 et 220 synchros sur 240, en 6 s environ sur 2 cœurs |
| Gestes nécessaires pendant la réception | 0 |
| Librairies utilisées | 0 |
| Câbles recommandés | 0 |

## Émission (TX)

![Onglet TX, version 8.6](screenshot_sstv_tx.png)

| Fonction | Description |
|---|---|
| Modes | Robot36, Robot72, Martin M1 / M2, Scottie S1 / S2, PD90, PD120, PD160, PD180, PD240 |
| Séquence | 1 900 Hz 1 s, bruit blanc 5 s, VIS, image, bruit blanc 5 s |
| Options | Aucune : la bonne est déjà choisie |
| Précision | Temps exact à l'échantillon (ligne Robot36 = 150,000 ms) |
| Sortie | « Émettre » : directement au haut-parleur ; ou WAV PCM 16 bits mono 44,1 kHz |

## Réception (RX)

![Onglet RX, version 8.6 : écho simulé, mesuré puis corrigé, images reçues en vignettes](screenshot_sstv_rx.png)

| Fonction | Description |
|---|---|
| Micro | START, et la réception commence ; gain automatique actif, annulation d'écho et réduction de bruit du navigateur coupées |
| WAV comme au micro | Un enregistrement rejoué dans la même chaîne, en temps réel ou huit fois plus vite |
| Modes | Reconnus au code VIS, sinon aux synchros ; famille imposable, jamais obligatoire ; variante N&B de chaque mode |
| Synchronisation | Horloge de ligne prédictive : une synchro noyée ne casse pas l'image, une coupure du son est recalée |
| Fiche de la pièce | Échogramme, durée de réverbération RT60, rapport direct / réverbéré, écart d'horloge en ppm |
| Images reçues | Rangées en vignettes au fil de l'eau, dans tous les modes, gardées 24 h dans le navigateur |
| Sortie | « Sauvegarder PNG » pour celles qui le méritent ; capture du micro en WAV |

## Nos illustres prédécesseurs

L'idée d'un signal connu pour corriger le canal est ancienne et respectable : les modems, le GSM et la télévision analogique, avec sa [référence anti-fantôme](https://en.wikipedia.org/wiki/Ghost-canceling_reference), l'emploient depuis longtemps. Il restait à la présenter à la SSTV. C'est fait.

Une antériorité nous aurait échappé ? [Ouvrez un ticket](https://github.com/ericperret/sstv/issues) : nous aimons la concurrence.

## Versions

Tous les fichiers sont à la racine du dépôt ; chaque version approuvée porte une étiquette (`tx-4.2`, `rx-1.8`, `diag-2.0`…). L'ancienne adresse du décodeur renvoie vers la page unique.

## Radioamateurisme

La SSTV sert aux radioamateurs pour transmettre des images en HF / VHF. Ces outils permettent d'expérimenter sans émetteur, par câble audio ou couplage acoustique ; l'émission sur les bandes radioamateurs reste soumise à licence.

## Historique

| Version | Évolution |
|---|---|
| 2026-10-17 | Fichiers renommés sans suffixe de copie, cartouches, page d'accueil corrigée, README / LISEZMOI réécrits |
| 2026-10-17 | Émetteur 4.1 : VIS normalisé, temps exact, Robot36 corrigé. Décodeur 1.1 : détection VIS, tout format WAV, suivi de synchro Robot36. Validé par un décodeur externe et des enregistrements ARISS / PySSTV (Robot36 seul) |
| 2026-10-17 | Décodeur 1.2 : réception micro sur la même chaîne que les fichiers (VIS, suivi de synchro et horloge mesurée Robot36), testée en couplage acoustique simulé |
| 2026-10-17 | Décodeur 1.3 : micro laissé dans ses réglages par défaut (traitements du navigateur coupés sur demande), jauge de niveau en dBFS, enregistrement de la capture micro en WAV |
| 2026-10-17 | Décodeur 1.4 : aucun journal affiché ; onglet micro épuré : Robot36 seul, démarrage sur les synchros (VIS facultatif), bouton tactile des traitements audio utilisable pendant la capture, jauge -90 à 0 dBFS, enregistrement de la capture sous l'image |
| 2026-10-17 | Décodeur 1.5 : réception micro lancée au clic sur START sans attendre VIS ni synchro, en continu jusqu'à STOP (les images s'enchaînent), accrochage sur la première synchro trouvée ; un VIS Robot36 recale l'image en haut |
| 2026-10-17 | Décodeur 1.6 : micro avec annulation d'écho et réduction de bruit coupées, préampli (gain automatique) actif avec un bouton pour le couper ; téléchargement PNG et WAV corrigé sur Chrome Android |
| 2026-10-18 | Approuvé : émetteur 4.1, décodeur 1.6. En cours dans dev/ : émetteur 4.2 (Robot72 corrigé, PD90 / PD160 / PD240), décodeur 1.7 (tous les modes avec suivi de synchro, choix de la famille au micro, tampon de 5 minutes redécodé en touchant l'image) |
| 2026-10-18 | Approuvé : diagnostic 2.0 |
| 2026-10-18 | En cours dans dev/ : décodeur 1.8, onglet fichier avec le diagnostic intégré : ouvrir un WAV lance les mesures et décode aussitôt si le mode est connu (VIS ou choisi) ; correction de fréquence automatique (AFC) mesurée sur l'amorce du VIS et les synchros, jusqu'à ±250 Hz ; boutons Analyser / Décoder, Doppler manuel, forme d'onde et spectrogramme supprimés |
| 2026-10-18 | Approuvé : émetteur 4.2, décodeur 1.8 |
| 2026-10-18 | En cours dans dev/ : décodeur 1.9, micro avec tous les traitements du navigateur coupés, gain automatique (préampli) compris ; bouton Préampli supprimé |
| 2026-10-18 | En cours dans dev/ : décodeur 1.10, variante N&B de chaque mode (même signal, luminance seule : Y transmis pour Robot et PD, luminance BT.601 des voies R, V, B pour Martin et Scottie), chaque mode suivi de sa variante N&B au toucher de l'image, variantes N&B dans le sélecteur du mode fichier ; émetteur 4.3, « Robot36 N&B » non standard retiré |
| 2026-10-18 | En cours dans dev/ : décodeur 1.11, état du micro vérifié sans demande d'autorisation : START grisé si micro absent, accès refusé ou page non sécurisée, raison affichée au clic et en cas d'échec au démarrage ; capture par ScriptProcessor si l'AudioWorklet ne se charge pas (page ouverte en fichier local) |
| 2026-10-18 | En cours dans dev/ : décodeur 1.12 et émetteur 4.4, interface en français ou en anglais selon la langue du navigateur (aucun réglage) ; mise en page de l'émetteur adaptée au téléphone |
| 2026-10-18 | Charte graphique AZS sur toutes les pages (stable et dev/) : palette ardoise / ambre / cyan, bandeau AZS avec lien de retour vers www.azs.fr, polices système ; aucun changement fonctionnel ; captures refaites |
| 2026-12-25 | En cours dans dev/ : décodeur 1.13, signal faible : mode reconnu sans VIS par repliement des synchros (fichier et micro), « Automatique » au micro, famille ou sous-mode imposés seulement au besoin ; filtre adapté sur la synchro et horloge de ligne prédictive (synchro manquante prédite, coupure du son recalée) ; lecture en bande étroite ou large selon le rapport signal/bruit ; AFC au micro ; S/B des synchros affiché |
| 2026-12-25 | SSTV 5.0 : émetteur 4.4 et décodeur 1.13 réunis dans une seule page, sstv_tx_multimode_v4.html (#tx, #rx, #micro) ; dossier dev/ supprimé, tout à la racine |
| 2026-12-25 | SSTV 8.1 : écho de la pièce mesuré sur un bruit blanc émis avant l'image et corrigé en direct ; « Retrouver la pièce » après STOP, sans signal de mesure (Robot36) ; relecture d'un WAV comme au micro ; réception au micro seule, émission sans option |
| 2026-12-25 | SSTV 8.6 : un bruit blanc avant l'image et un après ; en Robot36, le second clôt l'image et la corrige sans intervention ; émission directe au haut-parleur ; images reçues en vignettes, gardées 24 h |

## Licence

**Usage libre non commercial** — [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.fr), avec mention obligatoire de la source et de l'auteur :

> sstv — Eric PERRET — https://github.com/ericperret/sstv

Toute utilisation commerciale est interdite sans autorisation écrite de l'auteur, à demander par courriel : **eperret@azs.fr**.
Conditions complètes (français / anglais) : [LICENSE](LICENSE).

## Auteur

**Eric PERRET** — [GitHub](https://github.com/ericperret)
