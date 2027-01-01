<p align="center">
  <img src="docs/logo.svg" width="88" alt="Logo de Tablée : une table vue de dessus, entourée de chaises">
</p>

<h1 align="center">Tablée</h1>

<p align="center">
  Place les invités d'un repas autour d'une ou plusieurs tables, pour que les voisins s'entendent.<br>
  Application web en français, sans compte ni serveur : les données restent dans le navigateur.
</p>

![Trente convives et quatre tables, dont une ronde collée au bout de la table d'honneur. Un trait relie chaque paire de voisins, avec sa note d'entente ; aucune n'est négative, malgré plusieurs conflits entre invités.](docs/captures/plan.png)

## Ce que fait Tablée

- **Décrire les invités** : âge, intérêts, tempérament, besoins pratiques (entendre, circuler, rester près de la cuisine). Tout est facultatif sauf le nom.
- **Décrire les relations** : couple, famille, amis, collègues, entente, conflit. Les liens de parenté manquants sont déduits de ceux que vous saisissez.
- **Composer la salle** : tables rectangulaires, carrées ou rondes, séparées ou collées, à déplacer sur le plan.
- **Imposer des règles** : réserver une place, réunir ou séparer deux personnes, choisir une table, éviter un bout de table. Si des règles se contredisent, l'application montre lesquelles.
- **Comprendre le résultat** : jusqu'à trois plans avec leur score, une note par paire, et les raisons de chaque note.

Un clic sur un invité montre ses voisins, mais aussi les personnes en face et en diagonale, avec la part de chacune dans le calcul.

![Claire est sélectionnée : des traits la relient à ses deux voisines, à Philippe en face d'elle et aux convives en diagonale. Un trait rouge signale une entente difficile avec Gérard, à −0,4, assis plus loin. Sa fiche, à droite, détaille chaque note.](docs/captures/invite.png)

L'application s'utilise aussi sur téléphone et en mode sombre.

<p align="center">
  <img src="docs/captures/sombre.png" width="74%" alt="Le même plan en mode sombre">
  <img src="docs/captures/telephone.png" width="21%" alt="Deux des quatre tables sur un écran de téléphone">
</p>

## Essayer

L'application est en ligne : **<https://elias-utf8.github.io/tablee/>**

Pour la lancer chez vous, il faut [Node.js](https://nodejs.org/) 22.18 ou plus récent (version paire). À la racine du dépôt :

```sh
npm install
npm run dev
```

Ouvrez l'adresse affichée. Pour retrouver le repas des captures, cliquez sur « Voir un repas d'exemple » ([`docs/exemple.json`](docs/exemple.json)).

## Usage

1. **Saisissez les prénoms**, un par ligne ou en collant une liste. Un premier plan apparaît.
2. **Complétez les fiches** en cliquant sur les invités, puis ajoutez leurs relations.
3. **Ajoutez des tables** avec « + Table ». Glissez-les pour les déplacer ; deux tables proches se collent.
4. **Comparez les plans**, et utilisez « Garder à cette place » pour fixer ce qui vous convient.
5. **Exportez** : image SVG, impression, ou sauvegarde complète à réimporter plus tard.

« Critères de placement » règle l'importance de chaque critère. Annuler et rétablir : <kbd>Ctrl</kbd>+<kbd>Z</kbd> et <kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>Z</kbd>.

## Comment le plan est calculé

**1. Une note par paire.** Chaque paire d'invités reçoit une note d'entente de −1 à +1. Elle part des points communs : intérêts, tempérament, âge, opinions, métier, milieu social. Chaque critère a un poids réglable, et ceux qui manquent sur une des deux fiches sont ignorés. La relation complète la note : plus deux personnes sont proches, plus elle compte par rapport aux points communs. Un conflit fait baisser la note, l'envie de les rapprocher la fait monter.

**2. Un poids selon les places.** On parle surtout à ses voisins, donc la note compte plus ou moins selon la distance :

| Une table rectangulaire | Part de la note |
|---|---|
| À côté | 100 % |
| En face | 70 % |
| En diagonale | 40 % |

Avec une table ronde ou plusieurs tables, cette part diminue avec la distance entre les places, jusqu'à 0 à partir de 1,80 m.

**3. Un score pour le plan.**

```math
\text{Score} = \sum_{i<j} w_{ij}\,A_{ij} \;-\; B \;+\; \lambda \min_i u_i
```

$`A_{ij}`$ est la note d'entente entre $`i`$ et $`j`$, $`w_{ij}`$ la part donnée par leurs places, et $`B`$ la pénalité pour les besoins non satisfaits. $`u_i`$ est la satisfaction de l'invité $`i`$ : le même calcul, limité à lui. Le dernier terme évite donc de sacrifier une personne pour améliorer la moyenne (λ vaut 1 par défaut). Les règles imposées (place réservée, personnes à séparer…) ne rapportent pas de points : un plan qui en enfreint une est refusé.

**4. La recherche du meilleur score.** Jusqu'à 10 invités, la recherche est exhaustive : le meilleur plan est garanti. Au-delà, ou quand des places libres multiplient les possibilités, il y a trop de plans pour tout essayer (environ 2 milliards de milliards pour 20 invités). L'application utilise alors un *recuit simulé* : elle échange des invités au hasard, garde les échanges qui améliorent le score et accepte parfois une baisse, de moins en moins souvent, pour ne pas rester bloquée sur un plan moyen. Le résultat est en général très bon, sans cette garantie.

## Développement

Preact, TypeScript et Vite ; tests avec Vitest. Le calcul tourne dans un *web worker*.

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Vérifie les types et construit le site dans `dist/` |
| `npm run preview` | Sert le site construit |
| `npm test` | Tests |
| `npm run bench` | Durée et qualité du calcul |

`dist/` se dépose sur n'importe quel hébergement de fichiers, dans n'importe quel dossier.

<details>
<summary>Organisation du code</summary>

| Dossier | Contenu |
|---|---|
| `src/*.ts` | Calcul, sans interface : tables, ententes, parenté, recherche du meilleur plan |
| `src/state/` | Données, historique, enregistrement ([contrat](src/state/README.md)) |
| `src/ui/kit/`, `src/ui/plan/` | Composants ([guide](src/ui/kit/README.md)) et dessin du plan |
| `src/ui/` (autres dossiers) | Écrans et panneaux |
| `src/styles/` | Styles ; couleurs et espaces dans `tokens.css` |
| `tests/`, `bench/` | Tests et mesures du calcul |
| `e2e/` | Parcours dans un vrai navigateur (mode d'emploi en tête de `e2e/lib.mjs`) ; `captures.mjs` refait les images de cette page |

En développement, `/gallery.html` montre les composants et `/panels.html` les panneaux. Ces pages sont absentes du site construit.

Les données sont enregistrées sous la clé `seat-m`, nom d'origine du projet : ne pas la changer sans reprendre les données existantes.

</details>

Projet réalisé à l'aide de Claude Opus 5.6, le modèle d'IA d'Anthropic.

Licences des logiciels utilisés : [`public/licences.txt`](public/licences.txt).
