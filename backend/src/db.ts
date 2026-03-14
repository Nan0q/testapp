import { Database } from "bun:sqlite";
import { mkdirSync } from "fs";
import { randomUUID } from "crypto";

// Ensure data directory exists
try {
  mkdirSync("./data", { recursive: true });
} catch {}

// Initialize database
const db = new Database("./data/auth.db", { create: true });

// Initialize schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT,
    name TEXT,
    image TEXT,
    provider TEXT DEFAULT 'email',
    provider_id TEXT,
    username TEXT,
    wallet_public_key TEXT,
    wallet_secret_key TEXT,
    onboarding_completed INTEGER DEFAULT 0,
    biometrics_enabled INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token TEXT UNIQUE NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
  CREATE INDEX IF NOT EXISTS idx_users_provider ON users(provider, provider_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token);
  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
`);

// Add unique index on wallet_public_key (each wallet belongs to one user)
try {
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_wallet_public_key ON users(wallet_public_key) WHERE wallet_public_key IS NOT NULL`);
} catch {}

// Add new columns if they don't exist (for existing databases)
try {
  db.exec(`ALTER TABLE users ADD COLUMN wallet_public_key TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE users ADD COLUMN wallet_secret_key TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE users ADD COLUMN onboarding_completed INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE users ADD COLUMN biometrics_enabled INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE users ADD COLUMN username TEXT`);
} catch {}

export interface User {
  id: string;
  email: string;
  password_hash: string | null;
  name: string | null;
  image: string | null;
  username: string | null;
  provider: string;
  provider_id: string | null;
  wallet_public_key: string | null;
  wallet_secret_key: string | null;
  onboarding_completed: number;
  biometrics_enabled: number;
  created_at: string;
  updated_at: string;
}

export interface Session {
  id: string;
  user_id: string;
  token: string;
  expires_at: string;
  created_at: string;
}

// Xbox-style username generator
const adjectives = ['Cool', 'Swift', 'Silent', 'Lucky', 'Brave', 'Dark', 'Wild', 'Neon', 'Chill', 'Hyper', 'Turbo', 'Mega', 'Ultra', 'Blazing', 'Phantom', 'Shadow', 'Astro', 'Cosmic', 'Electric', 'Frost', 'Storm', 'Thunder', 'Iron', 'Stealth', 'Rapid', 'Pixel', 'Cyber', 'Alpha', 'Omega', 'Nova'];
const nouns = ['Frog', 'Wolf', 'Bear', 'Hawk', 'Fox', 'Ape', 'Dragon', 'Tiger', 'Shark', 'Eagle', 'Lion', 'Viper', 'Cobra', 'Raven', 'Falcon', 'Panther', 'Ghost', 'Knight', 'Ninja', 'Samurai', 'Wizard', 'Titan', 'Phoenix', 'Spartan', 'Ranger', 'Sniper', 'Racer', 'Pilot', 'Chief', 'Legend'];

// Random PFP URLs
const burstPFPs = [
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(1).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(2).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(3).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(4).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(5).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(6).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(7).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(8).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(9).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(10).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(11).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(12).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(13).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(14).png',
  'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20PFPs/Brust%20PFP%20(15).png',
];

export function generateXboxUsername(): string {
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(Math.random() * 999);
  return `${adj}${noun}${num}`;
}

export function selectRandomPFP(): string {
  return burstPFPs[Math.floor(Math.random() * burstPFPs.length)]!;
}

// User operations
export function createUser(data: {
  email: string;
  password_hash?: string;
  name?: string;
  image?: string;
  provider?: string;
  provider_id?: string;
}): User {
  const id = randomUUID();
  const username = generateXboxUsername();
  const image = data.image || selectRandomPFP();
  const stmt = db.prepare(`
    INSERT INTO users (id, email, password_hash, name, image, provider, provider_id, username)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    id,
    data.email,
    data.password_hash || null,
    data.name || null,
    image,
    data.provider || "email",
    data.provider_id || null,
    username
  );
  return getUserById(id)!;
}

export function getUserById(id: string): User | null {
  const stmt = db.prepare("SELECT * FROM users WHERE id = ?");
  return stmt.get(id) as User | null;
}

export function getUserByEmail(email: string): User | null {
  const stmt = db.prepare("SELECT * FROM users WHERE email = ?");
  return stmt.get(email) as User | null;
}

export function getUserByProvider(provider: string, providerId: string): User | null {
  const stmt = db.prepare("SELECT * FROM users WHERE provider = ? AND provider_id = ?");
  return stmt.get(provider, providerId) as User | null;
}

export function getUserByUsername(username: string): User | null {
  const user = db.query("SELECT * FROM users WHERE LOWER(username) = LOWER(?)").get(username) as User | undefined;
  return user || null;
}

export function updateUser(id: string, data: Partial<Pick<User, "name" | "image" | "email" | "username">>): User | null {
  const updates: string[] = [];
  const values: (string | null)[] = [];

  if (data.name !== undefined) {
    updates.push("name = ?");
    values.push(data.name);
  }
  if (data.image !== undefined) {
    updates.push("image = ?");
    values.push(data.image);
  }
  if (data.email !== undefined) {
    updates.push("email = ?");
    values.push(data.email);
  }
  if (data.username !== undefined) {
    updates.push("username = ?");
    values.push(data.username);
  }

  if (updates.length === 0) return getUserById(id);

  updates.push("updated_at = CURRENT_TIMESTAMP");
  values.push(id);

  const stmt = db.prepare(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`);
  stmt.run(...values);
  return getUserById(id);
}

