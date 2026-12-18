# Authentication setup: BetterAuth + Google OAuth

How to configure sign-in for KrishiHaat, locally and in production. Architecture and security reasoning: [ARCHITECTURE.md §5](ARCHITECTURE.md#5-authentication-and-authorization).

## 1. The URLs (derived from the config, not invented)

BetterAuth is configured with `baseURL = BETTER_AUTH_URL` and `basePath = "/api/auth"` (`src/lib/auth.ts`). The Google provider's callback is `${baseURL}${basePath}/callback/google`. `BETTER_AUTH_URL` is the **client's** public origin, because the browser reaches auth only through the client's `/api/auth/*` rewrite.

| | Local | Production |
|---|---|---|
| `BETTER_AUTH_URL` (server env) | `http://localhost:3000` | `https://<client-domain>` |
| `CLIENT_URL` (server env, CORS + trusted origins) | `http://localhost:3000` | `https://<client-domain>` |
| Google **Authorized JavaScript origin** | `http://localhost:3000` | `https://<client-domain>` |
| Google **Authorized redirect URI** | `http://localhost:3000/api/auth/callback/google` | `https://<client-domain>/api/auth/callback/google` |

The local redirect URI was confirmed from the real authorization URL the server generates (test in Segment 4). `<client-domain>` is the client's Vercel domain, known after the first client deploy (e.g. `krishihaat.vercel.app`, or a custom domain). Use the exact origin, with no trailing slash and no path.

> The **server's** own URL (`localhost:5000` or the server's Vercel domain) never goes into Google. Google only talks to the client origin, which forwards to the server.

## 2. Google Cloud Console, step by step

1. **Open** <https://console.cloud.google.com/> and sign in with the Google account that should own the app.
2. **Project:** in the project picker (top bar), choose **New project**, name it `KrishiHaat`, then **Create** and select it. (Or select an existing project.)
3. **OAuth consent screen:** menu → **APIs & Services → OAuth consent screen** (this opens **Google Auth Platform**). Click **Get started**.
   - **App information:** App name `KrishiHaat`; User support email = your email.
4. **Audience:** choose **External** (any Google account can sign in). Internal is only for Google Workspace organisations.
   - **Contact information:** your email. Agree to the policy, then **Create**.
5. **Branding and authorized domains:** Google Auth Platform → **Branding**.
   - Optional: logo, home page `https://<client-domain>`, privacy policy and terms links.
   - **Authorized domains:** add the production client's domain once you have one. Note that `vercel.app` is on the Public Suffix List, so Google may refuse it as an authorized domain. In that case leave it empty: with only basic scopes and the app in **Testing**, sign-in still works. A custom domain removes this limit. `localhost` never needs to be added.
6. **Create the OAuth client:** Google Auth Platform → **Clients → Create client**.
7. **Application type:** **Web application**. Name: `KrishiHaat Web`.
8. **Authorized JavaScript origins:** add `http://localhost:3000` (and later `https://<client-domain>`).
9. **Authorized redirect URIs:** add `http://localhost:3000/api/auth/callback/google` (and later `https://<client-domain>/api/auth/callback/google`). Click **Create**.
10. **Copy the Client ID and Client secret** from the dialog. The secret is shown in full only once (you can add a new secret later under the client).
11. **Put them in the server env only:**
    - local: `krishihaat_server/.env`, as `GOOGLE_CLIENT_ID=…` and `GOOGLE_CLIENT_SECRET=…`
    - production: the server's Vercel project → Settings → Environment Variables, with the same names.
    - **Never** in the client repo or any `NEXT_PUBLIC_*` variable.
12. **Data access (scopes):** Google Auth Platform → **Data Access**. BetterAuth asks only for `openid`, `email`, `profile`. These are non-sensitive scopes, so **no Google verification review is needed**.

### Testing vs. production publishing status
- New apps start in **Testing**. Only accounts listed under **Audience → Test users** (max 100) can sign in; others see "Access blocked". Add your own account and the examiner's account, or:
- Click **Publish app** (Audience page) to allow any Google account. With only basic scopes this takes effect immediately without review. Users might see the app name without a verified badge, which is fine for this project.

Changes to origins and redirect URIs can take a few minutes to apply. `redirect_uri_mismatch` means the URI in step 9 doesn't match the table in §1 character for character.

## 3. Testing

**Local**
1. Server `.env`: `BETTER_AUTH_URL=http://localhost:3000`, Google ID and secret set. Then `npm run dev` (port 5000).
2. Client `.env.local`: `NEXT_PUBLIC_APP_URL=http://localhost:3000`, `NEXT_PUBLIC_API_URL=http://localhost:5000`, `API_URL=http://localhost:5000`. Then `npm run dev` (port 3000).
3. Open `http://localhost:3000/login` → **Continue with Google** → choose an account → you land on `/dashboard/user`. The account gets role **user** (buyer). Admins can change it later.
4. Reload the dashboard: you stay logged in. Log out from the avatar menu.

**Production** (Segment 19)
1. Add the production origin and redirect URI to the Google client (steps 8–9).
2. Server env on Vercel: `BETTER_AUTH_URL` and `CLIENT_URL` = `https://<client-domain>`, plus the Google keys. Client env: `API_URL` and `NEXT_PUBLIC_API_URL` = the server's URL, `NEXT_PUBLIC_APP_URL` = `https://<client-domain>`.
3. Repeat the local test on the live client domain.

## 4. Creating the admin account
Public registration and Google sign-in can never produce an admin (the create hook forces `user`/`operator`). To create one:
1. Register the account normally on the site (any role).
2. With the target database's `MONGODB_URI` in the server `.env`, run `npm run admin:promote -- <email>`.
3. The account's next API request and next dashboard load use the admin role (roles are read from the DB). `--demote` turns it back into a buyer.

No password or credential is created or stored by the script. No extra environment variables are needed for authorization: it uses `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` (JWT keys, issuer and audience) and `MONGODB_URI` (roles).

## 5. Other auth environment variables (server)
| Variable | Notes |
|---|---|
| `BETTER_AUTH_SECRET` | ≥ 32 random characters (`openssl rand -base64 32`). Signs cookies and encrypts the JWT private key. Changing it logs everyone out. Use a different value in production |
| `BETTER_AUTH_URL` | See §1 |
| `CLIENT_URL` | Comma-separated list allowed (local + production) |
