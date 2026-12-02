export type StorageMode = "postgres" | "redis" | "supabase" | "ephemeral_tmp" | "local_file";

function getPostgresUrl(): string | null {
  return process.env["DATABASE_URL"]?.trim() || process.env["POSTGRES_URL"]?.trim() || null;
}

function getRedisConfig(): { url: string; token: string } | null {
  const url =
    process.env["KV_REST_API_URL"]?.trim() ||
    process.env["UPSTASH_REDIS_REST_URL"]?.trim() ||
    process.env["STORAGE_KV_REST_API_URL"]?.trim() ||
    process.env["STORAGE_UPSTASH_REDIS_REST_URL"]?.trim();
  const token =
    process.env["KV_REST_API_TOKEN"]?.trim() ||
    process.env["UPSTASH_REDIS_REST_TOKEN"]?.trim() ||
    process.env["STORAGE_KV_REST_API_TOKEN"]?.trim() ||
    process.env["STORAGE_UPSTASH_REDIS_REST_TOKEN"]?.trim();
  if (url && token) return { url: url.replace(/\/+$/, ""), token };
  return null;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env["SUPABASE_URL"]?.trim();
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (url && key) return { url: url.replace(/\/+$/, ""), key };
  return null;
}

export function detectStorageMode(): { mode: StorageMode; persistent: boolean } {
  if (getPostgresUrl()) return { mode: "postgres", persistent: true };
  if (getRedisConfig()) return { mode: "redis", persistent: true };
  if (getSupabaseConfig()) return { mode: "supabase", persistent: true };
  if (process.env["VERCEL"] === "1") return { mode: "ephemeral_tmp", persistent: false };
  return { mode: "local_file", persistent: true };
}

type SqlClient = {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<Array<Record<string, unknown>>>;
  unsafe: (query: string) => Promise<unknown>;
};

let pgClientPromise: Promise<SqlClient> | null = null;
let pgTableReady = false;

async function getPgClient(): Promise<SqlClient | null> {
  const url = getPostgresUrl();
  if (!url) return null;
  if (!pgClientPromise) {
    pgClientPromise = import("postgres").then((mod) => {
      const factory = mod.default as unknown as (
        conn: string,
        opts: { max: number; idle_timeout: number; connect_timeout: number },
      ) => SqlClient;
      return factory(url, { max: 1, idle_timeout: 20, connect_timeout: 10 });
    });
  }
  const sql = await pgClientPromise;
  if (!pgTableReady) {
    await sql.unsafe(
      `CREATE TABLE IF NOT EXISTS ponto_parceiro_kv (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    );
    pgTableReady = true;
  }
  return sql;
}

export async function remoteGetJson<T>(key: string): Promise<T | null> {
  try {
    const pg = await getPgClient();
    if (pg) {
      const rows = await pg`SELECT value FROM ponto_parceiro_kv WHERE key = ${key} LIMIT 1`;
      const row = rows[0];
      if (!row || row["value"] == null) return null;
      return (typeof row["value"] === "string" ? JSON.parse(row["value"]) : row["value"]) as T;
    }

    const redis = getRedisConfig();
    if (redis) {
      const res = await fetch(`${redis.url}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${redis.token}` },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { result?: string | null };
      if (!data.result) return null;
      return JSON.parse(data.result) as T;
    }

    const sb = getSupabaseConfig();
    if (sb) {
      const res = await fetch(
        `${sb.url}/rest/v1/ponto_parceiro_kv?key=eq.${encodeURIComponent(key)}&select=value`,
        {
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
          },
        },
      );
      if (!res.ok) return null;
      const rows = (await res.json()) as Array<{ value?: T }>;
      return rows[0]?.value ?? null;
    }
  } catch (err) {
    console.warn("[remote-kv] Erro ao ler estado remoto:", err);
  }
  return null;
}

export async function remoteSetJson(key: string, value: unknown): Promise<boolean> {
  try {
    const pg = await getPgClient();
    if (pg) {
      const jsonText = JSON.stringify(value);
      await pg`
        INSERT INTO ponto_parceiro_kv (key, value, updated_at)
        VALUES (${key}, ${jsonText}::jsonb, NOW())
        ON CONFLICT (key) DO UPDATE
        SET value = EXCLUDED.value, updated_at = NOW()
      `;
      return true;
    }

    const redis = getRedisConfig();
    if (redis) {
      const res = await fetch(`${redis.url}/set/${encodeURIComponent(key)}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redis.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(value),
      });
      return res.ok;
    }

    const sb = getSupabaseConfig();
    if (sb) {
      const res = await fetch(`${sb.url}/rest/v1/ponto_parceiro_kv`, {
        method: "POST",
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          "content-type": "application/json",
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify({
          key,
          value,
          updated_at: new Date().toISOString(),
        }),
      });
      return res.ok;
    }
  } catch (err) {
    console.warn("[remote-kv] Erro ao salvar estado remoto:", err);
  }
  return false;
}
