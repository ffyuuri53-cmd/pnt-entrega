import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { AdminLogin } from "@/components/admin/AdminLogin";
import { useAntiInspectShield } from "@/lib/client-shield";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Painel Admin — Ponto de Coleta" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  useAntiInspectShield();
  const [status, setStatus] = useState<"checking" | "authenticated" | "unauthenticated">(
    "checking",
  );

  useEffect(() => {
    fetch("/api/admin/session")
      .then((r) => r.json() as Promise<{ authenticated?: boolean }>)
      .then((data) => setStatus(data.authenticated ? "authenticated" : "unauthenticated"))
      .catch(() => setStatus("unauthenticated"));
  }, []);

  if (status === "checking") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-ink text-xs font-semibold text-ink-foreground/80">
        Verificando sessão administrativa...
      </div>
    );
  }

  if (status === "unauthenticated") {
    return <AdminLogin onSuccess={() => setStatus("authenticated")} />;
  }

  return <AdminDashboard onLogout={() => setStatus("unauthenticated")} />;
}
