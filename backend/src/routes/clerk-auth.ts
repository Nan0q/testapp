import { Hono } from "hono";
import { z } from "zod/v4";
import {
  createUser,
  getUserByEmail,
  getUserByProvider,
  createSession,
  type User,
} from "../db";

const clerkAuthRouter = new Hono();

// Clerk Frontend API base URL and publishable key
const CLERK_FAPI_BASE = "https://oriented-herring-80.clerk.accounts.dev";
const CLERK_PUBLISHABLE_KEY = process.env.CLERK_PUBLISHABLE_KEY || "";

// ---------- Types ----------

interface ClerkError {
  code: string;
  message: string;
  long_message?: string;
}

interface ClerkErrorResponse {
  errors: ClerkError[];
}

interface ClerkSignInResponse {
  object: string;
  id: string;
  status: string;
  identifier?: string;
  first_factor_verification?: {
    status: string;
    strategy: string;
    external_verification_redirect_url?: string | null;
  };
  created_session_id?: string | null;
}

interface ClerkClientResponse {
  object: string;
  sign_in?: ClerkSignInResponse;
  sign_up?: ClerkSignUpResponse;
  sessions?: ClerkSessionObject[];
  last_active_session_id?: string | null;
}

interface ClerkFapiEnvelope {
  response?: ClerkSignInResponse | ClerkSignUpResponse;
  client?: ClerkClientResponse;
}

interface ClerkSessionObject {
  object: string;
  id: string;
  status: string;
  user?: {
    id: string;
    email_addresses?: Array<{ email_address: string; id: string }>;
    first_name?: string | null;
    last_name?: string | null;
    image_url?: string | null;
    primary_email_address_id?: string | null;
    external_accounts?: Array<{
      provider: string;
      provider_user_id: string;
      email_address?: string;
      first_name?: string | null;
      last_name?: string | null;
      image_url?: string | null;
    }>;
  };
}

interface ClerkSignUpResponse {
  object: string;
  id: string;
  status: string;
  email_address?: string;
  first_name?: string | null;
  last_name?: string | null;
  created_session_id?: string | null;
  created_user_id?: string | null;
}

// ---------- Helpers ----------

function sanitizeUser(user: User) {
  const { password_hash, ...safeUser } = user;
  void password_hash;
  return safeUser;
}

function findOrCreateLocalUser(opts: {
  clerkUserId: string;
  email?: string | null;
  name?: string | null;
  image?: string | null;
  provider: string;
}): User {
  let user = getUserByProvider(opts.provider, opts.clerkUserId);
  if (user) return user;

  if (opts.email) {
    user = getUserByEmail(opts.email);
    if (user) return user;
  }

  user = createUser({
    email: opts.email || `${opts.clerkUserId}@clerk.oauth`,
    name: opts.name || undefined,
    image: opts.image || undefined,
    provider: opts.provider,
    provider_id: opts.clerkUserId,
  });
  return user;
}

function extractEmailFromClerkUser(
  clerkUser: ClerkSessionObject["user"],
): string | null {
  if (!clerkUser) return null;
  const primaryId = clerkUser.primary_email_address_id;
  const emailEntry = clerkUser.email_addresses?.find((e) => e.id === primaryId);
  return emailEntry?.email_address ?? clerkUser.email_addresses?.[0]?.email_address ?? null;
}

function buildName(firstName?: string | null, lastName?: string | null): string | null {
  const parts = [firstName, lastName].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : null;
}

async function clerkFapiPost(
  path: string,
  body: Record<string, string>,
  cookieHeader?: string | null,
): Promise<{ ok: boolean; status: number; data: unknown; setCookies: string[] }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Authorization: `Bearer ${CLERK_PUBLISHABLE_KEY}`,
  };
  if (cookieHeader) headers["Cookie"] = cookieHeader;
  const response = await fetch(`${CLERK_FAPI_BASE}${path}`, {
    method: "POST",
    headers,
    body: new URLSearchParams(body).toString(),
  });
  const setCookies = response.headers.getSetCookie?.() ?? [];
  const data = (await response.json()) as unknown;
  return { ok: response.ok, status: response.status, data, setCookies };
}

