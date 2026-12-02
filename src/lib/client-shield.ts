import { useEffect } from "react";

const SESSION_KEY = "pp_visit_session_id";
const CONVERTED_KEY = "pp_visit_converted";

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  let id = window.sessionStorage.getItem(SESSION_KEY);
  if (!id) {
    id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function getTelemetrySessionId(): string {
  return getOrCreateSessionId();
}

export function syncCadastroDraft(draft: {
  etapa: number;
  lead_nome?: string;
  lead_telefone?: string;
  lead_email?: string;
  loja_nome?: string;
  loja_cidade?: string;
  loja_uf?: string;
  lead_interesse?: string;
}): void {
  if (typeof window === "undefined") return;
  const sessionId = getOrCreateSessionId();
  if (!sessionId) return;
  fetch("/api/telemetry/draft", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId, ...draft }),
    keepalive: true,
  }).catch(() => {});
}

export function markTelemetryConverted(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(CONVERTED_KEY, "1");
  const sessionId = getOrCreateSessionId();
  if (!sessionId) return;
  fetch("/api/telemetry/exit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId, converteu: true }),
    keepalive: true,
  }).catch(() => {});
}

export function trackPixelClick(
  evento:
    | "cta_header"
    | "cta_hero"
    | "etapa_1_avancar"
    | "etapa_2_avancar"
    | "cadastro_enviado"
    | "whatsapp_click"
    | "suporte_click",
  rota = "/",
): void {
  if (typeof window === "undefined") return;
  const sessionId = getOrCreateSessionId();
  const isMobile = /Mobi|Android|iPhone/i.test(navigator.userAgent);
  const payload = JSON.stringify({
    evento,
    sessionId,
    rota,
    device: isMobile ? "mobile" : "desktop",
  });
  if (navigator.sendBeacon) {
    navigator.sendBeacon("/api/telemetry/click", new Blob([payload], { type: "application/json" }));
  } else {
    fetch("/api/telemetry/click", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }
}

export function useSiteTelemetry(rota: string): void {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sessionId = getOrCreateSessionId();
    const startMs = Date.now();
    const isMobile = /Mobi|Android|iPhone/i.test(navigator.userAgent);

    fetch("/api/telemetry/entry", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sessionId,
        rota,
        device: isMobile ? "mobile" : "desktop",
        referrer: document.referrer || "direto",
      }),
    }).catch(() => {});

    let sentExit = false;
    const sendExit = () => {
      if (sentExit) return;
      sentExit = true;
      const duracaoSegundos = Math.max(1, Math.round((Date.now() - startMs) / 1000));
      const converteu = window.sessionStorage.getItem(CONVERTED_KEY) === "1";
      const payload = JSON.stringify({ sessionId, duracaoSegundos, converteu });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/telemetry/exit",
          new Blob([payload], { type: "application/json" }),
        );
      } else {
        fetch("/api/telemetry/exit", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") sendExit();
    };

    window.addEventListener("pagehide", sendExit);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("pagehide", sendExit);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [rota]);
}

export function useAntiInspectShield(): void {
  useEffect(() => {
    if (typeof window === "undefined") return;

    // Frame-busting anti-cloning
    if (window.top !== window.self) {
      fetch("/api/telemetry/security", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rota: window.location.pathname,
          detalhe: "Tentativa de carregamento em iframe externo",
        }),
      }).catch(() => {});
    }

    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      e.preventDefault();
    };

    const onDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === "IMG") e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isDevTools =
        key === "F12" ||
        (ctrlOrMeta && e.shiftKey && ["I", "J", "C"].includes(key)) ||
        (ctrlOrMeta && ["U", "S"].includes(key));

      if (isDevTools) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("dragstart", onDragStart);
    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("dragstart", onDragStart);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);
}
