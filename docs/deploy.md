# Déploiement : Supabase + GitHub Pages

Ce guide va pas à pas. Il ne suppose aucune expérience de Supabase ni de GitHub Actions.

- Dépôt : https://github.com/maxenceeroux/Revision-CIMA
- URL publique de l'app : https://maxenceeroux.github.io/Revision-CIMA/
- Base path de l'app : `/Revision-CIMA/`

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

## 3. Configurer la connexion (email + mot de passe)

Depuis la v2, l'app utilise **email + mot de passe**, sans confirmation d'email à l'inscription. Le seul email envoyé est celui de « Mot de passe oublié ? » (section 9). Ces réglages sont dans `supabase/config.toml` et sont appliqués par `supabase config push` (étape 8). Pour vérifier à la main dans le dashboard :

1. **Authentication**, puis **Sign In / Providers**, puis **Email** : activé, **Confirm email** désactivé, longueur minimale du mot de passe **8**.
2. **Authentication**, puis **URL Configuration** :
   - **Site URL** : `https://maxenceeroux.github.io/Revision-CIMA/`
   - **Redirect URLs** : `https://maxenceeroux.github.io/Revision-CIMA/**` et `http://localhost:5173/**` uniquement.

### 3.1 Code de classe (obligatoire à l'inscription)

Une inscription n'est acceptée que si le code de classe saisi existe dans `public.class_codes` et est actif (comparaison insensible à la casse). Le code n'est **jamais** écrit dans le dépôt : créez-le dans **SQL Editor** :

```sql
insert into public.class_codes (code, label) values ('<VOTRE_CODE>', '<libellé, ex. Promo 2026>');
-- désactiver un code (les comptes existants restent) :
update public.class_codes set active = false where code = '<VOTRE_CODE>';
```

Le `class_code` d'un profil n'est plus modifiable depuis l'app. Pour changer un élève de classe : **Table Editor**, `profiles`, colonne `class_code`.

### 3.2 Mot de passe oublié

L'élève clique sur **Mot de passe oublié ?** sur l'écran de connexion et reçoit un lien par email (section 9). Connecté, il change son mot de passe depuis **Profil**, puis **Sécurité**.

En secours (SMTP pas encore configuré, élève sans accès à sa boîte), l'admin peut fixer lui-même un mot de passe :

