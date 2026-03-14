import { Hono } from "hono";
import { z } from "zod/v4";
import {
  createUser,
  getUserByEmail,
  getUserByProvider,
  getUserById,
  createSession,
  getSessionByToken,
  deleteSession,
  updateUser,
  updateUserWallet,
  updateUserOnboarding,
  resetUserWallet,
  generateXboxUsername,
  getUserByUsername,
  type User,
} from "../db";
import { Keypair } from "@solana/web3.js";
import * as bip39 from "bip39";
import { derivePath } from "ed25519-hd-key";

const authRouter = new Hono();

// OAuth credentials from environment
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const TWITTER_CLIENT_ID = process.env.TWITTER_CLIENT_ID;
const TWITTER_CLIENT_SECRET = process.env.TWITTER_CLIENT_SECRET;

// Public backend URL for OAuth callbacks (Vibecode proxy URL)
const PUBLIC_BACKEND_URL = process.env.BACKEND_URL || process.env.EXPO_PUBLIC_VIBECODE_BACKEND_URL || 'http://localhost:3000';

function getPublicBaseUrl(c: { req: { header: (name: string) => string | undefined; url: string } }): string {
  // Use the public backend URL from env (set by Vibecode)
  if (PUBLIC_BACKEND_URL && PUBLIC_BACKEND_URL !== 'http://localhost:3000') {
    return PUBLIC_BACKEND_URL.replace(/\/$/, '');
  }
  // Fallback: check forwarded headers
  const forwardedHost = c.req.header('x-forwarded-host');
  const forwardedProto = c.req.header('x-forwarded-proto') || 'https';
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  // Last resort: use request URL origin
  return new URL(c.req.url).origin;
}

// Validation schemas
const signUpSchema = z.object({
  email: z.email(),
  password: z.string().min(6),
  name: z.string().optional(),
});

const signInSchema = z.object({
  email: z.email(),
  password: z.string(),
});

const oauthSchema = z.object({
  provider: z.enum(["google", "apple", "twitter"]),
  token: z.string(),
  email: z.string().nullish(),
  name: z.string().nullish(),
  providerId: z.string(),
});

// Helper to hash password
async function hashPassword(password: string): Promise<string> {
  return await Bun.password.hash(password);
}

// Helper to verify password
async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return await Bun.password.verify(password, hash);
}

// Helper to sanitize user for response (remove password_hash)
function sanitizeUser(user: User) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password_hash, wallet_secret_key, ...safeUser } = user;
  return safeUser;
}