async function clerkFapiGet(
  path: string,
  cookieHeader?: string | null,
): Promise<{ ok: boolean; status: number; data: unknown; setCookies: string[] }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${CLERK_PUBLISHABLE_KEY}`,
  };
  if (cookieHeader) headers["Cookie"] = cookieHeader;
  const response = await fetch(`${CLERK_FAPI_BASE}${path}`, {
    method: "GET",
    headers,
  });
  const setCookies = response.headers.getSetCookie?.() ?? [];
  const data = (await response.json()) as unknown;
  return { ok: response.ok, status: response.status, data, setCookies };
}

// Store completed auth sessions for polling
const pendingClerkAuthResults = new Map<string, { token: string; timestamp: number }>();

// Cleanup old entries
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of pendingClerkAuthResults.entries()) {
    if (now - val.timestamp > 300_000) pendingClerkAuthResults.delete(key);
  }
}, 60_000);

// ---------- Validation Schemas ----------

const oauthProviderParam = z.enum(["google", "apple", "twitter"]);

const emailSignInSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

const emailSignUpSchema = z.object({
  email: z.email(),
  password: z.string().min(6),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
});

// ==========================================================
// 1. OAuth Start - serves an HTML page that drives the flow
//    entirely from the browser so cookies stay consistent
// ==========================================================

clerkAuthRouter.get("/oauth/:provider/start", async (c) => {
  const providerRaw = c.req.param("provider");
  const parsed = oauthProviderParam.safeParse(providerRaw);
  if (!parsed.success) {
    return c.json({ error: "Invalid provider. Must be google, apple, or twitter." }, 400);
  }
  const provider = parsed.data;

  const strategyMap: Record<string, string> = {
    google: "oauth_google",
    apple: "oauth_apple",
    twitter: "oauth_x",
  };
  const strategy = strategyMap[provider] ?? `oauth_${provider}`;

  // Generate a state token for polling
  const state = crypto.randomUUID();

  // Determine callback URL
  const baseUrl = new URL(c.req.url).origin;
  const callbackUrl = `${baseUrl}/api/auth/clerk/callback?state=${state}`;

  // Return an HTML page that calls Clerk FAPI from the browser
  // This ensures cookies stay in the browser context
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Signing in...</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0f0f0f;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
    }
    .container { text-align: center; padding: 40px; }
    .spinner {
      width: 40px; height: 40px;
      border: 3px solid rgba(255,255,255,0.2);
      border-top-color: #00d4aa;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin: 0 auto 20px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    p { color: rgba(255,255,255,0.7); font-size: 16px; }
    .error { color: #ef4444; margin-top: 16px; display: none; }
  </style>
</head>
<body>
  <div class="container">
    <div class="spinner"></div>
    <p>Connecting to ${provider === 'twitter' ? 'X' : provider === 'google' ? 'Google' : 'Apple'}...</p>
    <p class="error" id="error"></p>
  </div>
  <script>
    (async function() {
      try {
        const res = await fetch('${CLERK_FAPI_BASE}/v1/client/sign_ins', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': 'Bearer ${CLERK_PUBLISHABLE_KEY}'
          },
          body: new URLSearchParams({
            strategy: '${strategy}',
            redirect_url: '${callbackUrl}',
            action_complete_redirect_url: '${callbackUrl}'
          }),
          credentials: 'include'
        });

        const data = await res.json();

        if (!res.ok) {
          const errMsg = data.errors?.[0]?.long_message || data.errors?.[0]?.message || 'Failed to start sign-in';
          throw new Error(errMsg);
        }

        // Find the redirect URL in the response
        let redirectUrl = null;

        // Check response envelope
        if (data.response && data.response.first_factor_verification) {
          redirectUrl = data.response.first_factor_verification.external_verification_redirect_url;
        } else if (data.client && data.client.sign_in && data.client.sign_in.first_factor_verification) {
          redirectUrl = data.client.sign_in.first_factor_verification.external_verification_redirect_url;
        } else if (data.first_factor_verification) {
          redirectUrl = data.first_factor_verification.external_verification_redirect_url;
        }

        if (!redirectUrl) {
          throw new Error('No redirect URL received from authentication service');
        }

        // Redirect to the OAuth provider
        window.location.href = redirectUrl;
      } catch (err) {
        const errorEl = document.getElementById('error');
        errorEl.textContent = err.message || 'Something went wrong';
        errorEl.style.display = 'block';
        document.querySelector('.spinner').style.display = 'none';
      }
    })();
  </script>
</body>
</html>`;

  // Return the state to the mobile app via JSON, but also serve the HTML page
  // The mobile app will open this URL in a browser - it should get the HTML
  // But the mobile app also needs the state for polling
  // Solution: return JSON with state + url (the url being this same endpoint)

  // Check if this is a JSON request from the mobile app or a browser request
  const accept = c.req.header("accept") || "";
  if (accept.includes("application/json") || c.req.header("x-requested-with")) {
    // Mobile app is requesting - return JSON with the browser URL and state
    return c.json({
      url: `${baseUrl}/api/auth/clerk/oauth/${provider}/browser?state=${state}`,
      state
    });
  }

  // Browser is requesting - serve the HTML
  return c.html(html);
});

