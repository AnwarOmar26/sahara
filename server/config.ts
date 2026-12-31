export type OperatingMode = "lan" | "cloud";

export type AppConfig = Readonly<{
  mode: OperatingMode;
  port: number;
  publicOrigin: string | null;
  accessCodeHash: string | null;
  trustProxy: boolean;
  sessionTtlMs: number;
  sessionIdleMs: number;
  invitationTtlMs: number;
  cleanupIntervalMs: number;
}>;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const value = (env: NodeJS.ProcessEnv, name: string) => {
  const raw = env[name]?.trim();
  return raw ? raw : undefined;
};

const integer = (
  raw: string | undefined,
  fallback: number,
  name: string,
  min: number,
  max: number,
) => {
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw)) throw new ConfigError(`${name} must be an integer.`);
  const parsed = Number(raw);
  if (parsed < min || parsed > max)
    throw new ConfigError(`${name} must be between ${min} and ${max}.`);
  return parsed;
};

const httpsOrigin = (raw: string | undefined, required: boolean) => {
  if (!raw) {
    if (required)
      throw new ConfigError(
        "Cloud mode requires SAHARA_PUBLIC_ORIGIN or RENDER_EXTERNAL_URL.",
      );
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError("The public origin must be a valid HTTPS URL.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search ||
    url.hash
  )
    throw new ConfigError(
      "The public origin must be an HTTPS origin without a path, query or credentials.",
    );
  return url.origin;
};

const accessHash = (raw: string | undefined, required: boolean) => {
  if (!raw) {
    if (required)
      throw new ConfigError(
        "Cloud mode requires SAHARA_ACCESS_CODE_HASH (a SHA-256 hex digest).",
      );
    return null;
  }
  const normalized = raw.replace(/^sha256:/i, "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized))
    throw new ConfigError(
      "SAHARA_ACCESS_CODE_HASH must contain exactly 64 hexadecimal characters.",
    );
  return normalized;
};

/** Parse and validate all process configuration in one place. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawMode = value(env, "SAHARA_MODE") ?? "lan";
  if (rawMode !== "lan" && rawMode !== "cloud")
    throw new ConfigError("SAHARA_MODE must be either lan or cloud.");
  const mode: OperatingMode = rawMode;
  const cloud = mode === "cloud";
  if (env.RENDER === "true" && !cloud)
    throw new ConfigError("Render requires explicit SAHARA_MODE=cloud.");
  const port = integer(value(env, "PORT"), 5050, "PORT", 1, 65535);
  const sessionTtlMs =
    integer(
      value(env, "SAHARA_SESSION_TTL_MINUTES"),
      cloud ? 720 : 0,
      "SAHARA_SESSION_TTL_MINUTES",
      0,
      10080,
    ) * 60000;
  const sessionIdleMs =
    integer(
      value(env, "SAHARA_SESSION_IDLE_MINUTES"),
      cloud ? 60 : 0,
      "SAHARA_SESSION_IDLE_MINUTES",
      0,
      1440,
    ) * 60000;
  const invitationTtlMs =
    integer(
      value(env, "SAHARA_INVITATION_TTL_MINUTES"),
      15,
      "SAHARA_INVITATION_TTL_MINUTES",
      1,
      1440,
    ) * 60000;
  const cleanupIntervalMs =
    integer(
      value(env, "SAHARA_CLEANUP_INTERVAL_SECONDS"),
      30,
      "SAHARA_CLEANUP_INTERVAL_SECONDS",
      1,
      3600,
    ) * 1000;
  if (cloud && (sessionTtlMs === 0 || sessionIdleMs === 0))
    throw new ConfigError(
      "Cloud session TTL and abandoned-session timeout must be greater than zero.",
    );
  const proxy = value(env, "SAHARA_TRUST_PROXY");
  if (proxy && proxy !== "render")
    throw new ConfigError("SAHARA_TRUST_PROXY may only be set to render.");
  if (proxy && (!cloud || value(env, "RENDER") !== "true"))
    throw new ConfigError(
      "Render proxy trust requires cloud mode and Render's verified RENDER=true environment.",
    );
  return Object.freeze({
    mode,
    port,
    publicOrigin: httpsOrigin(
      value(env, "SAHARA_PUBLIC_ORIGIN") ?? value(env, "RENDER_EXTERNAL_URL"),
      cloud,
    ),
    accessCodeHash: accessHash(value(env, "SAHARA_ACCESS_CODE_HASH"), cloud),
    trustProxy: proxy === "render",
    sessionTtlMs,
    sessionIdleMs,
    invitationTtlMs,
    cleanupIntervalMs,
  });
}
