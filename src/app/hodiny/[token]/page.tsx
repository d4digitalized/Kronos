import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fmtDuration } from "@/lib/format";
import { hashToken } from "@/lib/mcp/auth";
import { createAdminClient } from "@/lib/supabase/admin";

// Veřejná stránka bez přihlášení: kdo má odkaz, vidí hodiny a názvy úkolů
// jednoho člověka. Co smí ven, určuje funkce public_hours_stats (migrace 0056).

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Odpracované hodiny",
  description: "Souhrn odpracovaných hodin",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Stats = {
  label: string;
  today: number;
  week: number;
  month: number;
  prev_month: number;
  days: {
    day: string;
    seconds: number;
    tasks: { title: string; seconds: number }[];
  }[];
};

function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("cs-CZ", {
    weekday: "short",
    day: "numeric",
    month: "numeric",
    timeZone: "Europe/Prague",
  });
}

export default async function PublicHoursPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const { data, error } = await createAdminClient().rpc("public_hours_stats", {
    p_hash: hashToken(token),
  });
  if (error) throw new Error("Hodiny se nepodařilo načíst.");
  if (!data) notFound();

  const stats = data as Stats;
  const max = Math.max(...stats.days.map((d) => d.seconds), 1);
  const tiles = [
    { label: "Dnes", seconds: stats.today },
    { label: "Tento týden", seconds: stats.week },
    { label: "Minulý měsíc", seconds: stats.prev_month },
  ];

  return (
    <main className="mx-auto w-full max-w-xl space-y-6 px-4 py-10">
      <h1 className="font-display text-2xl font-semibold">
        {stats.label} – odpracované hodiny
      </h1>

      <section className="panel p-6">
        <p className="text-sm text-ink-soft">Tento měsíc</p>
        <p className="mt-1 font-display text-5xl font-semibold tabular-nums">
          {fmtDuration(stats.month)} <span className="text-2xl text-ink-soft">h</span>
        </p>
        <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-line pt-4">
          {tiles.map((t) => (
            <div key={t.label}>
              <dt className="text-xs text-ink-soft">{t.label}</dt>
              <dd className="mt-0.5 text-lg font-medium tabular-nums">
                {fmtDuration(t.seconds)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="panel p-6">
        <h2 className="text-sm font-medium">Posledních 14 dní</h2>
        <ul className="mt-4 space-y-2">
          {stats.days.map((d) => (
            <li key={d.day}>
              <div className="grid grid-cols-[5rem_1fr_3rem] items-center gap-3 text-sm">
              <span className="text-ink-soft">{dayLabel(d.day)}</span>
              <span aria-hidden className="h-2 rounded-full bg-paper">
                <span
                  className="block h-2 rounded-full bg-accent"
                  style={{ width: `${(d.seconds / max) * 100}%` }}
                />
              </span>
              <span className="text-right tabular-nums">
                {d.seconds > 0 ? fmtDuration(d.seconds) : "–"}
              </span>
              </div>
              {d.tasks.length > 0 && (
                <ul className="mt-1 mb-3 space-y-0.5 pl-[5.75rem] text-xs text-ink-soft">
                  {d.tasks.map((t) => (
                    <li key={t.title} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{t.title}</span>
                      <span className="shrink-0 tabular-nums">{fmtDuration(t.seconds)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>

      <p className="text-xs text-ink-soft">
        Hodiny a minuty z Kronosu při načtení stránky. Právě běžící měření se
        započítá až po zastavení.
      </p>
    </main>
  );
}
