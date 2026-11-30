import path from "path";
import {
  buildDatabaseUrlFromParts,
  parseMysqlPartsFromUrl,
  readMysqlPartsFromEnv,
  resolveMysqlPartsFromEnv,
} from "../../prisma/datasource-url";
import { projectResolve } from "./project-path";

export { getAppUrl } from "./env-auth";

export const PRISMA_DATASOURCE: "mysql" = "mysql";

export type DbProvider = "mysql" | "sqlite";

function read(name: string): string | undefined {
  const v = process.env[name];
  return v?.trim() || undefined;
}

export function getDbProvider(): DbProvider {
  if (process.env.VERCEL === "1" || PRISMA_DATASOURCE === "mysql") {
    return "mysql";
  }

  const explicit = read("DB_PROVIDER")?.toLowerCase();
  if (explicit === "mysql" || explicit === "sqlite") return explicit;

  if (readMysqlPartsFromEnv()) return "mysql";

  const direct = read("DATABASE_URL");
  if (direct?.startsWith("mysql://")) return "mysql";
  if (direct?.startsWith("file:") || direct?.startsWith("libsql:")) return "sqlite";

  return "mysql";
}

export interface MysqlConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  connectionLimit: number;
  connectTimeout?: number;
  acquireTimeout?: number;
  idleTimeout?: number;
  minimumIdle?: number;
  resetAfterUse?: boolean;
  keepAliveDelay?: number;
  /** Must match Prisma MySQL table collation or LIKE/contains fails. */
  charset?: string;
  collation?: string;
}

export function getMysqlConfig(): MysqlConnectionConfig {
  const parts = resolveMysqlPartsFromEnv();
  if (!parts) {
    throw new Error(
      "MySQL env missing. On Vercel set DB_HOST, DB_USER, DB_NAME, DB_PASSWORD (or DATABASE_URL=mysql://...)"
    );
  }
  const isProd = process.env.NODE_ENV === "production";
  // Shared hosts (Hostinger) count connection *opens* per hour — prefer a small pool.
  const connectionLimit = Number(read("DB_CONNECTION_LIMIT") || (isProd ? "5" : "3"));
  // minimumIdle=0 breaks mariadb pool (0 < 0 → no connections created)
  const minimumIdle = Math.max(1, Math.min(Number(read("DB_MINIMUM_IDLE") ?? "1"), connectionLimit));
  return {
    ...parts,
    connectionLimit,
    connectTimeout: Number(read("DB_CONNECT_TIMEOUT") || "30000"),
    acquireTimeout: Number(read("DB_ACQUIRE_TIMEOUT") || "30000"),
    // Default 30m idle — closing every 2m was exhausting max_connections_per_hour.
    idleTimeout: Number(read("DB_IDLE_TIMEOUT") || "1800"),
    minimumIdle,
    resetAfterUse: read("DB_RESET_AFTER_USE") !== "false",
    keepAliveDelay: Number(read("DB_KEEP_ALIVE_DELAY") || "10000"),
    // Hostinger/MariaDB pool defaults to utf8mb4_bin; Prisma tables use unicode_ci
    charset: read("DB_CHARSET") || "utf8mb4",
    collation: read("DB_COLLATION") || "utf8mb4_unicode_ci",
  };
}

export function buildDatabaseUrl(): string {
  const provider = getDbProvider();

  if (provider === "mysql") {
    const direct = read("DATABASE_URL");
    if (direct?.startsWith("mysql://")) return direct;

    const parts = resolveMysqlPartsFromEnv();
    if (parts) return buildDatabaseUrlFromParts(parts);

    throw new Error(
      "MySQL env missing. On Vercel set DB_HOST, DB_USER, DB_NAME, DB_PASSWORD (or DATABASE_URL=mysql://...)"
    );
  }

  const direct = read("DATABASE_URL");
  if (direct?.startsWith("file:") || direct?.startsWith("libsql:")) return direct;

  const file = read("DB_FILE") || "./dev.db";
  const absolute = path.isAbsolute(file) ? file : projectResolve(file);
  return `file:${absolute}`;
}

export function applyDatabaseUrlFromEnv(): string {
  const url = buildDatabaseUrl();
  process.env.DATABASE_URL = url;
  return url;
}

// re-export for tests
export { parseMysqlPartsFromUrl };
