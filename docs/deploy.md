# Déploiement : Supabase + GitHub Pages

Ce guide va pas à pas. Il ne suppose aucune expérience de Supabase ni de GitHub Actions.

- Dépôt : https://github.com/maxenceeroux/R-vision-CIMA
- URL publique de l'app : https://maxenceeroux.github.io/R-vision-CIMA/
- Base path de l'app : `/R-vision-CIMA/`

> Sans Supabase configuré, l'app fonctionne quand même en **mode invité** : la progression reste dans le navigateur (localStorage). Supabase ajoute les comptes, la synchronisation entre appareils et le classement de la classe.

---

## 0. Avant tout : ce qui ne doit JAMAIS être poussé

Le fichier `.gitignore` exclut déjà :

- `Dossier transmission PDF/` : le cours, protégé par le droit d'auteur ;
- `work/` : les fichiers de travail ;
- `*.pdf`, `.env`, `.env.local`.

Ne retirez jamais ces lignes. Avant chaque `git push`, lancez `git status` et vérifiez qu'aucun PDF, aucun fichier de `work/` et aucun `.env` n'apparaît. Le dépôt deviendra **public** : tout ce qui y est poussé est visible par tous, historique compris.

---

## 1. Créer le projet Supabase (gratuit)

1. Allez sur https://supabase.com et cliquez sur **Start your project**. Connectez-vous avec GitHub.
2. Cliquez sur **New project**.
3. Remplissez :
   - **Name** : `revision-cima` ;
   - **Database Password** : cliquez sur **Generate a password** et gardez-le dans un gestionnaire de mots de passe (jamais dans le dépôt) ;
   - **Region** : `West EU (Paris)` ou `Central EU (Frankfurt)` ;
   - **Plan** : Free.
4. Cliquez sur **Create new project** et attendez environ 2 minutes.

---

## 2. Créer les tables (la migration)

Le fichier `supabase/migrations/20261210000000_init.sql` crée les tables, la sécurité (RLS), le classement et le calcul de série.

### Option A (la plus simple) : SQL Editor

1. Dans le menu de gauche de Supabase, ouvrez **SQL Editor**.
2. Cliquez sur **New query**.
3. Ouvrez `supabase/migrations/20261210000000_init.sql` sur votre ordinateur. Copiez **tout** le contenu et collez-le dans l'éditeur.
4. Cliquez sur **Run**. Le message attendu est `Success. No rows returned`.
5. Vérifiez dans **Table Editor** : les tables `profiles`, `card_states`, `attempts` et `exam_sessions` apparaissent, chacune avec la mention RLS activée.

N'exécutez la migration qu'une seule fois. Une deuxième exécution échoue car les tables existent déjà. C'est sans danger.

### Option B : la CLI Supabase

```bash
brew install supabase/tap/supabase
cd ~/Desktop/CIMA
supabase login
supabase link --project-ref <REF_DU_PROJET>   # visible dans l'URL du dashboard
supabase db push
```

### Tester en local (facultatif, nécessite Docker)

```bash
supabase start          # démarre Supabase en local et applique la migration
```

Les emails de connexion locaux sont visibles sur http://localhost:54324.

---

## 3. Configurer la connexion par email (magic link)

### 3.1 Fournisseur email

1. Allez dans **Authentication** puis **Sign In / Providers** (ou **Providers**).
2. Vérifiez que **Email** est activé.
3. Laissez **Confirm email** activé. Le magic link sert alors à la fois de confirmation et de connexion.

### 3.2 URLs de redirection

1. Allez dans **Authentication** puis **URL Configuration**.
2. **Site URL** : `https://maxenceeroux.github.io/R-vision-CIMA/`
3. **Redirect URLs** : cliquez sur **Add URL** et ajoutez exactement ces deux URL :
   - `https://maxenceeroux.github.io/R-vision-CIMA/**`
   - `http://localhost:5173/**` (pour le développement local)
4. Cliquez sur **Save**.

N'ajoutez aucune autre URL, en particulier pas de joker large comme `https://*.github.io/**`.

### 3.3 Modèle d'email en français

1. Allez dans **Authentication** puis **Emails** (ou **Email Templates**), onglet **Magic Link**.
2. **Subject** : `Votre lien de connexion – Révision CIMA`
3. **Body** : remplacez le contenu par :

```html
<h2>Connexion à Révision CIMA</h2>
<p>Bonjour,</p>
<p>Cliquez sur le lien ci-dessous pour vous connecter. Il est valable une heure et ne sert qu'une fois.</p>
<p><a href="{{ .ConfirmationURL }}">Me connecter</a></p>
<p>Si vous n'avez pas demandé ce lien, ignorez simplement cet email.</p>
```

4. Faites de même pour l'onglet **Confirm signup** (premier envoi à un nouvel utilisateur), avec le sujet `Bienvenue sur Révision CIMA – confirmez votre email`.
5. Cliquez sur **Save**.

À savoir : le service d'email intégré de Supabase est limité à quelques emails par heure. Il suffit pour un petit groupe. Pour une classe entière qui se connecte le même jour, configurez un SMTP (par exemple Resend ou Brevo, offre gratuite) dans **Authentication**, puis **Emails**, puis **SMTP Settings**.

### 3.4 Code de classe (classement)

Le classement n'affiche que les membres qui ont le même `class_code`. L'app peut transmettre ce code à l'inscription. Pour le corriger à la main : **Table Editor**, puis `profiles`, puis modifiez la colonne `class_code` de la ligne voulue.

---

## 4. Récupérer l'URL et la clé anon

