# Décisions et feuille de route

Ce fichier garde la trace des décisions prises à partir des revues de littérature
(revue Claude et audit Gemini du 2026-12-14). Seuls les points **vérifiés ou bien établis** sont retenus, pour savoir **pourquoi** l'app fait ce qu'elle fait.

## Déjà fait / vérifié

- Intervalles RR du Bluetooth en 1/1024 s convertis en ms (`src/ble/heartRate.ts`).
- DFA d'ordre 1 (droite dans chaque boîte), jamais d'ordre 2 (qui gonfle α1 d'environ +0,12).
- Notre DFA + lissage λ=500 **reproduit FatMaxxer à 11 décimales** (vecteur de référence Watchletic, test automatique).
- Biais de la DFA avec de petites boîtes : bruit blanc ≈ 0,58 (confirmé par la simulation de l'audit Gemini : 0,586).

## Étape 3 — Enregistrement (à faire)

- Ignorer les ~8 premières secondes après la connexion (contact de la ceinture qui se stabilise). *(CardioTrace)* ✅ fait
- Détection des battements perdus tolérante aux « rafales » Bluetooth : plancher du décalage (arrivée − RR cumulés) sur les 15 s suivantes, perte si hausse > 0,3 s confirmée par ≥ 5 s de données. *(CardioTrace)* ✅ fait
- La liste Bluetooth n'affiche que les ceintures Polar H10/H9 (montres et capteurs optiques non validés pour α1). ✅ fait
- Zone en direct : ne change qu'après **2 fenêtres consécutives** (un seul battement ectopique fait un faux creux). ✅ fait
- Écran allumé obligatoire (Wake Lock). ✅ fait

## Correction des artefacts

- Algorithme **Lipponen & Tarvainen 2019** (méthode « automatique » de Kubios), porté depuis **CardioTrace** (licence MIT, mention conservée dans `src/core/artifacts.ts`), lui-même port ligne à ligne de NeuroKit2 `signal_fixpeaks` (méthode « kubios »). ✅ fait
- Vérifié : détections **identiques à NeuroKit2** (0.2.10) sur 4 signaux (bruit, défauts injectés, rampe simulée, 1er enregistrement H10).
- 1er enregistrement H10 réel : 2 intervalles signalés au lieu de 6 avec l'ancienne règle (médiane locale), qui prenait une décélération rapide normale pour des artefacts.
- **À vérifier sur une vraie rampe :** sur la rampe *simulée* (bruit gaussien pur), la méthode signale ~3 % de battements pourtant normaux, surtout à haute intensité, ce qui exclut des fenêtres (> 5 %) et déplace HRVT2 de 0 à 5 bpm selon la graine. Sur un signal simulé plus réaliste (respiration + petit bruit) et sur l'enregistrement réel au repos : ~0 faux positif. Comparer le % d'artefacts par fenêtre dès le premier test H10 en rampe.
- α1 en direct : correction faite sur la fenêtre de 2 min seulement → peut différer légèrement (< 0,05 sur la rampe simulée) de l'analyse après le test.

## Résultats et vocabulaire

- La **FC est le résultat principal**. Vitesse/puissance issues d'une rampe surestiment l'effort tenable en continu (délai de réponse, « MRT ») → l'afficher avec une note.
- Ne **jamais** appeler HRVT1 « FatMax » ni « zone de combustion des graisses » (pas interchangeables, 3 méta-analyses).
- Couleurs rouge/orange/vert = **qualité du signal uniquement**, jamais « santé du cœur ».
- Expliquer l'incertitude : même deux physiologistes lisant le même CPET diffèrent de ~5–10 bpm.

## Questionnaire et sécurité

- **PAR-Q+ / Q-AAP+ (version française) : ne pas recopier les questions dans l'app** sans permission écrite (conditions de eparmedx.com). À la place : lien vers le PDF officiel + case « J'ai rempli le Q-AAP+ et n'ai répondu NON à aucune… / ai consulté un professionnel ». Demande de permission possible : eparmedx@gmail.com.
- Ajouter les **agonistes GLP-1** (Ozempic, etc.) à la liste des médicaments.
- Liste « ARRÊTE le test si » : douleur thoracique, étourdissement, perte de coordination, confusion, pâleur/sueurs froides, essoufflement anormal, sifflements, crampes, envie d'arrêter. Préciser que la ceinture ne détecte ni la pression artérielle ni l'ischémie.

## Validation (étape 5)

- Tests avec d'autres personnes (même des étudiants, même pilote) = **approbation du comité d'éthique (CÉR)** nécessaire (EPTC 2). Le prévoir tôt.
- Viser **≥ 45–55 participants** (≈ 40 courbes analysables) pour des limites d'agrément précises.
- **Deux évaluateurs CPET indépendants, à l'aveugle** + rapporter leur accord entre eux.
- Pré-enregistrer l'analyse et rapporter le taux de « seuil non déterminable » (ne pas retirer les courbes ratées en silence).
- Jeu de données public pour tester avant : enregistrements RR double H10 du dépôt CardioTrace.

## Plus tard

- Fréquence respiratoire dérivée de l'ECG/RR (EDR) comme 2e méthode, surtout pour HRVT2 (Rogers 2023).

## Test guidé (étape 3b)

- Protocoles A–D de la revue de littérature : tapis (pente 1 %, paliers 1 min), extérieur (paliers 2 min, +0,6–0,8 km/h), vélo (départ 48 % FTP, pente **15–30 W/min**, la plage validée par Fleitas-Paniagua 2023 ; débutants seulement — FTP < 150 W ou niveau « peu entraîné » sans FTP — pente plus douce de 5–15 W/min, sinon ils atteindraient la FTP en ~5 min ; sans FTP : W/kg selon niveau × poids), marche (+1 % de pente/min jusqu'à 12 %, puis +0,3 km/h). ✅ fait
- Les ancres (5 km × 0,92, 10 km × 0,97, FTP) sont des **valeurs par défaut non validées** : affichées comme suggestions modifiables. Paliers limités à **2 min** (Tanner 2024).
- Test **sous-maximal par défaut**. L'arrêt est guidé par les **données**, pas par l'effort ressenti : le RPE est subjectif (quelqu'un pourrait s'arrêter à 3/10, avant HRVT1). Toutes les 30 s, l'app analyse les données déjà enregistrées et affiche « assez de données pour HRVT1 » puis « … et HRVT2 » (voix + vibration). Sous-maximal : arrêter après le message HRVT1, plafond « très difficile » (7/10). Complet : continuer jusqu'au message HRVT2, puis continuer ou arrêter, au choix (pas de plafond). Arrêter avant le message demande une confirmation, jamais un blocage.
- Règle « assez de données » (la nôtre, aucune règle publiée) : seuil trouvé sans drapeau douteux (départ bas, pas de déclin, mauvais ajustement, HRVT2 extrapolé), croisement ≥ 60 s de centres de fenêtre avant la dernière fenêtre (≈ 2 min réelles après le seuil), moyenne α1 de la dernière minute de fenêtres valides sous le seuil (0,75 / 0,5), fenêtres récentes (≤ 60 s). Testée sur 5 rampes simulées et un enregistrement réel sans seuils. À vérifier sur de vrais tests.
- Pas de RPE à saisir pendant le test : toucher le téléphone en courant sur tapis est un risque de chute, et la règle « assez de données » remplace le RPE comme critère d'arrêt. L'échelle reste affichée comme repère.
- Pour la validation contre le CPET : utiliser l'**enregistrement libre** pendant le CPET (supervisé, jusqu'à l'épuisement). Comparer la FC aux seuils ne demande aucune synchronisation ; comparer VO2/vitesse demande d’aligner les deux enregistrements (à faire).
- Échelle d'effort **0–10** (plus simple que 6–20). Correspondance par les mots : « difficile » = 15/20 = 5/10, « très difficile » = 17/20 = 7/10 (Borg CR10). Les études de la revue donnent leurs critères sur 20.
- « Entraînement difficile » = intervalles, course/compétition, tempo/seuil, test maximal, ou ≥ 90 min (Van Hooren 2023, Rayo Martín 2026, Nuuttila 2025).
- Rythme irrégulier / stimulateur / greffe → enregistrement possible, **seuils non calculés**. Médicaments (bêtabloquants, GLP-1…), maladie cardiaque, diabète, hypertension, grossesse, âge < 18 ou > 70 → « non validé pour toi ». Maladie cette semaine → test bloqué. Effort récent → avertissement (HRVT1 ≈ 10 bpm plus bas).
- Pas d'arrêt automatique basé sur α1 : aucune règle d'arrêt n'a été validée. Le message « assez de données » est une information ; la personne décide.
- Vitesse/puissance aux seuils = celle de la rampe à ce moment, avec la note qu'elle surestime l'effort tenable.
- Tapis en **mph** : option dans l'écran du protocole (tapis et marche), mémorisée. Les vitesses restent stockées en km/h, mais les paliers tombent sur des multiples de 0,1 mph : la consigne est réglable sur le tapis et l'analyse correspond à ce qui a été couru.
- Coureur **sans temps connu** (ou longue pause) : 5 phrases (« je peux courir 20 à 40 minutes sans m'arrêter »…) → ancre de 6,5 / 7,5 / 10 / 11,7 / 12,5 km/h, donc 1er palier (60 %) de 3,9 / 4,5 / 6,0 / 7,0 / 7,5 km/h. **Valeurs par défaut non validées**, basses exprès : une ancre trop basse allonge le test, une ancre trop haute le fait partir trop fort. La première phrase propose le test de marche.
- Analyse : une **unité de vitesse au choix** (km/h ou mph) s'applique à tous les tests, peu importe l'unité du tapis ; par défaut, celle du tapis. L'unité d'origine reste gardée avec l'enregistrement.
- Comparaison côte à côte (Historique, 2 à 4 tests) : FC et vitesse/puissance aux seuils, dans l'unité choisie pour l'analyse. Segment **automatique** seulement. Avertissement si le type de test ou la rampe diffère ; pas d'écart de vitesse entre types différents ni pour la marche (vitesse et pente changent).
- Sources des 1ers paliers (détails et limites : [hrvt-protocol-speeds.md](hrvt-protocol-speeds.md)). Règle : partir 2 à 3 km/h sous le premier seuil attendu (Kanniainen 2025).
  - « 20 à 40 minutes » : 5,4 → **6,0 km/h**. Sheoran 2024 (test par paliers) part à 6 km/h si la personne est inactive ou incertaine ; premier seuil de 9,1 ± 1,6 km/h chez les femmes du groupe le moins en forme (Esteve-Lanao 2026).
  - « Presque chaque semaine, plus de 40 minutes » : 6,3 → **7,0 km/h**. Premier seuil de 9,1 (femmes) et 10,2 km/h (hommes) dans les groupes les moins en forme (Esteve-Lanao 2026).
  - Associer chaque phrase à un groupe d'étude reste **notre jugement**, et ces seuils viennent des échanges gazeux, pas de DFA-α1. Chiffres de Sheoran et d'Esteve-Lanao lus par résumé automatique : à vérifier dans les articles avant de les citer.
- **Début de test bruité** (trouvé par simulation) : un faux creux de α1 dans les premières minutes pouvait bloquer le message « assez de données » pendant tout le test, ou le déclencher bien trop tôt. Maintenant, un creux suivi d'une minute complète à α1 ≥ 1,0 dans la moitié basse de la plage de FC est ignoré (jamais à haute intensité, où α1 peut remonter brusquement), et un croisement pendant l'échauffement ne compte pas. Si l'app ne peut pas juger (artefacts, départ bas), elle le dit.
- **Test suivant adapté** au dernier test guidé de la personne (course ou vélo). Zone des seuils = charge à HRVT2 ; sinon vitesse à HRVT1 ÷ 0,81 (Gronwald 2024 : 10,6 / 13,1 km/h) ; sinon dernier palier complété s'il dépasse l'estimation. Jamais moins de 75 % de la charge atteinte. **Valeurs par défaut non validées.**
- Sans temps connu (phrases), la rampe sur tapis est plus raide : zone visée en ~8 min au lieu de 12, pour éviter un test trop long si l'estimation est trop basse.
- **Personnes** : enregistrements et profil séparés, noms gardés sur l'appareil. Les anciens enregistrements vont à la première personne (« Moi ») ; on peut les réattribuer dans l'Historique.
- **Faux artefacts à haute intensité, corrigé** (vérifié sur une première vraie rampe H10) : à l'effort, les battements ne varient que de 1 à 3 ms, proche de la résolution de la ceinture (1/1024 s). Le seuil adaptatif de Lipponen-Tarvainen devenait minuscule : la plupart des artefacts signalés étaient des battements normaux, la moitié des fenêtres était exclue et le seuil trouvé était faussé. Ajouts **à nous** : un écart de moins de **10 ms** n'est jamais un artefact (5, 10 et 15 ms donnent presque le même résultat) ; à l'effort (RR médian < 500 ms), un groupe de battements encore à plus de 8 % de la médiane locale après correction est retiré s'il ajoute ou perd plus d'un quart de battement au total (perte de contact, qui faisait remonter α1 brusquement). Contrôle avec une méthode indépendante (retrait des écarts > 5 %) : α1 concordant sauf près des battements manquants.

## Respiration (expérimental)

- **Les intervalles RR seuls ne suffisent pas en course.** Mesurée une fois par battement, une vibration au rythme des pas apparaît à une fausse fréquence lente : |pas/min − FC| (165 pas/min à 181 bpm → 16/min). Sur la première vraie rampe, un tel rythme de 13–18/min domine à haute intensité (pas supposés : la cadence n'était pas mesurée).
- Rogers 2022 (Sensors 22:7156, vélo, 16 personnes) : H10 à partir des RR seuls, r = 0,85, sous-estime les fréquences élevées ; avec l'ECG (autre ceinture), r = 0,95. Non testé en course.
- Choix : ECG 130 Hz + accéléromètre 50 Hz de la H10 (service Bluetooth PMD de Polar). L'accéléromètre donne la cadence, donc les fausses fréquences à ignorer. Trois indices combinés (accéléromètre, hauteur des battements ECG, RR) sur 30 s ; sans accord suffisant, l'app affiche « — ». **Règles à nous, non validées.**
- Les octets de commande viennent d'un lecteur open source, pas de la spécification Polar : **à vérifier sur la vraie ceinture**.
- 2e seuil selon la respiration : méthode de Rogers 2023 (Sensors 23:1973, vélo, ceinture Movesense) : polynôme de degré 6, pic de la dérivée seconde. Écart avec les gaz : −1,0 ± 4,6 bpm. On affiche « concordent / ne concordent pas » (≤ 10 bpm) ; HRVT2 n'est **jamais modifié**. Le 1er seuil n'est pas affiché (biais de −8 bpm).
- Données brutes gardées sur l'appareil, dans une base séparée des enregistrements, et exportables.
- **À étudier : les pas pourraient aussi gonfler α1 en course.** Sur la première rampe, retirer ce rythme baisse α1 de 0,16 à 0,32 à haute intensité ; retirer un rythme voisin ne change presque rien. Piste seulement (retirer le plus gros pic d'un signal baisse α1 de toute façon) : à tester avec la vraie cadence avant de changer quoi que ce soit.