// Update user wallet info
export function updateUserWallet(id: string, publicKey: string, secretKey: string): User | null {
  const stmt = db.prepare(`
    UPDATE users SET wallet_public_key = ?, wallet_secret_key = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  stmt.run(publicKey, secretKey, id);
  return getUserById(id);
}

// Update user onboarding status
export function updateUserOnboarding(id: string, completed: boolean, biometricsEnabled: boolean): User | null {
  const stmt = db.prepare(`
    UPDATE users SET onboarding_completed = ?, biometrics_enabled = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  stmt.run(completed ? 1 : 0, biometricsEnabled ? 1 : 0, id);
  return getUserById(id);
}

// Reset user wallet (for re-onboarding)
export function resetUserWallet(id: string): User | null {
  const stmt = db.prepare(`
    UPDATE users SET wallet_public_key = NULL, wallet_secret_key = NULL, onboarding_completed = 0, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  stmt.run(id);
  return getUserById(id);
}

// Get user's existing wallet (returns null if no wallet)
export function getUserWallet(id: string): { publicKey: string; secretKey: string } | null {
  const user = getUserById(id);
  if (!user || !user.wallet_public_key || !user.wallet_secret_key) {
    return null;
  }
  return {
    publicKey: user.wallet_public_key,
    secretKey: user.wallet_secret_key,
  };
}

// Session operations
export function createSession(userId: string, expiresInDays = 7): Session {
  const id = randomUUID();
  const token = randomUUID();
  const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();

  const stmt = db.prepare(`
    INSERT INTO sessions (id, user_id, token, expires_at)
    VALUES (?, ?, ?, ?)
  `);
  stmt.run(id, userId, token, expiresAt);

  return { id, user_id: userId, token, expires_at: expiresAt, created_at: new Date().toISOString() };
}

export function getSessionByToken(token: string): (Session & { user: User }) | null {
  const stmt = db.prepare(`
    SELECT s.*, u.id as u_id, u.email as u_email, u.password_hash as u_password_hash,
           u.name as u_name, u.image as u_image, u.username as u_username, u.provider as u_provider,
           u.provider_id as u_provider_id, u.wallet_public_key as u_wallet_public_key,
           u.wallet_secret_key as u_wallet_secret_key, u.onboarding_completed as u_onboarding_completed,
           u.biometrics_enabled as u_biometrics_enabled, u.created_at as u_created_at, u.updated_at as u_updated_at
    FROM sessions s
    JOIN users u ON s.user_id = u.id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `);
  const row = stmt.get(token) as Record<string, unknown> | null;

  if (!row) return null;

  return {
    id: row.id as string,
    user_id: row.user_id as string,
    token: row.token as string,
    expires_at: row.expires_at as string,
    created_at: row.created_at as string,
    user: {
      id: row.u_id as string,
      email: row.u_email as string,
      password_hash: row.u_password_hash as string | null,
      name: row.u_name as string | null,
      image: row.u_image as string | null,
      username: row.u_username as string | null,
      provider: row.u_provider as string,
      provider_id: row.u_provider_id as string | null,
      wallet_public_key: row.u_wallet_public_key as string | null,
      wallet_secret_key: row.u_wallet_secret_key as string | null,
      onboarding_completed: (row.u_onboarding_completed as number) || 0,
      biometrics_enabled: (row.u_biometrics_enabled as number) || 0,
      created_at: row.u_created_at as string,
      updated_at: row.u_updated_at as string,
    },
  };
}

export function deleteSession(token: string): void {
  const stmt = db.prepare("DELETE FROM sessions WHERE token = ?");
  stmt.run(token);
}

export function deleteUserSessions(userId: string): void {
  const stmt = db.prepare("DELETE FROM sessions WHERE user_id = ?");
  stmt.run(userId);
}

// Clean up expired sessions (call periodically)
export function cleanupExpiredSessions(): void {
  const stmt = db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')");
  stmt.run();
}

export { db };
