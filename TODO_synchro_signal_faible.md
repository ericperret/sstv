<!--
  Name     : TODO_synchro_signal_faible.md
  Purpose  : Liste de travaux : synchronisation au plus bas niveau (repliement, modèle d'horloge, synchros prédites)
  Author   : Eric PERRET
  Date     : 2026-12-12
  Version  : 1.0
  License  : CC BY-NC 4.0
  History  : 1.0  2026-12-12  création (idées issues du récepteur ATV slope_rx du projet JPEG2DVB)
-->

# TODO — synchronisation au plus bas niveau

Objectif : une image **décodable à l'œil** au plus bas S/B, même sale ou partielle. On ne rejette rien ; on n'attend pas de détecter chaque synchro, on la **prédit**.

Constat : le décodeur suit aujourd'hui la synchro ligne par ligne. Sous le seuil, une synchro noyée dans le bruit est fausse ou perdue, et la ligne part de travers. Or l'horloge de l'émetteur est stable : une fois quelques synchros attrapées, les autres « devraient être là ».

## 1. Repliement des synchros (intégration)

- [ ] Cumuler l'indicateur de synchro (énergie autour de 1 200 Hz) **modulo la période de ligne** du mode, sur N lignes : la synchro, toujours au même endroit, sort du bruit de 10·log N (+15 dB sur 32 lignes, +21 dB sur 128).
- [ ] Essayer quelques hypothèses de période (horloge de la carte son à ±500 ppm près) et garder celle qui donne le pic le plus net : phase et période en sortent ensemble.
- [ ] Sans VIS (VIS perdu dans le bruit) : faire le repliement avec la période de chaque mode ; le pic le plus net donne le mode.
- [ ] Afficher le S/B de la synchro repliée : il reste lisible bien sous le seuil d'image et sert d'indicateur de pointage / d'accord.

## 2. Modèle d'horloge (« elle devrait être là »)

- [ ] Modèle t(n) = t0 + n·T (dérive lente possible : + n²·a), ajusté par **moindres carrés pondérés** sur les positions mesurées : chaque synchro compte selon sa netteté (pic contre bruit), une synchro noyée ne pèse presque rien.
- [ ] Ajustement **robuste** : écarter les mesures aberrantes (écart > quelques ms au modèle) puis réajuster (type RANSAC ou médiane, ou transformée de Hough sur le nuage (n, t) : droite la mieux soutenue = pente T, origine t0).
- [ ] Synchros **forcées** à la position prédite par le modèle ; la mesure de la ligne ne sert qu'à affiner le modèle.
- [ ] Synchros manquantes : extrapolées par le modèle, la ligne est décodée quand même.
- [ ] Rejeu : sur l'enregistrement déjà gardé (5 min du micro, fichier WAV), refaire un passage complet avec le modèle ajusté sur toute l'image (période et phase connues après coup) → image finale redressée.

## 3. Affichage

- [ ] Tout afficher dès qu'une phase est trouvée, le reste de la ligne passe brut, sans traitement lourd ; pas d'image figée (pas de retard).
- [ ] Repère visuel des lignes « prédites » (synchro forcée) et « mesurées » dans le diagnostic.
- [ ] Courbe du diagnostic : écart des synchros au modèle, avec les points écartés marqués.

## 4. Pour plus tard

- [ ] Moyenne des lignes répétées (modes avec ligne de luminance doublée, PD) pour gagner 3 dB sur Y.
- [ ] Filtrage adapté (corrélation) sur la forme exacte de l'impulsion de synchro du mode plutôt qu'un seuil.

Références : L. et R. Cordesses (F2DC), « Some Thoughts on Real-Time SSTV Processing », QEX mai-juin 2003 (synchronisation et correction de pente) ; principe du « volant d'inertie » des téléviseurs analogiques (boucle de phase ligne à bande très étroite).