// Browser endpoint - serves the HTML that drives the Clerk FAPI OAuth flow
clerkAuthRouter.get("/oauth/:provider/browser", async (c) => {
  const providerRaw = c.req.param("provider");
  const parsed = oauthProviderParam.safeParse(providerRaw);
  if (!parsed.success) {
    return c.html("<html><body>Invalid provider</body></html>");
  }
  const provider = parsed.data;
  const state = c.req.query("state") || crypto.randomUUID();

  const strategyMap: Record<string, string> = {
    google: "oauth_google",
    apple: "oauth_apple",
    twitter: "oauth_x",
  };
  const strategy = strategyMap[provider] ?? `oauth_${provider}`;

  const baseUrl = new URL(c.req.url).origin;
  const callbackUrl = `${baseUrl}/api/auth/clerk/callback?state=${state}`;

  const providerLabel = provider === 'twitter' ? 'X' : provider === 'google' ? 'Google' : 'Apple';

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Signing in...</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0f0f0f;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
    }
    .container { text-align: center; padding: 40px; }
    .spinner {
      width: 40px; height: 40px;
      border: 3px solid rgba(255,255,255,0.2);
      border-top-color: #00d4aa;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin: 0 auto 20px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    p { color: rgba(255,255,255,0.7); font-size: 16px; }
    .error { color: #ef4444; margin-top: 16px; display: none; }
  </style>
</head>
<body>
  <div class="container">
    <div class="spinner"></div>
    <p>Connecting to ${providerLabel}...</p>
    <p class="error" id="error"></p>
  </div>
  <script>
    (async function() {
      try {
        const res = await fetch('${CLERK_FAPI_BASE}/v1/client/sign_ins', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': 'Bearer ${CLERK_PUBLISHABLE_KEY}'
          },
          body: new URLSearchParams({
            strategy: '${strategy}',
            redirect_url: '${callbackUrl}',
            action_complete_redirect_url: '${callbackUrl}'
          }),
          credentials: 'include'
        });

        const data = await res.json();
        console.log('Clerk FAPI response:', JSON.stringify(data));

        if (!res.ok) {
          const errMsg = data.errors?.[0]?.long_message || data.errors?.[0]?.message || 'Failed to start sign-in';
          throw new Error(errMsg);
        }

        // Find the redirect URL in the response
        let redirectUrl = null;

        if (data.response && data.response.first_factor_verification) {
          redirectUrl = data.response.first_factor_verification.external_verification_redirect_url;
        } else if (data.client && data.client.sign_in && data.client.sign_in.first_factor_verification) {
          redirectUrl = data.client.sign_in.first_factor_verification.external_verification_redirect_url;
        } else if (data.first_factor_verification) {
          redirectUrl = data.first_factor_verification.external_verification_redirect_url;
        }

        if (!redirectUrl) {
          console.error('Full Clerk response:', JSON.stringify(data, null, 2));
          throw new Error('No redirect URL received. The provider may not be configured in Clerk.');
        }

        window.location.href = redirectUrl;
      } catch (err) {
        const errorEl = document.getElementById('error');
        errorEl.textContent = err.message || 'Something went wrong';
        errorEl.style.display = 'block';
        document.querySelector('.spinner').style.display = 'none';
      }
    })();
  </script>
</body>
</html>`;

  return c.html(html);
});

// ==========================================================
// 2. OAuth Callback - Clerk redirects here after OAuth
// ==========================================================

clerkAuthRouter.get("/callback", async (c) => {
  try {
    const url = new URL(c.req.url);
    const allParams = Object.fromEntries(url.searchParams.entries());
    const state = allParams["state"] || "";

    console.log("Clerk OAuth callback received. Params:", JSON.stringify(allParams));

    // After OAuth, Clerk redirects back here.
    // The browser has Clerk's cookies, so we need to use JavaScript in the browser
    // to fetch the Clerk client and get the user info.

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Completing sign-in...</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0f0f0f;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
    }
    .container { text-align: center; padding: 40px; max-width: 400px; }
    .spinner {
      width: 40px; height: 40px;
      border: 3px solid rgba(255,255,255,0.2);
      border-top-color: #00d4aa;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin: 0 auto 20px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .success { display: none; }
    .checkmark {
      width: 80px; height: 80px;
      background: #22c55e; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      margin: 0 auto 24px;
    }
    .checkmark svg { width: 40px; height: 40px; }
    h1 { font-size: 24px; margin-bottom: 12px; }
    p { color: rgba(255,255,255,0.7); font-size: 16px; line-height: 1.5; }
    .error { color: #ef4444; margin-top: 16px; display: none; }
    .instruction { margin-top: 24px; padding: 16px; background: rgba(255,255,255,0.1); border-radius: 12px; }
    .instruction p { font-size: 14px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="loading">
      <div class="spinner"></div>
      <p>Completing sign-in...</p>
    </div>
    <div class="success">
      <div class="checkmark">
        <svg fill="none" stroke="white" stroke-width="3" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"></path>
        </svg>
      </div>
      <h1>Sign In Successful!</h1>
      <p>You can now close this window and return to the app.</p>
    </div>
    <p class="error" id="error"></p>
  </div>
  <script>
    (async function() {
      const state = '${state}';
      const baseUrl = window.location.origin;

      try {
        // Fetch the Clerk client to get the authenticated session
        // The browser has the Clerk cookies from the OAuth flow
        const clientRes = await fetch('${CLERK_FAPI_BASE}/v1/client', {
          headers: {
            'Authorization': 'Bearer ${CLERK_PUBLISHABLE_KEY}'
          },
          credentials: 'include'
        });

        const clientData = await clientRes.json();
        console.log('Clerk client response:', JSON.stringify(clientData));

        if (!clientRes.ok) {
          throw new Error('Failed to get session from Clerk');
        }

        // Extract the client object (may be wrapped in envelope or direct)
        const client = clientData.client || clientData.response || clientData;
        const sessions = client.sessions || [];
        const activeSessionId = client.last_active_session_id;

        // Find active session
        let activeSession = sessions.find(s => s.id === activeSessionId) || sessions[0];

        if (!activeSession || !activeSession.user) {
          // Try to check if sign_in status is complete and get the session from there
          const signIn = client.sign_in;
          if (signIn && signIn.status === 'complete' && signIn.created_session_id) {
            activeSession = sessions.find(s => s.id === signIn.created_session_id);
          }

          if (!activeSession || !activeSession.user) {
            throw new Error('No active session found. Authentication may not have completed.');
          }
        }

        const user = activeSession.user;
        const emailAddresses = user.email_addresses || [];
        const primaryEmailId = user.primary_email_address_id;
        const primaryEmail = emailAddresses.find(e => e.id === primaryEmailId) || emailAddresses[0];
        const email = primaryEmail?.email_address || null;

        const extAccount = (user.external_accounts || [])[0];
        const provider = extAccount?.provider ? extAccount.provider.replace('oauth_', '') : 'clerk';

        const firstName = extAccount?.first_name || user.first_name || '';
        const lastName = extAccount?.last_name || user.last_name || '';
        const name = [firstName, lastName].filter(Boolean).join(' ') || null;
        const image = extAccount?.image_url || user.image_url || null;

        // Send user info to our backend to create a local session
        const completeRes = await fetch(baseUrl + '/api/auth/clerk/complete-oauth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            state: state,
            clerkUserId: user.id,
            email: email,
            name: name,
            image: image,
            provider: provider
          })
        });

        const completeData = await completeRes.json();

        if (!completeRes.ok) {
          throw new Error(completeData.error || 'Failed to complete sign-in');
        }

        // Show success
        document.querySelector('.loading').style.display = 'none';
        document.querySelector('.success').style.display = 'block';

      } catch (err) {
        console.error('OAuth completion error:', err);
        const errorEl = document.getElementById('error');
        errorEl.textContent = err.message || 'Something went wrong';
        errorEl.style.display = 'block';
        document.querySelector('.spinner').style.display = 'none';
      }
    })();
  </script>
</body>
</html>`;

    return c.html(html);
  } catch (error) {
    console.error("Clerk OAuth callback error:", error);
    return c.html(`<html><body style="background:#0f0f0f;color:white;display:flex;align-items:center;justify-content:center;min-height:100vh;font-family:system-ui"><p>An error occurred. Please close this window and try again.</p></body></html>`);
  }
});