// Sign up with email/password
authRouter.post("/signup", async (c) => {
  try {
    const body = await c.req.json();
    const result = signUpSchema.safeParse(body);

    if (!result.success) {
      return c.json({ error: "Invalid input", details: result.error.issues }, 400);
    }

    const { email, password, name } = result.data;

    // Check if user already exists
    const existingUser = getUserByEmail(email);
    if (existingUser) {
      return c.json({ error: "Email already registered" }, 409);
    }

    // Hash password and create user
    const passwordHash = await hashPassword(password);
    const user = createUser({
      email,
      password_hash: passwordHash,
      name,
      provider: "email",
    });

    // Create session
    const session = createSession(user.id);

    return c.json({
      user: sanitizeUser(user),
      token: session.token,
      expiresAt: session.expires_at,
    });
  } catch (error) {
    console.error("Signup error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// Sign in with email/password
authRouter.post("/signin", async (c) => {
  try {
    const body = await c.req.json();
    const result = signInSchema.safeParse(body);

    if (!result.success) {
      return c.json({ error: "Invalid input", details: result.error.issues }, 400);
    }

    const { email, password } = result.data;

    // Find user
    const user = getUserByEmail(email);
    if (!user || !user.password_hash) {
      return c.json({ error: "Invalid email or password" }, 401);
    }

    // Verify password
    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
      return c.json({ error: "Invalid email or password" }, 401);
    }

    // Create session
    const session = createSession(user.id);

    return c.json({
      user: sanitizeUser(user),
      token: session.token,
      expiresAt: session.expires_at,
    });
  } catch (error) {
    console.error("Signin error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// OAuth sign in (for social providers)
// Note: In production, you would verify the OAuth token with the provider
authRouter.post("/oauth", async (c) => {
  try {
    const body = await c.req.json();
    const result = oauthSchema.safeParse(body);

    if (!result.success) {
      return c.json({ error: "Invalid input", details: result.error.issues }, 400);
    }

    const { provider, providerId, email, name } = result.data;

    // Check if user exists with this provider
    let user = getUserByProvider(provider, providerId);

    if (!user) {
      // Check if user exists with this email
      if (email) {
        user = getUserByEmail(email);
        if (user) {
          // User exists with email but different provider - could link accounts
          // For now, just use existing account
        }
      }

      // Create new user if doesn't exist
      if (!user) {
        user = createUser({
          email: email || `${providerId}@${provider}.oauth`,
          name: name ?? undefined,
          provider,
          provider_id: providerId,
        });
      }
    }

    // Ensure wallet for user
    const walletResult = await ensureWalletForUser(user.id, false);

    // Re-fetch user to get updated wallet data
    const freshUser = getUserById(user.id) || user;

    // Create session
    const session = createSession(freshUser.id);

    return c.json({
      user: sanitizeUser(freshUser),
      token: session.token,
      expiresAt: session.expires_at,
    });
  } catch (error) {
    console.error("OAuth error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// Get current user (verify session)
authRouter.get("/me", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7);
    const session = getSessionByToken(token);

    if (!session) {
      return c.json({ error: "Invalid or expired session" }, 401);
    }

    // Auto-generate username for existing users who don't have one
    let user = session.user;
    if (!user.username) {
      const newUsername = generateXboxUsername();
      const updated = updateUser(user.id, { username: newUsername });
      if (updated) user = updated;
    }

    return c.json({
      user: sanitizeUser(user),
      expiresAt: session.expires_at,
    });
  } catch (error) {
    console.error("Get me error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// Update current user (username, etc.)
const updateMeSchema = z.object({
  username: z.string().min(3).max(30).optional(),
});

authRouter.patch("/me", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7);
    const session = getSessionByToken(token);

    if (!session) {
      return c.json({ error: "Invalid or expired session" }, 401);
    }

    const body = await c.req.json();
    const result = updateMeSchema.safeParse(body);

    if (!result.success) {
      return c.json({ error: "Invalid input", details: result.error.issues }, 400);
    }

    if (result.data.username) {
      const existingUser = getUserByUsername(result.data.username);
      if (existingUser && existingUser.id !== session.user.id) {
        return c.json({ error: "Username already taken" }, 400);
      }
    }

    const updatedUser = updateUser(session.user.id, result.data);

    if (!updatedUser) {
      return c.json({ error: "Failed to update user" }, 500);
    }

    return c.json({
      user: sanitizeUser(updatedUser),
    });
  } catch (error) {
    console.error("Update me error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// Sign out
authRouter.post("/signout", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      deleteSession(token);
    }

    return c.json({ success: true });
  } catch (error) {
    console.error("Signout error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

// ===========================================
// OAuth Callback Endpoints (for web-based OAuth)
// ===========================================

// Store PKCE verifiers temporarily (in production, use Redis or DB)
const pkceVerifiers = new Map<string, { verifier: string; timestamp: number }>();

// Store completed auth sessions for polling
const pendingAuthResults = new Map<string, { token: string; timestamp: number }>();

// Clean up old verifiers periodically
setInterval(() => {
  const now = Date.now();
  for (const [state, data] of pkceVerifiers.entries()) {
    if (now - data.timestamp > 600000) { // 10 minutes
      pkceVerifiers.delete(state);
    }
  }
  for (const [state, data] of pendingAuthResults.entries()) {
    if (now - data.timestamp > 300000) { // 5 minutes
      pendingAuthResults.delete(state);
    }
  }
}, 60000);

// Debug endpoint to check OAuth configuration
authRouter.get("/oauth/debug", async (c) => {
  const baseUrl = getPublicBaseUrl(c);
  return c.json({
    publicBaseUrl: baseUrl,
    googleCallbackUrl: `${baseUrl}/api/auth/callback/google`,
    twitterCallbackUrl: `${baseUrl}/api/auth/callback/twitter`,
    hasGoogleClientId: !!GOOGLE_CLIENT_ID,
    hasGoogleClientSecret: !!GOOGLE_CLIENT_SECRET,
    hasTwitterClientId: !!TWITTER_CLIENT_ID,
    hasTwitterClientSecret: !!TWITTER_CLIENT_SECRET,
  });
});

// Poll for auth result
authRouter.get("/oauth/poll/:state", async (c) => {
  const state = c.req.param("state");
  const result = pendingAuthResults.get(state);

  if (result) {
    pendingAuthResults.delete(state);
    return c.json({ success: true, token: result.token });
  }

  return c.json({ success: false, pending: true });
});

// Helper to generate success HTML page
function generateSuccessHtml(token: string, provider: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sign In Successful</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .container {
      background: rgba(255, 255, 255, 0.1);
      backdrop-filter: blur(10px);
      border-radius: 20px;
      padding: 40px;
      text-align: center;
      max-width: 400px;
      width: 100%;
    }
    .checkmark {
      width: 80px;
      height: 80px;
      background: #22c55e;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 24px;
    }
    .checkmark svg { width: 40px; height: 40px; }
    h1 { color: #fff; font-size: 24px; margin-bottom: 12px; }
    p { color: rgba(255,255,255,0.7); font-size: 16px; line-height: 1.5; }
    .instruction { margin-top: 24px; padding: 16px; background: rgba(255,255,255,0.1); border-radius: 12px; }
    .instruction p { font-size: 14px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="checkmark">
      <svg fill="none" stroke="white" stroke-width="3" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"></path>
      </svg>
    </div>
    <h1>Sign In Successful!</h1>
    <p>You've signed in with ${provider}.</p>
    <div class="instruction">
      <p>You can now close this window and return to the app.</p>
    </div>
  </div>
  <script>
    // Try to open the app via deep link
    window.location.href = 'vibecode://auth?token=${token}&success=true';
  </script>
</body>
</html>`;
}

function generateErrorHtml(error: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sign In Failed</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .container {
      background: rgba(255, 255, 255, 0.1);
      backdrop-filter: blur(10px);
      border-radius: 20px;
      padding: 40px;
      text-align: center;
      max-width: 400px;
      width: 100%;
    }
    .error-icon {
      width: 80px;
      height: 80px;
      background: #ef4444;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 24px;
    }
    .error-icon svg { width: 40px; height: 40px; }
    h1 { color: #fff; font-size: 24px; margin-bottom: 12px; }
    p { color: rgba(255,255,255,0.7); font-size: 16px; line-height: 1.5; }
    .error-detail { margin-top: 16px; padding: 12px; background: rgba(239,68,68,0.2); border-radius: 8px; }
    .error-detail code { color: #fca5a5; font-size: 12px; word-break: break-all; }
  </style>
</head>
<body>
  <div class="container">
    <div class="error-icon">
      <svg fill="none" stroke="white" stroke-width="3" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path>
      </svg>
    </div>
    <h1>Sign In Failed</h1>
    <p>Something went wrong during authentication.</p>
    <div class="error-detail">
      <code>${error}</code>
    </div>
  </div>
</body>
</html>`;
}

// OAuth code exchange endpoint (for mobile app PKCE flow)
const oauthExchangeSchema = z.object({
  provider: z.enum(["google", "twitter"]),
  code: z.string(),
  code_verifier: z.string(),
  redirect_uri: z.string(),
});

authRouter.post("/oauth/exchange", async (c) => {
  try {
    const body = await c.req.json();
    const result = oauthExchangeSchema.safeParse(body);

    if (!result.success) {
      console.log("[OAuth Exchange] Validation failed:", result.error.issues);
      return c.json({ error: "Invalid input", details: result.error.issues }, 400);
    }

    const { provider, code, code_verifier, redirect_uri } = result.data;
    console.log(`[OAuth Exchange] Provider: ${provider}, redirect_uri: ${redirect_uri}`);

    let accessToken: string;

    if (provider === "google") {
      // Exchange code for tokens with Google
      console.log("[OAuth Exchange] Exchanging code with Google token endpoint");
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: GOOGLE_CLIENT_ID || "",
          client_secret: GOOGLE_CLIENT_SECRET || "",
          code,
          code_verifier,
          grant_type: "authorization_code",
          redirect_uri,
        }),
      });

      const tokenData = (await tokenResponse.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResponse.ok || !tokenData.access_token) {
        console.log("[OAuth Exchange] Google token exchange failed:", tokenData);
        return c.json(
          {
            error: `Google token exchange failed: ${tokenData.error_description || tokenData.error || "Unknown error"}`,
          },
          400
        );
      }

      accessToken = tokenData.access_token;
      console.log("[OAuth Exchange] Google token exchange successful");

      // Fetch user info from Google
      const userInfoResponse = await fetch("https://www.googleapis.com/userinfo/v2/me", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const userInfo = (await userInfoResponse.json()) as {
        id: string;
        email?: string;
        name?: string;
      };

      if (!userInfo.id) {
        console.log("[OAuth Exchange] Failed to fetch Google user info");
        return c.json({ error: "Failed to fetch user info from Google" }, 400);
      }

      console.log(`[OAuth Exchange] Google user: id=${userInfo.id}, email=${userInfo.email}`);

      // Create or find user
      let user = getUserByProvider("google", userInfo.id);
      if (!user && userInfo.email) {
        user = getUserByEmail(userInfo.email);
      }
      if (!user) {
        user = createUser({
          email: userInfo.email || `${userInfo.id}@google.oauth`,
          name: userInfo.name,
          provider: "google",
          provider_id: userInfo.id,
        });
        console.log(`[OAuth Exchange] Created new Google user: ${user.id}`);
      } else {
        console.log(`[OAuth Exchange] Found existing user: ${user.id}`);
      }

      // Ensure wallet for user
    const walletResult = await ensureWalletForUser(user.id, false);

    console.log(`[OAuth Exchange] Wallet ensured for user ${user.id}`);

    // Create session
    const session = createSession(user.id);
    console.log(`[OAuth Exchange] Session created for user ${user.id}`);

    return c.json({
      user: sanitizeUser(user),
      token: session.token,
      expiresAt: session.expires_at,
    });
    } else if (provider === "twitter") {
      // Exchange code for tokens with Twitter (requires Basic auth)
      console.log("[OAuth Exchange] Exchanging code with Twitter token endpoint");
      const basicAuth = Buffer.from(`${TWITTER_CLIENT_ID}:${TWITTER_CLIENT_SECRET}`).toString("base64");

      const tokenResponse = await fetch("https://api.twitter.com/2/oauth2/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Basic ${basicAuth}`,
        },
        body: new URLSearchParams({
          code,
          grant_type: "authorization_code",
          redirect_uri,
          code_verifier,
        }),
      });

      const tokenData = (await tokenResponse.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResponse.ok || !tokenData.access_token) {
        console.log("[OAuth Exchange] Twitter token exchange failed:", tokenData);
        return c.json(
          {
            error: `Twitter token exchange failed: ${tokenData.error_description || tokenData.error || "Unknown error"}`,
          },
          400
        );
      }

      accessToken = tokenData.access_token;
      console.log("[OAuth Exchange] Twitter token exchange successful");

      // Fetch user info from Twitter
      const userInfoResponse = await fetch("https://api.twitter.com/2/users/me?user.fields=profile_image_url", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const userData = (await userInfoResponse.json()) as {
        data?: { id: string; name?: string; username?: string };
      };
      const twitterUser = userData.data;

      if (!twitterUser) {
        console.log("[OAuth Exchange] Failed to fetch Twitter user info");
        return c.json({ error: "Failed to fetch user info from Twitter" }, 400);
      }

      console.log(`[OAuth Exchange] Twitter user: id=${twitterUser.id}, username=${twitterUser.username}`);

      // Create or find user
      let user = getUserByProvider("twitter", twitterUser.id);
      if (!user) {
        user = createUser({
          email: `${twitterUser.id}@twitter.oauth`,
          name: twitterUser.name || twitterUser.username,
          provider: "twitter",
          provider_id: twitterUser.id,
        });
        console.log(`[OAuth Exchange] Created new Twitter user: ${user.id}`);
      } else {
        console.log(`[OAuth Exchange] Found existing user: ${user.id}`);
      }

      // Ensure wallet for user
      const walletResult = await ensureWalletForUser(user.id, false);

      console.log(`[OAuth Exchange] Wallet ensured for user ${user.id}`);

      // Create session
      const session = createSession(user.id);
      console.log(`[OAuth Exchange] Session created for user ${user.id}`);

      return c.json({
        user: sanitizeUser(user),
        token: session.token,
        expiresAt: session.expires_at,
      });
    }

    return c.json({ error: "Unsupported provider" }, 400);
  } catch (error) {
    console.error("[OAuth Exchange] Error:", error);
    return c.json({ error: "Internal server error during OAuth exchange" }, 500);
  }
});

// Initiate Google OAuth (generates authorization URL)
authRouter.get("/oauth/google/start", async (c) => {
  try {
    const state = crypto.randomUUID();
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = await generateCodeChallenge(codeVerifier);

    pkceVerifiers.set(state, { verifier: codeVerifier, timestamp: Date.now() });

    const baseUrl = getPublicBaseUrl(c);
    const redirectUri = `${baseUrl}/api/auth/callback/google`;
    console.log(`[OAuth Google] Using callback URL: ${redirectUri}`);

    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID || '',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid profile email',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'select_account',
    });

    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

    return c.json({ url: authUrl, state });
  } catch (error) {
    console.error("Google OAuth start error:", error);
    return c.json({ error: "Failed to start Google OAuth" }, 500);
  }
});

// Google OAuth callback
authRouter.get("/callback/google", async (c) => {
  try {
    const code = c.req.query("code");
    const state = c.req.query("state");
    const error = c.req.query("error");

    console.log(`[OAuth Google Callback] code=${code ? 'present' : 'missing'}, state=${state}, error=${error || 'none'}`);

    if (error) {
      console.error("Google OAuth error:", error);
      return c.html(generateErrorHtml(`Google OAuth error: ${error}`));
    }

    if (!code || !state) {
      return c.html(generateErrorHtml('Missing required parameters'));
    }

    const pkceData = pkceVerifiers.get(state);
    if (!pkceData) {
      return c.html(generateErrorHtml('Invalid or expired state. Please try again.'));
    }
    pkceVerifiers.delete(state);

    const baseUrl = getPublicBaseUrl(c);
    const redirectUri = `${baseUrl}/api/auth/callback/google`;

    // Exchange code for tokens
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID || '',
        client_secret: GOOGLE_CLIENT_SECRET || '',
        code,
        code_verifier: pkceData.verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = await tokenResponse.json() as { access_token?: string; error?: string; error_description?: string };

    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("Google token exchange error:", tokenData);
      return c.html(generateErrorHtml(`Token exchange failed: ${tokenData.error_description || tokenData.error || 'Unknown error'}`));
    }

    // Fetch user info
    const userInfoResponse = await fetch('https://www.googleapis.com/userinfo/v2/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userInfo = await userInfoResponse.json() as { id: string; email?: string; name?: string };

    // Create or get user
    let user = getUserByProvider('google', userInfo.id);
    if (!user && userInfo.email) {
      user = getUserByEmail(userInfo.email);
    }
    if (!user) {
      user = createUser({
        email: userInfo.email || `${userInfo.id}@google.oauth`,
        name: userInfo.name,
        provider: 'google',
        provider_id: userInfo.id,
      });
    }

    // Ensure wallet for user
    const walletResult = await ensureWalletForUser(user.id, false);

    // Create session
    const session = createSession(user.id);

    // Store result for polling and return success HTML
    pendingAuthResults.set(state, { token: session.token, timestamp: Date.now() });
    return c.html(generateSuccessHtml(session.token, 'Google'));
  } catch (error) {
    console.error("Google callback error:", error);
    return c.html(generateErrorHtml('An unexpected error occurred. Please try again.'));
  }
});

// Initiate Twitter OAuth
authRouter.get("/oauth/twitter/start", async (c) => {
  try {
    const state = crypto.randomUUID();
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = await generateCodeChallenge(codeVerifier);

    pkceVerifiers.set(state, { verifier: codeVerifier, timestamp: Date.now() });

    const baseUrl = getPublicBaseUrl(c);
    const redirectUri = `${baseUrl}/api/auth/callback/twitter`;
    console.log(`[OAuth Twitter] Using callback URL: ${redirectUri}`);

    const params = new URLSearchParams({
      client_id: TWITTER_CLIENT_ID || '',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'users.read tweet.read offline.access',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    const authUrl = `https://twitter.com/i/oauth2/authorize?${params.toString()}`;

    return c.json({ url: authUrl, state });
  } catch (error) {
    console.error("Twitter OAuth start error:", error);
    return c.json({ error: "Failed to start Twitter OAuth" }, 500);
  }
});

// Twitter OAuth callback
authRouter.get("/callback/twitter", async (c) => {
  try {
    const code = c.req.query("code");
    const state = c.req.query("state");
    const error = c.req.query("error");

    console.log(`[OAuth Twitter Callback] code=${code ? 'present' : 'missing'}, state=${state}, error=${error || 'none'}`);

    if (error) {
      console.error("Twitter OAuth error:", error);
      return c.html(generateErrorHtml(`X OAuth error: ${error}`));
    }

    if (!code || !state) {
      return c.html(generateErrorHtml('Missing required parameters'));
    }

    const pkceData = pkceVerifiers.get(state);
    if (!pkceData) {
      return c.html(generateErrorHtml('Invalid or expired state. Please try again.'));
    }
    pkceVerifiers.delete(state);

    const baseUrl = getPublicBaseUrl(c);
    const redirectUri = `${baseUrl}/api/auth/callback/twitter`;

    // Exchange code for tokens (Twitter requires Basic auth with client credentials)
    const basicAuth = Buffer.from(`${TWITTER_CLIENT_ID}:${TWITTER_CLIENT_SECRET}`).toString('base64');

    const tokenResponse = await fetch('https://api.twitter.com/2/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code_verifier: pkceData.verifier,
      }),
    });

    const tokenData = await tokenResponse.json() as { access_token?: string; error?: string; error_description?: string };

    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("Twitter token exchange error:", tokenData);
      return c.html(generateErrorHtml(`Token exchange failed: ${tokenData.error_description || tokenData.error || 'Unknown error'}`));
    }

    // Fetch user info from Twitter
    const userInfoResponse = await fetch('https://api.twitter.com/2/users/me?user.fields=profile_image_url', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userData = await userInfoResponse.json() as { data?: { id: string; name?: string; username?: string } };
    const twitterUser = userData.data;

    if (!twitterUser) {
      return c.html(generateErrorHtml('Failed to fetch user information from X'));
    }

    // Create or get user
    let user = getUserByProvider('twitter', twitterUser.id);
    if (!user) {
      user = createUser({
        email: `${twitterUser.id}@twitter.oauth`,
        name: twitterUser.name || twitterUser.username,
        provider: 'twitter',
        provider_id: twitterUser.id,
      });
    }

    // Ensure wallet for user
    const walletResult = await ensureWalletForUser(user.id, false);

    // Create session
    const session = createSession(user.id);

    // Store result for polling and return success HTML
    pendingAuthResults.set(state, { token: session.token, timestamp: Date.now() });
    return c.html(generateSuccessHtml(session.token, 'X'));
  } catch (error) {
    console.error("Twitter callback error:", error);
    return c.html(generateErrorHtml('An unexpected error occurred. Please try again.'));
  }
});

// PKCE helpers
function generateCodeVerifier(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return base64URLEncode(array);
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64URLEncode(new Uint8Array(digest));
}

function base64URLEncode(buffer: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < buffer.length; i++) {
    binary += String.fromCharCode(buffer[i]!);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

// ===========================================
// Wallet Generation & Onboarding Endpoints
// ===========================================

// Mutex to prevent concurrent wallet creation for the same user
const walletCreationLocks = new Map<string, Promise<unknown>>();

// Temporary mnemonic cache - holds mnemonics until onboarding is completed
// Key: userId, Value: { mnemonic, publicKey }
const pendingMnemonics = new Map<string, { mnemonic: string; publicKey: string }>();

// Helper function to ensure exactly one wallet per user
async function ensureWalletForUser(userId: string, forceNew: boolean = false): Promise<{
  publicKey: string;
  secretKey: string;
  mnemonic?: string;
  alreadyExists: boolean;
}> {
  // Wait for any existing lock for this user
  const existingLock = walletCreationLocks.get(userId);
  if (existingLock) {
    console.log(`[Wallet] Waiting for existing lock for user ${userId}`);
    await existingLock;
  }

  // Create new lock
  let resolveLock: () => void;
  const lockPromise = new Promise<void>((resolve) => {
    resolveLock = resolve;
  });
  walletCreationLocks.set(userId, lockPromise);

  try {
    // Re-fetch user to get latest state after acquiring lock
    const user = getUserById(userId);

    if (!user) {
      throw new Error('User not found');
    }

    // If user already has a wallet and we're not forcing new
    if (user.wallet_public_key && user.wallet_secret_key && !forceNew) {
      console.log(`[Wallet] User ${userId} already has wallet ${user.wallet_public_key.slice(0, 8)}...`);
      // Check if we have a cached mnemonic for this wallet (user hasn't finished onboarding yet)
      const cached = pendingMnemonics.get(userId);
      const mnemonic = (cached && cached.publicKey === user.wallet_public_key) ? cached.mnemonic : undefined;
      if (mnemonic) {
        console.log(`[Wallet] Returning cached mnemonic for wallet ${user.wallet_public_key.slice(0, 8)}...`);
      }
      return {
        publicKey: user.wallet_public_key,
        secretKey: user.wallet_secret_key,
        mnemonic,
        alreadyExists: true,
      };
    }

    // If forceNew, reset the wallet first
    if (forceNew && user.wallet_public_key) {
      console.log(`[Wallet] Resetting wallet for user ${userId}`);
      resetUserWallet(userId);
    }

    // Generate a new mnemonic (seed phrase)
    console.log(`[Wallet] Generating new wallet for user ${userId}`);
    const mnemonic = bip39.generateMnemonic();

    // Derive the seed from the mnemonic
    const seed = bip39.mnemonicToSeedSync(mnemonic);

    // Derive the keypair using Solana's derivation path
    const derivationPath = "m/44'/501'/0'/0'";
    const derivedSeed = derivePath(derivationPath, seed.toString('hex')).key;

    // Create the keypair from the derived seed
    const keypair = Keypair.fromSeed(derivedSeed);

    const publicKey = keypair.publicKey.toBase58();
    const secretKey = Buffer.from(keypair.secretKey).toString('base64');

    // Store the wallet in the database
    updateUserWallet(userId, publicKey, secretKey);
    console.log(`[Wallet] Created wallet ${publicKey.slice(0, 8)}... for user ${userId}`);

    // Cache the mnemonic so repeat calls during onboarding return the same wallet + phrase
    pendingMnemonics.set(userId, { mnemonic, publicKey });

    return {
      publicKey,
      secretKey,
      mnemonic,
      alreadyExists: false,
    };
  } finally {
    // Release lock
    walletCreationLocks.delete(userId);
    resolveLock!();
  }
}

// Generate a new Solana wallet for the user (or return existing)
authRouter.post("/wallet/generate", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7);
    const session = getSessionByToken(token);

    if (!session) {
      return c.json({ error: "Invalid or expired session" }, 401);
    }

    // Check for forceNew parameter to regenerate wallet
    let body: { forceNew?: boolean } = {};
    try {
      body = await c.req.json();
    } catch {
      // No body is fine
    }

    // Ensure wallet for user
    const walletResult = await ensureWalletForUser(session.user.id, body.forceNew || false);

    return c.json({
      publicKey: walletResult.publicKey,
      secretKey: (!walletResult.alreadyExists || walletResult.mnemonic) ? walletResult.secretKey : undefined,
      mnemonic: walletResult.mnemonic,
      alreadyExists: walletResult.alreadyExists,
    });
  } catch (error) {
    console.error("Wallet generation error:", error);
    return c.json({ error: "Failed to generate wallet" }, 500);
  }
});

// Reset user's wallet (for re-onboarding)
authRouter.post("/wallet/reset", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7);
    const session = getSessionByToken(token);

    if (!session) {
      return c.json({ error: "Invalid or expired session" }, 401);
    }

    resetUserWallet(session.user.id);

    return c.json({
      success: true,
      message: "Wallet reset successfully",
    });
  } catch (error) {
    console.error("Wallet reset error:", error);
    return c.json({ error: "Failed to reset wallet" }, 500);
  }
});

// Get user's wallet info
authRouter.get("/wallet", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7);
    const session = getSessionByToken(token);

    if (!session) {
      return c.json({ error: "Invalid or expired session" }, 401);
    }

    if (!session.user.wallet_public_key) {
      return c.json({ error: "No wallet found" }, 404);
    }

    return c.json({
      publicKey: session.user.wallet_public_key,
      hasWallet: true,
    });
  } catch (error) {
    console.error("Get wallet error:", error);
    return c.json({ error: "Failed to get wallet" }, 500);
  }
});

// Complete onboarding
authRouter.post("/onboarding/complete", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7);
    const session = getSessionByToken(token);

    if (!session) {
      return c.json({ error: "Invalid or expired session" }, 401);
    }

    const body = await c.req.json();
    const biometricsEnabled = body.biometricsEnabled === true;

    // Update onboarding status
    const updatedUser = updateUserOnboarding(session.user.id, true, biometricsEnabled);

    // Clear cached mnemonic - user has completed onboarding and seen their phrase
    pendingMnemonics.delete(session.user.id);

    if (!updatedUser) {
      return c.json({ error: "Failed to update onboarding status" }, 500);
    }

    return c.json({
      success: true,
      onboardingCompleted: true,
      biometricsEnabled,
    });
  } catch (error) {
    console.error("Complete onboarding error:", error);
    return c.json({ error: "Failed to complete onboarding" }, 500);
  }
});

// Get onboarding status
authRouter.get("/onboarding/status", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = authHeader.slice(7);
    const session = getSessionByToken(token);

    if (!session) {
      return c.json({ error: "Invalid or expired session" }, 401);
    }

    // Only use the onboarding_completed flag - having a wallet does NOT mean onboarding is complete
    // The user must go through the biometrics screen which calls /onboarding/complete
    const hasWallet = !!session.user.wallet_public_key;
    const flagCompleted = session.user.onboarding_completed === 1;
    const onboardingCompleted = flagCompleted;

    return c.json({
      onboardingCompleted,
      biometricsEnabled: session.user.biometrics_enabled === 1,
      hasWallet,
    });
  } catch (error) {
    console.error("Get onboarding status error:", error);
    return c.json({ error: "Failed to get onboarding status" }, 500);
  }
});

export { authRouter };