1. **Authentication**, puis **Users** : cherchez l'email et copiez l'**UID** de l'utilisateur.
2. Dans un terminal (la clé `service_role` reste dans une variable d'environnement le temps de la commande, jamais dans un fichier) :

```bash
read -s SERVICE_KEY            # collez la clé service_role / secret (Project Settings > API Keys)
curl -X PUT "https://<REF_DU_PROJET>.supabase.co/auth/v1/admin/users/<UID>" \
  -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"password":"<NOUVEAU_MOT_DE_PASSE_8_CARACTERES_MIN>"}'
unset SERVICE_KEY
```

Demandez ensuite à l'élève de changer ce mot de passe depuis son profil.

---

## 4. Récupérer l'URL et la clé anon

1. Allez dans **Project Settings** puis **API** (ou **Data API** / **API Keys**).
2. Copiez :
   - **Project URL**, de la forme `https://xxxx.supabase.co` ;
   - la clé **anon public** (ou **publishable**).

**Ne copiez jamais la clé `service_role` (ou `secret`).** Elle contourne toute la sécurité. Elle ne doit aller ni dans l'app, ni dans GitHub, ni dans aucun fichier du dépôt.

---

## 5. Mettre les clés dans les secrets GitHub

1. Sur https://github.com/maxenceeroux/Revision-CIMA, ouvrez **Settings**, puis **Secrets and variables**, puis **Actions**.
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
4. Après 1 à 2 minutes, l'app est en ligne sur https://maxenceeroux.github.io/Revision-CIMA/.

### Deux points techniques indispensables

- **Base path** : l'app n'est pas servie à la racine du domaine mais sous `/Revision-CIMA/`. Il faut donc `base: '/Revision-CIMA/'` dans `app/vite.config.ts`, et le routeur doit utiliser la même base (par exemple `basename={import.meta.env.BASE_URL}`). Sinon la page reste blanche, car les fichiers JS et CSS sont introuvables.
- **Fallback 404.html** : GitHub Pages ne connaît pas les routes de l'app. Une URL comme `/Revision-CIMA/revision` rechargée directement renverrait une erreur 404. La copie de `index.html` en `404.html` fait charger l'app, qui affiche alors la bonne page. Cette copie est déjà faite par le workflow.

---

## 7. Sécurité

### RLS (Row Level Security)

- RLS est activée sur **toutes** les tables. Chaque utilisateur ne lit et ne modifie que ses propres lignes (progression, tentatives, examens, profil).
- Un utilisateur ne peut pas modifier le profil d'un autre, donc pas son `class_code`.
- Le classement (`leaderboard_weekly`), le défi de classe (`class_challenge`) et les badges ne montrent que les membres du même `class_code`. Ils n'exposent ni email ni détail des réponses.
- `get_streak` renvoie 0 pour un utilisateur qui n'est pas de votre classe. Depuis la v2, la fonction publique est en `security invoker` et la logique privilégiée vit dans le schéma `private` (non exposé), ce qui supprime l'avertissement du Security Advisor.
- `class_code` est immuable côté client, et l'inscription exige un code actif.
- Avatars : chacun n'écrit que dans `avatars/<son_id>/avatar.<ext>` (2 Mo max, jpeg/png/webp).
- Les clés VAPID privée et `CRON_SECRET` ne sont que dans les secrets Supabase (et le Vault pour le secret du job) ; seule la clé VAPID **publique** va dans l'app.
- Les visiteurs non connectés (rôle `anon`) n'ont accès à aucune donnée.
- La clé anon est publique par conception : elle se retrouve dans le JavaScript de l'app. C'est la RLS qui protège les données. Après toute modification du schéma, vérifiez dans **Advisors**, puis **Security Advisor**, qu'aucune table n'est signalée « RLS disabled ».

### Limiter les abus

Le seul email envoyé est celui de récupération de mot de passe, plafonné par `email_sent` (section 9) et par un délai de 60 s par adresse (`max_frequency`, doublé côté app). Le code de classe bloque les inscriptions extérieures ; `config.toml` limite aussi les connexions/inscriptions par IP (`sign_in_sign_ups`). Si le code de classe a fuité, désactivez-le (étape 3.1) et créez-en un nouveau. Vous pouvez aussi fermer les inscriptions une fois la classe inscrite : **Authentication**, puis **Sign In / Providers**, puis **Allow new users to sign up**.

### Restreindre les Redirect URLs

N'autorisez que les deux URL de l'étape 3. Une URL de redirection trop large permettrait de détourner un lien de connexion vers un site tiers.

### Si une clé fuite

- **Clé anon** : le risque est faible grâce à la RLS. Pour la changer quand même : **Project Settings**, puis **API Keys**, puis générez une nouvelle clé publishable ou anon et désactivez l'ancienne. Mettez ensuite à jour le secret GitHub `VITE_SUPABASE_ANON_KEY` et relancez le workflow.
- **Clé `service_role` / secret, ou mot de passe de la base** : c'est une **urgence**.
  1. Régénérez immédiatement la clé (**Project Settings**, puis **API Keys** ou **JWT Keys**) ou le mot de passe (**Project Settings**, puis **Database**, puis **Reset database password**).
  2. Supprimez le fichier du dépôt. Attention : la clé reste dans l'historique git. Une clé exposée doit toujours être considérée comme compromise, même après nettoyage de l'historique.
  3. Vérifiez les logs (**Logs**, puis **API** / **Auth**) pour repérer un accès inhabituel.
- Si **gitleaks** bloque le workflow : lisez le rapport dans l'onglet **Actions**, retirez le secret du code, régénérez-le s'il a été poussé, puis poussez à nouveau. En cas de faux positif, ajoutez une règle d'exclusion dans un fichier `.gitleaks.toml`.

---

## 8. Mise à jour v2 (social, avatars, badges, rappels push)

Contrat : `docs/DATA_V2.md`. Migration : `supabase/migrations/20261211000000_v2_social.sql` (idempotente). Edge Function : `supabase/functions/send-reminders`. À lancer depuis la racine du dépôt, CLI liée au projet (`supabase link`).

### 8.1 Base de données et auth

```bash
cd ~/Desktop/CIMA
supabase db push --dry-run     # doit lister 20261210010000 (si absente) et 20261211000000
supabase db push
supabase config push           # auth email + mot de passe, sans confirmation, 8 caractères min. (+ SMTP : voir section 9)
```

Puis créez le code de classe (étape 3.1).

### 8.2 Clés VAPID et secrets de la fonction

```bash
npx web-push generate-vapid-keys          # affiche Public Key et Private Key
CRON_SECRET=$(openssl rand -hex 32)       # secret partagé cron -> fonction
supabase secrets set \
  VAPID_PUBLIC_KEY='<Public Key>' \
  VAPID_PRIVATE_KEY='<Private Key>' \
  VAPID_SUBJECT='mailto:<votre email>' \
  CRON_SECRET="$CRON_SECRET"
echo "$CRON_SECRET"                      # à copier une seule fois dans le Vault (8.4)
```

`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont injectés automatiquement dans la fonction : ne les définissez pas.

La clé **publique** VAPID va dans l'app : secret GitHub `VITE_VAPID_PUBLIC_KEY` (Settings, Secrets and variables, Actions) et `app/.env.local` en local. La clé **privée** ne va nulle part ailleurs que dans `supabase secrets`.

### 8.3 Déployer la fonction

```bash
supabase functions deploy send-reminders
```

`verify_jwt = false` est lu dans `supabase/config.toml` : la fonction est appelée par le cron avec l'en-tête `x-cron-secret`, et refuse (401) toute requête sans ce secret.

### 8.4 Brancher le cron horaire (Vault)

La migration active `pg_cron` et `pg_net` et planifie le job `send-reminders-hourly` (`0 * * * *`). Le job lit l'URL et le secret dans le Vault ; tant qu'ils sont absents, il ne fait rien. Dans **SQL Editor** :

```sql
select vault.create_secret('https://<REF_DU_PROJET>.supabase.co/functions/v1/send-reminders', 'send_reminders_url');
select vault.create_secret('<valeur de CRON_SECRET>', 'send_reminders_secret');
```

Pour changer une valeur plus tard : `select vault.update_secret((select id from vault.secrets where name = 'send_reminders_secret'), '<nouvelle valeur>');` (et `supabase secrets set CRON_SECRET=...` avec la même valeur).

### 8.5 Vérifier

```bash
curl -i -X POST "https://<REF_DU_PROJET>.supabase.co/functions/v1/send-reminders" \
  -H "x-cron-secret: $CRON_SECRET"
# attendu : 200 {"targets":…,"sent":…,"removed":…,"failed":…} ; sans l'en-tête : 401
```

```sql
select jobname, schedule, active from cron.job;                         -- send-reminders-hourly
select status, start_time from cron.job_run_details order by start_time desc limit 5;
select status_code, created from net._http_response order by created desc limit 5;
```

Puis **Advisors**, **Security Advisor** : aucun avertissement attendu sur `get_streak`, ni table sans RLS.

Le rappel part à l'heure `reminder_hour` (heure de Paris) choisie par l'élève, seulement s'il n'a encore rien révisé ce jour-là. Les abonnements expirés (réponse 404/410 du service push) sont supprimés automatiquement.

---

## 9. Emails (mot de passe oublié)

L'app n'envoie qu'un type d'email : le lien de réinitialisation (`supabase/templates/recovery.html`, en français ; `email_change.html` est prêt si le changement d'adresse est ouvert un jour). Aucune confirmation à l'inscription (`enable_confirmations = false`).

### 9.1 Comment le lien revient dans l'app

Le client Supabase est en flux **PKCE** : le lien de l'email renvoie vers `https://maxenceeroux.github.io/Revision-CIMA/?recovery=1&code=…` (paramètres dans la *query*, pas dans le `#`, donc sans conflit avec le HashRouter). Au chargement, l'app échange le code, retire les paramètres de l'URL et affiche l'écran « Nouveau mot de passe » avant tout routage. Conséquence : le lien ne fonctionne que dans **le navigateur où la demande a été faite** (le vérificateur PKCE y est stocké) ; sinon l'écran invite à redemander un lien. Les Redirect URLs de l'étape 3 (`…/Revision-CIMA/**`) couvrent déjà `?recovery=1`.

### 9.2 SMTP personnalisé (obligatoire en production)

Le SMTP intégré de Supabase est limité à quelques emails par heure et réservé aux adresses de l'équipe du projet : il faut un fournisseur (Resend, Brevo, Postmark, SES…). `supabase/config.toml` contient la section `[auth.email.smtp]` avec `enabled = true`, mais **aucune valeur réelle** (dépôt public) : hôte, identifiant, mot de passe et expéditeur sont lus dans l'environnement par `env(...)` au moment du `supabase config push`. Seuls le port (`587`, STARTTLS) et `sender_name = "Révision CIMA"` sont écrits en clair.

L'orchestrateur pousse la config ainsi, depuis la racine du dépôt, CLI liée (`supabase link`) :

```bash
cd ~/Desktop/CIMA
export SUPABASE_SMTP_HOST='smtp.<fournisseur>'          # ex. smtp.resend.com
export SUPABASE_SMTP_USER='<identifiant SMTP>'
read -s SUPABASE_SMTP_PASS && export SUPABASE_SMTP_PASS  # collé, jamais affiché ni écrit
export SUPABASE_SMTP_ADMIN_EMAIL='no-reply@<domaine vérifié>'
supabase config push        # relisez le diff affiché (SMTP, templates, rate limit) avant de confirmer
unset SUPABASE_SMTP_HOST SUPABASE_SMTP_USER SUPABASE_SMTP_PASS SUPABASE_SMTP_ADMIN_EMAIL
```

Règles :
- ne mettez ces variables ni dans un fichier suivi par git, ni dans `app/.env*` (elles n'ont rien à faire dans le front) ; un `.env` local ignoré ou un gestionnaire de secrets convient ;
- le domaine de `SUPABASE_SMTP_ADMIN_EMAIL` doit être vérifié chez le fournisseur (SPF/DKIM), sinon les emails partent en spam ;
- `supabase config push` sans ces variables pousserait des valeurs vides : exportez-les à chaque push (ou passez `enabled = false` le temps du push si le SMTP n'est pas encore prêt) ;
- en local (`supabase start`), exportez des valeurs factices ou mettez `enabled = false` : les emails sont alors visibles dans Inbucket (port 54324).

### 9.3 Limite d'envoi

Fixez **`auth.rate_limit.email_sent = 30`** (emails par heure, pour tout le projet), déjà dans `config.toml` et appliqué par `supabase config push` ; contrôle dans **Authentication**, puis **Rate Limits**. Ce plafond n'est modifiable qu'une fois le SMTP personnalisé actif. En plus : `max_frequency = "60s"` (un email par adresse par minute) côté serveur, et un délai de 60 s sur le bouton côté app. Le message affiché est toujours neutre (« si un compte existe… ») pour ne pas révéler quelles adresses sont inscrites.

### 9.4 Vérifier

1. Sur l'app, **Mot de passe oublié ?**, saisissez votre email : message neutre, bouton bloqué 60 s.
2. L'email arrive en français, bouton indigo ; le lien ouvre « Nouveau mot de passe ».
3. Après enregistrement, vous êtes connecté et l'URL ne contient plus `code` ni `recovery`.
4. **Authentication**, puis **Logs** : aucune erreur SMTP.
