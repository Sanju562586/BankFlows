import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Pool } from "pg";

export type UserRole = "ROLE_CUSTOMER" | "ROLE_ADMIN";

export interface StoredUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  role: UserRole;
  passwordHash: string;
  accountId: string | null;
  customerId: string;
  verified: boolean;
  otpCodeHash?: string | null;
  otpExpiresAt?: string | null;
  otpAttempts?: number;
  createdAt: string;
}

export type PublicUser = Omit<
  StoredUser,
  "passwordHash" | "otpCodeHash" | "otpExpiresAt" | "otpAttempts"
>;

const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const DATA_DIR = path.join(process.cwd(), ".data");
const USERS_FILE = path.join(DATA_DIR, "users.json");

let pool: Pool | null = null;
let pgInitialized = false;

function getPool(): Pool | null {
  if (!DATABASE_URL) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: DATABASE_URL,
      max: 10,
      ssl:
        process.env.DATABASE_SSL === "true"
          ? { rejectUnauthorized: false }
          : undefined,
    });
  }
  return pool;
}

function hashPassword(password: string, salt?: string): string {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, s, 64).toString("hex");
  return `${s}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function toPublicUser(u: StoredUser): PublicUser {
  const {
    passwordHash: _p,
    otpCodeHash: _o,
    otpExpiresAt: _e,
    otpAttempts: _a,
    ...rest
  } = u;
  return rest;
}

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(otp: string): string {
  return crypto.createHash("sha256").update(otp.trim()).digest("hex");
}

async function ensurePgSchema(): Promise<void> {
  const p = getPool();
  if (!p || pgInitialized) return;

  await p.query(`
    CREATE TABLE IF NOT EXISTS dashboard_users (
      id VARCHAR(64) PRIMARY KEY,
      username VARCHAR(128) UNIQUE NOT NULL,
      full_name VARCHAR(255) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      phone_number VARCHAR(64) NOT NULL,
      role VARCHAR(32) NOT NULL,
      password_hash TEXT NOT NULL,
      account_id VARCHAR(64),
      customer_id VARCHAR(128) NOT NULL,
      verified BOOLEAN NOT NULL DEFAULT FALSE,
      otp_code_hash TEXT,
      otp_expires_at TIMESTAMPTZ,
      otp_attempts INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS otp_attempts INTEGER NOT NULL DEFAULT 0;
  `);

  const adminPassword = process.env.ADMIN_INITIAL_PASSWORD || "SanjayKumarDupati";
  await p.query(
    `
    INSERT INTO dashboard_users (
      id, username, full_name, email, phone_number, role,
      password_hash, account_id, customer_id, verified
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
    ON CONFLICT (username) DO NOTHING;
    `,
    [
      "usr-admin-01",
      "sanjaykumardupati6@gmail.com",
      "Sanjay Kumar Dupati",
      "sanjaykumardupati6@gmail.com",
      "9014680891",
      "ROLE_ADMIN",
      hashPassword(adminPassword),
      null,
      "cust-admin",
    ]
  );

  pgInitialized = true;
}

function mapPgRow(row: Record<string, unknown>): StoredUser {
  return {
    id: String(row.id),
    username: String(row.username),
    fullName: String(row.full_name),
    email: String(row.email),
    phoneNumber: String(row.phone_number),
    role: row.role as UserRole,
    passwordHash: String(row.password_hash),
    accountId: row.account_id ? String(row.account_id) : null,
    customerId: String(row.customer_id),
    verified: Boolean(row.verified),
    otpCodeHash: row.otp_code_hash ? String(row.otp_code_hash) : null,
    otpExpiresAt: row.otp_expires_at
      ? new Date(String(row.otp_expires_at)).toISOString()
      : null,
    otpAttempts: typeof row.otp_attempts === "number" ? row.otp_attempts : Number(row.otp_attempts || 0),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

// Local JSON fallback for zero-config dev
function ensureFileStore(): StoredUser[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(USERS_FILE)) {
    const defaultAdmin: StoredUser = {
      id: "usr-admin-01",
      username: "sanjaykumardupati6@gmail.com",
      fullName: "Sanjay Kumar Dupati",
      email: "sanjaykumardupati6@gmail.com",
      phoneNumber: "9014680891",
      role: "ROLE_ADMIN",
      passwordHash: hashPassword(
        process.env.ADMIN_INITIAL_PASSWORD || "SanjayKumarDupati"
      ),
      accountId: null,
      customerId: "cust-admin",
      verified: true,
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(USERS_FILE, JSON.stringify([defaultAdmin], null, 2));
    return [defaultAdmin];
  }
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, "utf-8")) as StoredUser[];
  } catch {
    return [];
  }
}

function saveFileStore(users: StoredUser[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${USERS_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(users, null, 2));
  fs.renameSync(tmpFile, USERS_FILE);
}

export async function findUserById(
  userId: string
): Promise<StoredUser | undefined> {
  const p = getPool();
  if (p) {
    await ensurePgSchema();
    const res = await p.query(
      `SELECT * FROM dashboard_users WHERE id = $1 LIMIT 1`,
      [userId]
    );
    return res.rows[0] ? mapPgRow(res.rows[0]) : undefined;
  }
  const users = ensureFileStore();
  return users.find((u) => u.id === userId);
}

export async function findUserByIdentifier(
  identifier: string
): Promise<StoredUser | undefined> {
  const norm = identifier.trim().toLowerCase();
  const p = getPool();
  if (p) {
    await ensurePgSchema();
    const res = await p.query(
      `SELECT * FROM dashboard_users WHERE LOWER(username) = $1 OR LOWER(email) = $1 LIMIT 1`,
      [norm]
    );
    return res.rows[0] ? mapPgRow(res.rows[0]) : undefined;
  }

  const users = ensureFileStore();
  return users.find(
    (u) => u.username.toLowerCase() === norm || u.email.toLowerCase() === norm
  );
}

export async function createCustomerUser(input: {
  username: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  password: string;
  accountId: string | null;
  customerId: string;
  otpCodeHash: string;
  otpExpiresAt: string;
}): Promise<StoredUser> {
  const id = `usr-${crypto.randomBytes(4).toString("hex")}`;
  const username = input.username.trim();
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const phoneNumber = input.phoneNumber.trim();
  const passwordHash = hashPassword(input.password);
  const createdAt = new Date().toISOString();

  const p = getPool();
  if (p) {
    await ensurePgSchema();
    const res = await p.query(
      `
      INSERT INTO dashboard_users (
        id, username, full_name, email, phone_number, role,
        password_hash, account_id, customer_id, verified,
        otp_code_hash, otp_expires_at, created_at
      ) VALUES ($1,$2,$3,$4,$5,'ROLE_CUSTOMER',$6,$7,$8,FALSE,$9,$10,$11)
      RETURNING *;
      `,
      [
        id,
        username,
        fullName,
        email,
        phoneNumber,
        passwordHash,
        input.accountId,
        input.customerId,
        input.otpCodeHash,
        input.otpExpiresAt,
        createdAt,
      ]
    );
    return mapPgRow(res.rows[0]);
  }

  const users = ensureFileStore();
  const user: StoredUser = {
    id,
    username,
    fullName,
    email,
    phoneNumber,
    role: "ROLE_CUSTOMER",
    passwordHash,
    accountId: input.accountId,
    customerId: input.customerId,
    verified: false,
    otpCodeHash: input.otpCodeHash,
    otpExpiresAt: input.otpExpiresAt,
    createdAt,
  };
  users.push(user);
  saveFileStore(users);
  return user;
}

export async function setUserOtp(
  userId: string,
  otpCodeHash: string,
  otpExpiresAt: string
): Promise<void> {
  const p = getPool();
  if (p) {
    await ensurePgSchema();
    await p.query(
      `UPDATE dashboard_users SET otp_code_hash = $1, otp_expires_at = $2, otp_attempts = 0 WHERE id = $3`,
      [otpCodeHash, otpExpiresAt, userId]
    );
    return;
  }

  const users = ensureFileStore();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx !== -1) {
    users[idx].otpCodeHash = otpCodeHash;
    users[idx].otpExpiresAt = otpExpiresAt;
    users[idx].otpAttempts = 0;
    saveFileStore(users);
  }
}

export async function incrementOtpAttempts(userId: string): Promise<number> {
  const p = getPool();
  if (p) {
    await ensurePgSchema();
    const res = await p.query(
      `UPDATE dashboard_users SET otp_attempts = COALESCE(otp_attempts, 0) + 1 WHERE id = $1 RETURNING otp_attempts`,
      [userId]
    );
    const attempts = Number(res.rows[0]?.otp_attempts || 1);
    if (attempts >= 5) {
      await p.query(
        `UPDATE dashboard_users SET otp_code_hash = NULL, otp_expires_at = NULL WHERE id = $1`,
        [userId]
      );
    }
    return attempts;
  }

  const users = ensureFileStore();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return 0;
  const attempts = (users[idx].otpAttempts || 0) + 1;
  users[idx].otpAttempts = attempts;
  if (attempts >= 5) {
    users[idx].otpCodeHash = null;
    users[idx].otpExpiresAt = null;
  }
  saveFileStore(users);
  return attempts;
}

export async function deleteUserById(userId: string): Promise<void> {
  const p = getPool();
  if (p) {
    await ensurePgSchema();
    await p.query(`DELETE FROM dashboard_users WHERE id = $1`, [userId]);
    return;
  }
  const users = ensureFileStore();
  const filtered = users.filter((u) => u.id !== userId);
  if (filtered.length !== users.length) {
    saveFileStore(filtered);
  }
}

export async function updateUserAccountId(
  userId: string,
  accountId: string
): Promise<StoredUser | null> {
  const p = getPool();
  if (p) {
    await ensurePgSchema();
    const res = await p.query(
      `UPDATE dashboard_users SET account_id = $2 WHERE id = $1 RETURNING *`,
      [userId, accountId]
    );
    return res.rows[0] ? mapPgRow(res.rows[0]) : null;
  }
  const users = ensureFileStore();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;
  users[idx].accountId = accountId;
  saveFileStore(users);
  return users[idx];
}

export async function markUserVerified(
  userId: string,
  accountId?: string | null
): Promise<StoredUser | null> {
  const p = getPool();
  if (p) {
    await ensurePgSchema();
    const res = await p.query(
      `
      UPDATE dashboard_users
      SET verified = TRUE,
          otp_code_hash = NULL,
          otp_expires_at = NULL,
          otp_attempts = 0,
          account_id = COALESCE($2, account_id)
      WHERE id = $1
      RETURNING *;
      `,
      [userId, accountId ?? null]
    );
    return res.rows[0] ? mapPgRow(res.rows[0]) : null;
  }

  const users = ensureFileStore();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;
  users[idx].verified = true;
  users[idx].otpCodeHash = null;
  users[idx].otpExpiresAt = null;
  users[idx].otpAttempts = 0;
  if (accountId) {
    users[idx].accountId = accountId;
  }
  saveFileStore(users);
  return users[idx];
}