// ==========================================================
// 3. Complete OAuth - called from callback page JS
// ==========================================================

const completeOauthSchema = z.object({
  state: z.string(),
  clerkUserId: z.string(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  image: z.string().nullable(),
  provider: z.string(),
});

clerkAuthRouter.post("/complete-oauth", async (c) => {
  try {
    const body = await c.req.json();
    const parsed = completeOauthSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid input", details: parsed.error.issues }, 400);
    }

    const { state, clerkUserId, email, name, image, provider } = parsed.data;

    const localUser = findOrCreateLocalUser({
      clerkUserId,
      email,
      name,
      image,
      provider: `clerk_${provider}`,
    });

    const session = createSession(localUser.id);

    // Store the token for the mobile app to poll
    pendingClerkAuthResults.set(state, {
      token: session.token,
      timestamp: Date.now(),
    });

    console.log(`Clerk OAuth complete: user=${localUser.id}, provider=clerk_${provider}, state=${state}`);

    return c.json({
      success: true,
      user: sanitizeUser(localUser),
      token: session.token,
    });
  } catch (error) {
    console.error("Complete OAuth error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// ==========================================================
// 4. Poll for auth result
// ==========================================================

clerkAuthRouter.get("/oauth/poll/:state", async (c) => {
  const state = c.req.param("state");
  const result = pendingClerkAuthResults.get(state);

  if (result) {
    pendingClerkAuthResults.delete(state);
    return c.json({ success: true, token: result.token });
  }

  return c.json({ success: false, pending: true });
});

// ==========================================================
// 5. Email/Password Sign In
// ==========================================================

clerkAuthRouter.post("/email/signin", async (c) => {
  try {
    const body = await c.req.json();
    const parsed = emailSignInSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid input", details: parsed.error.issues }, 400);
    }

    const { email, password } = parsed.data;

    // Step 1: Create sign-in with identifier
    const identifyResult = await clerkFapiPost("/v1/client/sign_ins", {
      identifier: email,
    });

    if (!identifyResult.ok) {
      const errData = identifyResult.data as ClerkErrorResponse;
      const msg = errData?.errors?.[0]?.long_message || errData?.errors?.[0]?.message || "Sign-in failed";
      return c.json({ error: msg }, 401);
    }

    const identifyEnvelope = identifyResult.data as ClerkFapiEnvelope;
    const signIn =
      (identifyEnvelope.response as ClerkSignInResponse) ??
      identifyEnvelope.client?.sign_in ??
      (identifyResult.data as unknown as ClerkSignInResponse);
    const signInId = signIn?.id;

    if (!signInId) {
      console.error("Clerk email sign-in: no sign-in ID:", JSON.stringify(identifyResult.data));
      return c.json({ error: "Failed to initiate sign-in" }, 500);
    }

    const cookies = identifyResult.setCookies.join("; ");

    // Step 2: Attempt first factor with password
    const verifyResult = await clerkFapiPost(
      `/v1/client/sign_ins/${signInId}/attempt_first_factor`,
      { strategy: "password", password },
      cookies,
    );

    if (!verifyResult.ok) {
      const errData = verifyResult.data as ClerkErrorResponse;
      const msg = errData?.errors?.[0]?.long_message || errData?.errors?.[0]?.message || "Invalid email or password";
      return c.json({ error: msg }, 401);
    }

    const verifyEnvelope = verifyResult.data as ClerkFapiEnvelope;
    const verifiedSignIn =
      (verifyEnvelope.response as ClerkSignInResponse) ??
      verifyEnvelope.client?.sign_in ??
      (verifyResult.data as unknown as ClerkSignInResponse);
    const allCookies = [...identifyResult.setCookies, ...verifyResult.setCookies].join("; ");

    if (verifiedSignIn?.status !== "complete") {
      return c.json(
        { error: "Sign-in requires additional verification", status: verifiedSignIn?.status },
        403,
      );
    }

    // Try to get user info from verify response
    let activeSession: ClerkSessionObject | undefined;
    const verifyClient = verifyEnvelope.client;
    if (verifyClient?.sessions?.length) {
      activeSession =
        verifyClient.sessions.find((s) => s.id === verifyClient.last_active_session_id) ??
        verifyClient.sessions[0];
    }

    if (!activeSession?.user) {
      const clientResult = await clerkFapiGet("/v1/client", allCookies);
      if (clientResult.ok) {
        const getClientEnvelope = clientResult.data as ClerkFapiEnvelope;
        const clientData = getClientEnvelope.client ?? (clientResult.data as unknown as ClerkClientResponse);
        activeSession =
          clientData?.sessions?.find((s) => s.id === clientData?.last_active_session_id) ??
          clientData?.sessions?.[0];
      }
    }

    if (!activeSession?.user) {
      const localUser = findOrCreateLocalUser({
        clerkUserId: email,
        email,
        name: null,
        image: null,
        provider: "clerk_email",
      });
      const session = createSession(localUser.id);
      return c.json({ user: sanitizeUser(localUser), token: session.token, expiresAt: session.expires_at });
    }

    const clerkUser = activeSession.user;
    const localUser = findOrCreateLocalUser({
      clerkUserId: clerkUser.id,
      email: extractEmailFromClerkUser(clerkUser) ?? email,
      name: buildName(clerkUser.first_name, clerkUser.last_name),
      image: clerkUser.image_url,
      provider: "clerk_email",
    });

    const session = createSession(localUser.id);
    return c.json({ user: sanitizeUser(localUser), token: session.token, expiresAt: session.expires_at });
  } catch (error) {
    console.error("Clerk email sign-in error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// ==========================================================
// 6. Email/Password Sign Up
// ==========================================================

clerkAuthRouter.post("/email/signup", async (c) => {
  try {
    const body = await c.req.json();
    const parsed = emailSignUpSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid input", details: parsed.error.issues }, 400);
    }

    const { email, password, firstName, lastName } = parsed.data;

    const signUpBody: Record<string, string> = { email_address: email, password };
    if (firstName) signUpBody["first_name"] = firstName;
    if (lastName) signUpBody["last_name"] = lastName;

    const result = await clerkFapiPost("/v1/client/sign_ups", signUpBody);

    if (!result.ok) {
      const errData = result.data as ClerkErrorResponse;
      const msg = errData?.errors?.[0]?.long_message || errData?.errors?.[0]?.message || "Sign-up failed";
      const code = errData?.errors?.[0]?.code;
      if (code === "form_identifier_exists") {
        return c.json({ error: "Email already registered" }, 409);
      }
      return c.json({ error: msg }, result.status as 400);
    }

    const signUpEnvelope = result.data as ClerkFapiEnvelope;
    const signUp =
      (signUpEnvelope.response as ClerkSignUpResponse) ??
      signUpEnvelope.client?.sign_up ??
      (result.data as unknown as ClerkSignUpResponse);

    if (signUp?.status === "complete") {
      const allCookies = result.setCookies.join("; ");
      let clerkUserId = signUp.created_user_id ?? email;
      let clerkEmail: string | null = signUp.email_address ?? email;
      let clerkName = buildName(signUp.first_name, signUp.last_name);
      let clerkImage: string | null = null;

      let activeSession: ClerkSessionObject | undefined;
      if (signUpEnvelope.client?.sessions?.length) {
        activeSession =
          signUpEnvelope.client.sessions.find((s) => s.id === signUpEnvelope.client!.last_active_session_id) ??
          signUpEnvelope.client.sessions[0];
      }

      if (!activeSession?.user) {
        const clientResult = await clerkFapiGet("/v1/client", allCookies);
        if (clientResult.ok) {
          const getClientEnvelope = clientResult.data as ClerkFapiEnvelope;
          const clientData = getClientEnvelope.client ?? (clientResult.data as unknown as ClerkClientResponse);
          activeSession =
            clientData?.sessions?.find((s) => s.id === clientData?.last_active_session_id) ??
            clientData?.sessions?.[0];
        }
      }

      if (activeSession?.user) {
        clerkUserId = activeSession.user.id;
        clerkEmail = extractEmailFromClerkUser(activeSession.user) ?? clerkEmail;
        clerkName = buildName(activeSession.user.first_name, activeSession.user.last_name) ?? clerkName;
        clerkImage = activeSession.user.image_url ?? null;
      }

      const localUser = findOrCreateLocalUser({
        clerkUserId,
        email: clerkEmail,
        name: clerkName,
        image: clerkImage,
        provider: "clerk_email",
      });

      const session = createSession(localUser.id);
      return c.json({ user: sanitizeUser(localUser), token: session.token, expiresAt: session.expires_at });
    }

    return c.json({
      status: signUp?.status ?? "unknown",
      message:
        signUp?.status === "missing_requirements"
          ? "Email verification required. Check your email for a verification link."
          : "Sign-up started but requires additional steps.",
      signUpId: signUp?.id,
    });
  } catch (error) {
    console.error("Clerk email sign-up error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

export { clerkAuthRouter };