1. Allez dans **Project Settings** puis **API** (ou **Data API** / **API Keys**).
2. Copiez :
   - **Project URL**, de la forme `https://xxxx.supabase.co` ;
   - la clé **anon public** (ou **publishable**).

**Ne copiez jamais la clé `service_role` (ou `secret`).** Elle contourne toute la sécurité. Elle ne doit aller ni dans l'app, ni dans GitHub, ni dans aucun fichier du dépôt.

---

## 5. Mettre les clés dans les secrets GitHub

1. Sur https://github.com/maxenceeroux/R-vision-CIMA, ouvrez **Settings**, puis **Secrets and variables**, puis **Actions**.
2. Cliquez sur **New repository secret** et créez :
   - `VITE_SUPABASE_URL` : la Project URL ;
   - `VITE_SUPABASE_ANON_KEY` : la clé anon.
3. N'écrivez jamais ces valeurs dans un fichier du dépôt. En local, utilisez `app/.env.local`, qui est ignoré par git :

```bash
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

---

## 6. Déployer sur GitHub Pages

Le workflow `.github/workflows/deploy.yml` fait tout automatiquement à chaque push sur `master` (ou `main`) :

1. **gitleaks** analyse tout l'historique. Si un secret est détecté, le déploiement est **bloqué**.
2. **Build** : Node 22, `npm ci` puis `npm run build` dans `app/`, avec les deux secrets injectés.
3. Copie de `app/dist/index.html` vers `app/dist/404.html`.
4. Publication sur GitHub Pages.

### Activer Pages (une seule fois)

1. Ouvrez **Settings**, puis **Pages**.
2. Sous **Build and deployment**, puis **Source**, choisissez **GitHub Actions**.
3. Poussez sur `master`, ou lancez le workflow à la main : **Actions**, puis **Deploy to GitHub Pages**, puis **Run workflow**.
4. Après 1 à 2 minutes, l'app est en ligne sur https://maxenceeroux.github.io/R-vision-CIMA/.

### Deux points techniques indispensables

- **Base path** : l'app n'est pas servie à la racine du domaine mais sous `/R-vision-CIMA/`. Il faut donc `base: '/R-vision-CIMA/'` dans `app/vite.config.ts`, et le routeur doit utiliser la même base (par exemple `basename={import.meta.env.BASE_URL}`). Sinon la page reste blanche, car les fichiers JS et CSS sont introuvables.
- **Fallback 404.html** : GitHub Pages ne connaît pas les routes de l'app. Une URL comme `/R-vision-CIMA/revision` rechargée directement renverrait une erreur 404. La copie de `index.html` en `404.html` fait charger l'app, qui affiche alors la bonne page. Cette copie est déjà faite par le workflow.

---

## 7. Sécurité

### RLS (Row Level Security)

- RLS est activée sur **toutes** les tables. Chaque utilisateur ne lit et ne modifie que ses propres lignes (progression, tentatives, examens, profil).
- Un utilisateur ne peut pas modifier le profil d'un autre, donc pas son `class_code`.
- Le classement (`leaderboard_weekly`) ne montre que les membres du même `class_code`. Il n'expose ni email ni détail des réponses : seulement le pseudo, l'XP de la semaine et la série.
- `get_streak` renvoie 0 pour un utilisateur qui n'est pas de votre classe.
- Les visiteurs non connectés (rôle `anon`) n'ont accès à aucune donnée.
- La clé anon est publique par conception : elle se retrouve dans le JavaScript de l'app. C'est la RLS qui protège les données. Après toute modification du schéma, vérifiez dans **Advisors**, puis **Security Advisor**, qu'aucune table n'est signalée « RLS disabled ».

### Limiter l'envoi d'emails (anti-abus)

Allez dans **Authentication**, puis **Rate Limits**. Gardez des valeurs basses, par exemple quelques emails par heure et un délai minimal de 60 s entre deux demandes pour une même adresse. Cela empêche quelqu'un d'utiliser votre formulaire pour envoyer des emails en masse. Si vous n'attendez que votre classe, vous pouvez aussi désactiver les nouvelles inscriptions après coup : **Authentication**, puis **Sign In / Providers**, puis **Allow new users to sign up**.

### Restreindre les Redirect URLs

N'autorisez que les deux URL de l'étape 3.2. Une URL de redirection trop large permettrait de détourner un lien de connexion vers un site tiers.

### Si une clé fuite

- **Clé anon** : le risque est faible grâce à la RLS. Pour la changer quand même : **Project Settings**, puis **API Keys**, puis générez une nouvelle clé publishable ou anon et désactivez l'ancienne. Mettez ensuite à jour le secret GitHub `VITE_SUPABASE_ANON_KEY` et relancez le workflow.
- **Clé `service_role` / secret, ou mot de passe de la base** : c'est une **urgence**.
  1. Régénérez immédiatement la clé (**Project Settings**, puis **API Keys** ou **JWT Keys**) ou le mot de passe (**Project Settings**, puis **Database**, puis **Reset database password**).
  2. Supprimez le fichier du dépôt. Attention : la clé reste dans l'historique git. Une clé exposée doit toujours être considérée comme compromise, même après nettoyage de l'historique.
  3. Vérifiez les logs (**Logs**, puis **API** / **Auth**) pour repérer un accès inhabituel.
- Si **gitleaks** bloque le workflow : lisez le rapport dans l'onglet **Actions**, retirez le secret du code, régénérez-le s'il a été poussé, puis poussez à nouveau. En cas de faux positif, ajoutez une règle d'exclusion dans un fichier `.gitleaks.toml`.
