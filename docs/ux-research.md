# Recherche UX — app de flashcards « à la Tinder » pour CIMA P2

> Recherche du 10/12/2026. Cible : application mobile-first en React, Tailwind et Framer Motion (le paquet s'appelle désormais `motion` : https://motion.dev), utilisée par une classe d'étudiants CIMA.
> ⚠️ signale une affirmation d'éditeur ou une donnée interne non vérifiée de manière indépendante.

---

## 1. Benchmark des applications

| App | Mécanique phare | Ce qu'on garde | Ce qu'on évite |
|---|---|---|---|
| **Quizlet** | Mode Flashcards avec tri par swipe (« Still learning » / « Know ») ; mode **Learn** adaptatif (QCM puis saisie). Learn est passé en payant (Plus) en 2022. | Le swipe gauche/droite pour trier ; la progression QCM puis réponse écrite (effort de rappel croissant) | Le binaire « je sais / je ne sais pas » trop grossier pour planifier ; le paywall sur l'essentiel. Sources : [RemNote vs Quizlet](https://alpha.remnote.com/blog/remnote-vs-quizlet) ⚠️, [Fiveable 2026](https://fiveable.me/best-quizlet-alternatives) ⚠️ |
| **Anki** | Révision espacée ; 4 boutons (Again, Hard, Good, Easy) ; **FSRS** intégré | L'algorithme FSRS : moins de révisions pour une même rétention ([FAQ Anki](https://faqs.ankiweb.net/what-spaced-repetition-algorithm)) ; rétention cible de 0,90 conseillée au départ ([FSRS4Anki wiki](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-optimal-retention)) | L'interface austère et le paramétrage complexe ; les « montagnes » de cartes dues après une absence |
| **Brainscape** | **Confidence-Based Repetition** : l'étudiant note sa confiance de 1 à 5. Les cartes notées 1-2 reviennent vite, les cartes notées 4-5 rarement. | Échelle de confiance **métacognitive**, simple à comprendre ; barre de « mastery » par deck | Les intervalles opaques. Sources : [Brainscape CBR](https://www.brainscape.com/academy/confidence-based-repetition-definition), [comparaison des algorithmes](https://www.brainscape.com/academy/comparing-spaced-repetition-algorithms/) ⚠️ |
| **Duolingo** | Streak, **streak freeze**, XP, ligues, feedback sonore et haptique immédiat, sessions courtes | Le streak **avec tolérance** : le freeze a amélioré la rétention à J+14 (+3,3 %) ⚠️ ([blog Duolingo](https://blog.duolingo.com/improving-the-streak)) ; la « slack » motive plus qu'une règle rigide ([Duolingo streak research](https://blog.duolingo.com/duolingo-streak-research/)) ; les micro-sessions | Les ligues et la pression sociale anxiogène. [Mobbin, étude de 859 streaks](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs) : manquer un jour n'affecte presque pas la formation d'une habitude (Lally). |
| **Knowt** | Clone gratuit de Quizlet : mode Learn gratuit, import Quizlet, cartes générées par IA | Le principe « tout l'essentiel gratuit » pour une classe ; l'import de decks | Algorithme d'espacement basique, sans FSRS ni SM-2 ⚠️ ([Fiveable](https://fiveable.me/best-quizlet-alternatives)) |
| **RemNote** | Cartes créées **dans les notes** ; propose SM-2 ou FSRS (FSRS-6 en bêta) | Le lien carte vers notion du cours : chaque carte pointe vers la section du syllabus (A1a, B3d…) | La complexité d'un outil de prise de notes. Source : [RemNote vs Knowt](https://www.remnote.com/knowt) ⚠️ |

---

## 2. Dépôts open source utiles

| Dépôt | Intérêt | Remarque |
|---|---|---|
| [open-spaced-repetition/ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) · [docs](https://open-spaced-repetition.github.io/ts-fsrs) · [npm](https://npmjs.com/package/ts-fsrs) | Planificateur **FSRS v6** en TypeScript : `createEmptyCard`, `fsrs().repeat()`, notes Again/Hard/Good/Easy | Choix recommandé. Demande Node ≥ 20 (README CN). Licence MIT. |
| [open-spaced-repetition/awesome-fsrs](https://github.com/open-spaced-repetition/awesome-fsrs) | Liste des implémentations et des apps qui utilisent FSRS | Référence |
| [react-tinder-card (npm)](https://www.jsdelivr.com/package/npm/react-tinder-card) | Swipe façon Tinder prêt à l'emploi, MIT | Pratique, mais redondant si on a déjà Framer Motion |
| [DEV : Tinder-like card game avec Framer Motion](https://dev.to/lansolo99/a-tinder-like-card-game-with-framer-motion-35i5) · [GeeksforGeeks](https://www.geeksforgeeks.org/how-to-create-tinder-card-swipe-gesture-using-react-and-framer-motion/amp/) | Patron `drag="x"`, `useMotionValue`, `useTransform` (rotation et opacité liées à x), seuil de vélocité | **Recommandé** : implémenter soi-même, environ 80 lignes |
| [zsh-eng/spaced](https://github.com/zsh-eng/spaced) | React, **ts-fsrs** et `react-swipeable` : le plus proche de la cible | Projet jeune ; base de données Turso |
| [kirill-markin/flashcards-open-source-app](https://awesome.ecosyste.ms/projects/github.com%2Fkirill-markin%2Fflashcards-open-source-app) | Offline-first, FSRS, client web React et TypeScript, stockage local | Bon modèle de synchronisation hors ligne |
| [arnovanstaden/Blink](https://github.com/arnovanstaden/Blink) | PWA React de flashcards à révision espacée | Utilise Firebase, donc pas offline-first |

---

## 3. Mécaniques qui marchent

1. **Rappel actif avant le retournement.** La carte montre la question. L'étudiant **s'engage** : il choisit une option, saisit un chiffre, ou au minimum tape « je pense savoir ». Ensuite la carte se retourne (testing effect, [Roediger & Karpicke 2006](https://doi.org/10.1111/j.1467-9280.2006.01693.x)).
2. **Feedback immédiat et riche** : vert/rouge, vibration (`navigator.vibrate`), corrigé court et **piège nommé** (« Sunk cost inclus »).
3. **Gestes comme raccourcis de notation**, avec des boutons visibles en parallèle pour l'accessibilité :
   - gauche = « À revoir » (FSRS Again)
   - droite = « Je savais » (Good)
   - haut = « Facile » (Easy)
   - bas ou appui long = « Signaler / note »
4. **Confiance de 1 à 5 avant de voir la réponse.** Elle calibre la métacognition et repère les **erreurs sûres de soi**, ce qui déclenche l'effet d'hypercorrection ([Butterfield & Metcalfe 2001](https://doi.org/10.1037/0278-7393.27.6.1491)). Proposition de mapping FSRS :

   | Confiance | Résultat | Note FSRS |
   |---|---|---|
   | toutes | faux | Again |
   | 1-2 | juste | Hard |
   | 3-4 | juste | Good |
   | 5 | juste | Easy |

5. **Sessions courtes et bornées** : 10 à 20 cartes, environ 5 min, avec un écran de fin (Duolingo).
6. **Gamification sobre** :
   - streak avec 1 à 2 freezes par semaine ;
   - objectif quotidien en cartes ;
   - barre de maîtrise par section A-D, pondérée par l'examen.
   - Pas de ligues publiques. Optionnel : classement de classe **en opt-in**.
7. **Interleaving automatique** une fois un thème « vu » : la file mélange les sections A-D.
8. **Lien carte vers syllabus** : chaque carte porte un code de learning outcome (ex. `B3d`) et la section A-D. Le tableau de bord reprend le feedback officiel « proficient / not proficient ».

---

## 4. Recommandations priorisées (React, Tailwind, Framer Motion, mobile-first)

| Prio | Recommandation | Détail d'implémentation |
|---|---|---|
| **P0** | **Moteur FSRS via `ts-fsrs`** | `request_retention: 0.9`. Plafonner `maximum_interval` aux jours restants avant l'examen. Stocker l'état de chaque carte (`due`, `stability`, `difficulty`, `reps`, `lapses`) dans Supabase, avec un cache local. |
| **P0** | **Carte swipable maison** | `motion.div drag="x"`, `dragElastic={0.7}`. Rotation = `useTransform(x, [-200, 200], [-15, 15])`. Validation si `|offset.x| > 120` **ou** `|velocity.x| > 500`. Sinon, retour au centre en ressort. Pile de 3 cartes visibles, échelle 0,95 et 0,90. |
| **P0** | **Retournement 3D** | `rotateY` de 0 à 180°, `transformStyle: preserve-3d`, `backfaceVisibility: hidden`, ressort `stiffness: 300, damping: 30`. Le swipe est **désactivé tant que la carte n'est pas retournée**, pour forcer le rappel. |
| **P0** | **Types de cartes alignés sur l'examen** | Les mêmes composants que le mode examen (`mcq`, `multi_response`, `number_entry`, `drag_drop`), en version carte. Cartes « concept » recto-verso pour les définitions. |
| **P0** | **Accessibilité et repli** | Boutons sous la carte, toujours visibles. Clavier : ← → ↑ et espace pour retourner. Respecter `prefers-reduced-motion` (fondu au lieu du flip). Cibles tactiles ≥ 44 px. Pouces : actions dans le tiers bas de l'écran. |
| **P1** | **Confiance 1-5 avant le retournement** | 5 pastilles en bas de la carte. Le mapping FSRS est au §3. Repérer les erreurs sûres de soi (confiance 5 mais faux) et les montrer à la fin de la session. |
| **P1** | **Feedback immédiat** | Bordure verte/rouge, vibration de 30 ms, explication en 2 lignes et piège tagué. Bouton « voir le calcul » pour le corrigé complet. |
| **P1** | **Mode examen fidèle** | Voir `docs/exam-guide.md` §7 : chrono de 90 min, 60 questions au quota 12/21/18/9, flag, écran de revue, aucun feedback avant la fin. |
| **P1** | **Tableau de bord par section** | Maîtrise A-D, cartes dues, prévision de charge FSRS sur 7 jours, compte à rebours jusqu'à la date d'examen. |
| **P2** | **Streak tolérant** | Objectif quotidien configurable, par défaut 20 cartes. 2 freezes par semaine. Message positif en cas de rupture : « reprends où tu en étais ». |
| **P2** | **PWA offline** | Manifest et service worker (ex. `vite-plugin-pwa`). File de révisions en IndexedDB, synchronisée au retour en ligne. Installable sur l'écran d'accueil. |
| **P2** | **Classe** | Deck commun maintenu par le formateur. Signalement d'erreur sur une carte. Statistiques agrégées anonymes : « carte ratée par 70 % de la classe ». |
| **P3** | **Gamification sociale opt-in** | Défi hebdomadaire de classe, sans classement individuel public par défaut. |
| **P3** | **Son** | Désactivé par défaut (révision en transport ou en bibliothèque). |

### Squelette de swipe (référence)

```tsx
const x = useMotionValue(0);
const rotate = useTransform(x, [-200, 200], [-15, 15]);
const opacity = useTransform(x, [-250, -120, 0, 120, 250], [0, 1, 1, 1, 0]);
<motion.div
  style={{ x, rotate, opacity }}
  drag={flipped ? 'x' : false}
  dragConstraints={{ left: 0, right: 0 }}
  dragElastic={0.7}
  onDragEnd={(_, i) => {
    if (i.offset.x > 120 || i.velocity.x > 500) rate(Rating.Good);
    else if (i.offset.x < -120 || i.velocity.x < -500) rate(Rating.Again);
  }}
/>
```

---

## Sources
- ts-fsrs : https://github.com/open-spaced-repetition/ts-fsrs
- FSRS, rétention optimale : https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-optimal-retention
- FAQ Anki, algorithme : https://faqs.ankiweb.net/what-spaced-repetition-algorithm
- Brainscape CBR : https://www.brainscape.com/academy/confidence-based-repetition-definition
- Duolingo, streak : https://blog.duolingo.com/improving-the-streak · https://blog.duolingo.com/duolingo-streak-research/ · https://blog.duolingo.com/how-duolingo-streak-builds-habit
- Mobbin, étude des streaks : https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs
- Motion (Framer Motion) : https://motion.dev
- Tutoriel swipe : https://dev.to/lansolo99/a-tinder-like-card-game-with-framer-motion-35i5
- Spaced (React + ts-fsrs + swipe) : https://github.com/zsh-eng/spaced
- Dunlosky et al. 2013 : https://doi.org/10.1177/1529100612453266
