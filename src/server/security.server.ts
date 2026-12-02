import crypto from "node:crypto";
import {
  recordSecurityEvent,
  verifyAndTouchUniqueAccessKey,
  type SecurityEvent,
} from "./store.server";

const FALLBACK_DEV_SECRET = crypto.randomBytes(32).toString("hex");

function getSessionSecret(): string {
  return process.env["SESSION_SECRET"] || FALLBACK_DEV_SECRET;
}

export function extractClientIp(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "unknown";
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  return "127.0.0.1";
}

export function hashIp(ip: string): string {
  return crypto.createHmac("sha256", getSessionSecret()).update(ip).digest("hex").slice(0, 16);
}

const CLONER_AND_SCANNER_UAS = [
  "httrack",
  "webcopier",
  "sitesucker",
  "teleport",
  "offline explorer",
  "cyotek",
  "webzip",
  "grabweb",
  "blackwidow",
  "wget",
  "curl/",
  "python-requests",
  "scrapy",
  "libwww-perl",
  "nikto",
  "sqlmap",
  "nmap",
  "masscan",
  "gobuster",
  "dirbuster",
  "nuclei",
  "wpscan",
  "acunetix",
  "nessus",
  "havij",
];

const SUSPICIOUS_PATH_PATTERNS = [
  /\/\.env/i,
  /\/\.git/i,
  /\/\.htaccess/i,
  /\/wp-admin/i,
  /\/wp-login/i,
  /\/phpmyadmin/i,
  /\/etc\/passwd/i,
  /\/actuator/i,
  /\/cgi-bin/i,
  /\/xmlrpc\.php/i,
  /\/server-status/i,
  /\/admin(\/|$)/i,
  /\.\.[/\\]/,
  /%2e%2e/i,
  /<script/i,
];

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();
const bannedIps = new Map<string, number>();
const failedLogins = new Map<string, { count: number; resetAt: number }>();

export function resetSecurityStateForTests(): void {
  rateBuckets.clear();
  bannedIps.clear();
  failedLogins.clear();
}

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= maxRequests;
}

export function banIp(ipHash: string, durationMs = 15 * 60 * 1000): void {
  bannedIps.set(ipHash, Date.now() + durationMs);
}

export function isIpBanned(ipHash: string): boolean {
  const until = bannedIps.get(ipHash);
  if (!until) return false;
  if (Date.now() > until) {
    bannedIps.delete(ipHash);
    return false;
  }
  return true;
}

export function recordFailedAdminLogin(ipHash: string): { locked: boolean; remaining: number } {
  const now = Date.now();
  const entry = failedLogins.get(ipHash);
  if (!entry || now > entry.resetAt) {
    failedLogins.set(ipHash, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return { locked: false, remaining: 4 };
  }
  entry.count += 1;
  if (entry.count >= 5) {
    banIp(ipHash, 15 * 60 * 1000);
    return { locked: true, remaining: 0 };
  }
  return { locked: false, remaining: 5 - entry.count };
}

export function clearFailedAdminLogin(ipHash: string): void {
  failedLogins.delete(ipHash);
}

export type SecurityCheckResult =
  | { allowed: true; ipHash: string }
  | { allowed: false; status: number; reason: string; event: SecurityEvent };

export function inspectRequestSecurity(request: Request): SecurityCheckResult {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const ip = extractClientIp(request);
  const ipHash = hashIp(ip);

  if (isIpBanned(ipHash)) {
    const event = recordSecurityEvent({
      tipo: "rate_limit",
      severidade: "alta",
      ipHash,
      rota: pathname,
      detalhe: "Requisição de IP temporariamente bloqueado",
      bloqueado: true,
    });
    return { allowed: false, status: 429, reason: "Acesso temporariamente bloqueado.", event };
  }

  const ua = (request.headers.get("user-agent") ?? "").toLowerCase();
  if (CLONER_AND_SCANNER_UAS.some((sig) => ua.includes(sig))) {
    banIp(ipHash, 30 * 60 * 1000);
    const event = recordSecurityEvent({
      tipo: "scanner_bot",
      severidade: "critica",
      ipHash,
      rota: pathname,
      detalhe: `User-Agent bloqueado: ${ua.slice(0, 80)}`,
      bloqueado: true,
    });
    return { allowed: false, status: 403, reason: "Acesso negado.", event };
  }

  const fullTarget = `${pathname}${url.search}`;
  if (SUSPICIOUS_PATH_PATTERNS.some((rx) => rx.test(fullTarget))) {
    banIp(ipHash, 30 * 60 * 1000);
    const event = recordSecurityEvent({
      tipo: "path_probe",
      severidade: "critica",
      ipHash,
      rota: pathname.slice(0, 120),
      detalhe: `Tentativa de varredura de rota sensível`,
      bloqueado: true,
    });
    return { allowed: false, status: 403, reason: "Rota protegida.", event };
  }

  const isCadastroPost = pathname === "/api/cadastros" && request.method === "POST";
  const burstOk = checkRateLimit(`burst:${ipHash}`, 35, 5_000);
  const limitOk =
    burstOk &&
    (isCadastroPost
      ? checkRateLimit(`cad:${ipHash}`, 8, 60_000)
      : checkRateLimit(`gen:${ipHash}`, 150, 60_000));

  if (!limitOk) {
    const strikesOk = checkRateLimit(`ddos_strike:${ipHash}`, 3, 120_000);
    if (!strikesOk) {
      banIp(ipHash, 15 * 60 * 1000);
    }
    const event = recordSecurityEvent({
      tipo: "rate_limit",
      severidade: !strikesOk ? "critica" : "media",
      ipHash,
      rota: pathname,
      detalhe: !burstOk
        ? "Rajada DDoS detectada (excesso em 5s)"
        : isCadastroPost
          ? "Excesso de envios de cadastro"
          : "Excesso de requisições por minuto",
      bloqueado: true,
    });
    return {
      allowed: false,
      status: 429,
      reason: "Muitas requisições. Aguarde um instante.",
      event,
    };
  }

  return { allowed: true, ipHash };
}

export function verifySameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;

  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");

  if (!host) return false;
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.delete("X-Powered-By");
  headers.delete("Server");
  headers.set("X-Frame-Options", "DENY");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  headers.set("X-XSS-Protection", "0");
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      "connect-src 'self' https://viacep.com.br",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const ADMIN_COOKIE_NAME = "pp_admin_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export function verifyAdminKey(provided: string): boolean {
  if (!provided) return false;
  const expected = process.env["ADMIN_ACCESS_KEY"] || "";
  if (expected) {
    const a = crypto.createHash("sha256").update(provided, "utf8").digest();
    const b = crypto.createHash("sha256").update(expected, "utf8").digest();
    if (crypto.timingSafeEqual(a, b)) return true;
  }
  return verifyAndTouchUniqueAccessKey(provided);
}

export function createAdminSessionCookie(isHttps: boolean): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ role: "admin", exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  const token = `${payload}.${sig}`;
  const secureFlag = isHttps ? "; Secure" : "";
  return `${ADMIN_COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secureFlag}`;
}

export function clearAdminSessionCookie(): string {
  return `${ADMIN_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
}

export function verifyAdminSession(request: Request): boolean {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const match = new RegExp(`(?:^|;\\s*)${ADMIN_COOKIE_NAME}=([^;]+)`).exec(cookieHeader);
  const token = match?.[1];
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === "admin" && typeof decoded.exp === "number" && Date.now() < decoded.exp;
  } catch {
    return false;
  }
}
