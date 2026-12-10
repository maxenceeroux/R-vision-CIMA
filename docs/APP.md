# App de révision CIMA — architecture

Vite + React 19 + TypeScript strict, Tailwind CSS v4, Motion, React Router (HashRouter), Supabase, ts-fsrs v6, vite-plugin-pwa. Code dans `app/`.

## Lancer
```bash
cd app && cp .env.example .env.local   # facultatif : sans variables = mode invité
npm run dev        # http://localhost:5173
npm test           # vitest (logique)
npm run build      # tsc --noEmit + build (base /Revision-CIMA/ pour GitHub Pages)
```
Aucune clé en dur : uniquement `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.

## Contenu
`src/content/load.ts` embarque `content/*/cards/*.json` et `content/*/fiches/*.md` via `import.meta.glob` (validation légère, doublons ignorés). Si aucune carte n'existe, repli sur `src/dev-fixtures/` (6 cartes, 4 types).

## Données (local-first)
- `src/state/store.ts` : API stable documentée en tête de fichier. Chaque écriture va d'abord dans localStorage (`cima:v1:<uid>:data`), puis dans une file (`…:queue`) envoyée à Supabase (`card_states` upsert, `attempts` upsert sur `user_id,client_id` sans écrasement, `exam_sessions` upsert) au retour en ligne, au retour sur l'onglet et toutes les 30 s. Seules les colonnes de `docs/DATA.md` partent. Au login : fusion de la progression distante (date la plus récente) et import unique de la progression invitée. La confiance 1-5 part avec chaque tentative. Date d'examen dans les réglages appareil, copiée dans `profiles.exam_date` (une modification hors ligne est renvoyée à la connexion suivante, sinon la date du profil s'applique).
- `src/state/auth.tsx` : lien magique PKCE (`?code=`, compatible HashRouter) et code OTP de secours. Code de classe et pseudo envoyés en user metadata à la première connexion. Mode invité si Supabase n'est pas configuré ou sur « continuer sans compte ».

## Logique (testée dans `src/lib/*.test.ts`)
- `scoring.ts` : correction des 4 types. La saisie numérique accepte virgule, espaces, `$`, `(260)` et `−`. Tolérance absolue. Pas de crédit partiel en multi.
- `srs.ts` : ts-fsrs v6, rétention 0,9. Faux ou swipe gauche = Again. Swipe droite + juste = Hard (confiance 1-2), Good (3-4 ou sans réponse) ou Easy (5).
- `session.ts` : cartes dues d'abord, puis nouvelles, puis le reste. Mélange si interleaving.
- `exam.ts` : 60 questions, 90 min, quotas du blueprint 2026-27 (A 12, B 21, C 18, D 9) par la méthode du plus fort reste, complément si une section manque. Estimation non officielle sur 150 (seuil 100).
- `tables.ts` : tables VA, VA cumulée (1-20 ans, 1-20 %) et loi normale, calculées par formule. `calc.ts` : calculatrice sans `eval`.
- `session.ts` accepte aussi `topic` et `ids` (liste de cartes). `insights.ts` : `examPlan` (J-xx, objectif = cartes non maîtrisées / jours restants, minimum 20).
- `stats.ts` : série tolérante (un jour manqué ne casse pas la série), XP (10 par bonne réponse, 2 par erreur), maîtrise, points faibles, erreurs commises avec certitude.

## Écrans (`src/pages`)
Accueil (compte à rebours J-xx et objectif du jour si une date d'examen est fixée), Réglages `#/reglages` (date d'examen, confiance 1-5, code de classe, revoir la présentation, déconnexion), Réviser (filtres chapitre, section, à revoir, mélangé, confiance), Deck (query params `ch`, `sec`, `topic`, `ids=a,b,c`, `review`, `mix` ; pile swipe, flip 3D, swipe actif seulement après réponse, boutons et ← →, carte ratée reprise en fin de session), Fiches, Examen (épreuve persistée en cas de rechargement, drapeaux, revue, calculatrice, tables, correction par section), Dashboard et Leaderboard (agents dédiés).

## Design
Variables CSS sémantiques (`--accent`, `--ok`…) en mode clair/sombre automatique, safe-area iOS, `MotionConfig reducedMotion="user"`, focus visibles, `<dialog>` natif, vibrations via `navigator.vibrate`.
