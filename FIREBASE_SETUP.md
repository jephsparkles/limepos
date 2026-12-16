# Firebase setup for Lime POS

You need: a Google account, Node 20+, and this repo. Cost: the free Spark plan is enough for development. Storage and some features need the pay-as-you-go Blaze plan, which still has a free tier.

## 1. Create the project
1. Go to https://console.firebase.google.com and click **Add project**. Name it `limepos-prod` (make a second one, `limepos-dev`, for testing).
2. Google Analytics: optional, you can switch it off.

## 2. Turn on the services
1. **Authentication** > Get started > **Sign-in method** > enable **Email/Password**. (Phone sign-in for attendants can be added later and needs Blaze.)
2. **Firestore Database** > Create database > **Production mode**. Pick a region close to Ghana, for example `europe-west1` (Belgium) or `europe-west2` (London). The region cannot be changed later.
3. **Storage** > Get started (needs Blaze). Same region as Firestore.

## 3. Get the server credentials (for the API)
1. Project settings (gear icon) > **Service accounts** > **Generate new private key**. A JSON file downloads.
2. Treat that file like a password. Never commit it or send it in chat. The repo's `.gitignore` should list `*.json` service-account files.
3. Local use: `export GOOGLE_APPLICATION_CREDENTIALS=/full/path/to/key.json`
4. Railway: add a variable `FIREBASE_SERVICE_ACCOUNT_JSON` and paste the whole file contents as the value.

## 4. Deploy the security rules
```
npm install -g firebase-tools
firebase login
cd firebase
firebase use --add            # choose your project
firebase deploy --only firestore:rules,storage
```
The rules let signed-in staff read only their own business's data. All writes go through the API, so nothing can be edited from a browser, including the payment log.

## 5. Register the web app (for sign-in in the browser)
1. Project settings > **Your apps** > **Web** (`</>`). Name it `Lime POS Web`.
2. Copy the config values (apiKey, authDomain, projectId, appId). These are safe to expose.
3. Put them in `apps/web/.env.local`:
```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_APP_ID=...
```
4. Authentication > **Settings** > **Authorized domains**: add `limepos.net`, `app.limepos.net` and your Vercel preview domain.

## 6. Create your first business owner
```
npm install
node scripts/set-claims.mjs you@example.com owner sweetmango "Your Name"
```
This creates the user (if needed) and sets two custom claims, `role` and `businessId`. The API reads those on every request. Then add staff the same way:
```
node scripts/set-claims.mjs kofi@example.com attendant sweetmango "Kofi Asante"
```
Use a unique `businessId` per client business (for example a short slug). Send each new user a password-reset link from Authentication > Users.

## 7. Run the API against Firebase
```
cd apps/api
USE_FIREBASE=1 PORT=8080 npx tsx src/server.ts
```
Production (`NODE_ENV=production`) always uses Firebase and disables the demo dev tokens.

## 8. Deploy
- **API on Railway:** deploy from your GitHub repo and keep the root directory as the repo root (the included `railway.json` sets build and start). Variables: `NODE_ENV=production`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `CORS_ORIGINS=https://app.limepos.net`.
- **Web on Vercel:** root `apps/web`, build `npm run build`, add `VITE_API_URL=https://api.limepos.net` and the four `VITE_FIREBASE_*` variables.
- **limepos.net:** point `app.` to Vercel and `api.` to Railway using DNS records at MochaHost.

## 9. Before real customers
- Create a separate `limepos-dev` project so tests never touch live data.
- Turn on Firestore daily backups (Firestore > Disaster recovery) and set a Google Cloud budget alert.
- Enable email enumeration protection and, ideally, multi-factor auth for owners and managers.
- Tell me when the project exists and I'll wire up browser sign-in (the web app still uses the demo picker) and swap the demo token for real ID tokens.
