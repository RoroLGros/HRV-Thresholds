# Seuils VFC (hrv-seuils)

Application web gratuite pour **estimer ses seuils d'entraînement (HRVT1 et HRVT2)** à partir de la variabilité de la fréquence cardiaque (VFC), avec une simple ceinture **Polar H10**, sans CPET ni prise de lactate.

🌐 **Application en ligne : https://rorolgros.github.io/HRV-Thresholds/**

> ⚠️ Estimation à des fins de bien-être et d'entraînement. Ne remplace pas un avis médical.

## Pourquoi ?

Les études montrent que les seuils dérivés de la VFC (HRVT1/HRVT2) sont proches des seuils ventilatoires (VT1/VT2) et lactiques (LT1/LT2) (Tanner, Millet & Bourdillon, 2024, *Sports Medicine – Open*). Mais aujourd'hui il faut un logiciel payant (Kubios) et beaucoup de manipulations. Ce projet veut rendre ça **simple et accessible à tous**.

## Fonctionnalités prévues

- **Test guidé** : questionnaire (âge, niveau, temps au 5/10 km, tapis/vélo…), protocole personnalisé, consignes en direct (vitesse/puissance, chrono), DFA-α1 en direct (optionnel).
- **Analyse** : import d'un fichier RR → HRVT1/HRVT2 en FC, vitesse et puissance, avec graphiques ajustables.
- **Entraînement au quotidien** : alerte de zone (rester sous HRVT1), suivi de la fatigue (durabilité).
- **Historique** : suivi de la progression.
- **Mode CPET** : comparaison avec un export COSMED.
- Français par défaut, anglais disponible. Tous les calculs se font **sur l'appareil** (aucune donnée envoyée sur Internet).

## Compatibilité

| Appareil | Navigateur |
|---|---|
| Android, Mac, Windows | Chrome ou Edge |
| iPhone / iPad | **Bluefy** (Safari ne supporte pas le Bluetooth web) |

## Démarrer (développement)

Prérequis : [Node.js](https://nodejs.org) 20 ou plus.

```bash
npm install        # installe les dépendances (une seule fois)
npm run dev        # lance l'app sur http://localhost:5173
npm test           # lance les tests automatiques
npm run build      # crée la version finale dans dist/
```

## Organisation du code

```
src/core/     le « cerveau » : artefacts, DFA-α1, seuils (aucune interface)
src/ble/      connexion Bluetooth à la Polar H10
src/import/   lecture des fichiers RR et des exports CPET
src/ui/       écrans de l'application
src/i18n/     textes en français (fr.json) et anglais (en.json)
tests/        tests automatiques (Vitest)
validation/   scripts Python de vérification (NeuroKit2)
data/         TES fichiers personnels — jamais publiés (ignorés par Git)
```

**Règle pour les textes :** chaque texte affiché doit exister dans `fr.json` **et** `en.json` (un test le vérifie).

## Avancement

- [x] **Étape 0** — Squelette du projet : React + TypeScript + Vite, PWA installable, FR/EN, tests
- [x] **Étape 1** — Cœur d'analyse : correction d'artefacts, lissage λ=500, DFA-α1 (fenêtre 2 min / 5 s, boîtes 4–16), détection HRVT1/HRVT2 + indicateur de connexion H10
  - [x] Correction d'artefacts Lipponen-Tarvainen (comme Kubios « automatique »), détections identiques à NeuroKit2 ; DFA-α1 identique à FatMaxxer
- [x] **Étape 2** — Écran Analyse : import d'un fichier RR (.txt/.csv, ms ou s), exemple simulé, HRVT1/HRVT2, graphiques α1 vs FC et α1 vs temps, segment ajustable, tableau des données, avertissements
  - [ ] À venir : import .FIT, export du rapport (PDF)
- [x] **Étape 3** — Enregistrement Polar H10 + test guidé + α1 en direct
  - [x] 3a : enregistrement libre (stabilisation 8 s, battements perdus détectés, écran gardé allumé, sauvegarde auto sur l'appareil), α1 en direct optionnel, Historique (analyser / télécharger RR / supprimer)
  - [x] 3b : test guidé — profil (5 km/10 km, FTP), lien Q-AAP+ + attestation, questions santé (rythme, médicaments dont GLP-1, grossesse), « forme du jour », protocole suggéré modifiable (tapis, extérieur, vélo, marche ; paliers ≤ 2 min ; sous-maximal par défaut ; vélo ≥ 15 W/min sauf débutants), message « assez de données » pour HRVT1 puis HRVT2 pendant le test, consignes à l'écran, vocales et vibration, liste de symptômes + arrêt, vitesse/puissance de la rampe aux seuils dans l'analyse
  - [x] Mise en ligne gratuite (GitHub Pages), publiée automatiquement si les tests passent
- [ ] **Étape 4** — Comparaison avec le CPET (COSMED)
- [ ] **Étape 5** — Validation avec des participants

## Méthode d'analyse (étape 1)

| Étape | Réglage | Source |
|---|---|---|
| Artefacts | classement automatique (ectopique, manqué, en trop, long/court) avec seuils adaptés à la variabilité locale ; manqués insérés, en trop retirés, ectopiques réalignés | Lipponen & Tarvainen 2019 (Kubios « automatique »), via CardioTrace / NeuroKit2 |
| Lissage | smoothness priors, λ = 500 | Tarvainen 2002, Kubios |
| DFA-α1 | boîtes de 4 à 16 battements | Rogers 2021 |
| Fenêtres | 120 s, recalculées toutes les 5 s, horodatées au centre | Rogers 2021, Fleitas-Paniagua 2023 |
| Seuils | régression α1 vs FC sur la partie descendante ; HRVT1 = 0,75, HRVT2 = 0,50 | Rogers 2021 |
| Exclusion | fenêtres > 5 % d'artefacts | Schaffarczyk 2022 |

**Note :** avec de petites boîtes (4–16), un bruit blanc donne α1 ≈ 0,58 et non 0,5 (biais connu de la DFA). Kubios a le même biais, donc les seuils publiés restent comparables.

Voir aussi [docs/decisions.md](docs/decisions.md) pour les décisions issues de la littérature.

## Références

- Tanner V, Millet GP, Bourdillon N. *Agreement Between Heart Rate Variability-Derived vs. Ventilatory and Lactate Thresholds: A Systematic Review with Meta-Analyses.* Sports Med Open. 2024;10:109. doi:10.1186/s40798-024-00768-8
