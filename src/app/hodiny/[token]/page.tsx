import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fmtDuration } from "@/lib/format";
import { hashToken } from "@/lib/mcp/auth";
import { createAdminClient } from "@/lib/supabase/admin";

// Veřejná stránka bez přihlášení: kdo má odkaz, vidí hodiny a názvy úkolů
// jednoho člověka. Co smí ven, určuje funkce public_hours_stats (0056, 0057).

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Odpracované hodiny",
  description: "Souhrn odpracovaných hodin",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type TaskSum = { title: string; seconds: number };

type Stats = {
  label: string;
  today: number;
  week: number;
  month: number;
  prev_month: number;
  months: { month: string; seconds: number }[];
  month_tasks: TaskSum[];
  days: { day: string; seconds: number; tasks: TaskSum[] }[];
};

function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("cs-CZ", {
    weekday: "short",
    day: "numeric",
    month: "numeric",
    timeZone: "Europe/Prague",
  });
}

function monthLabel(month: string): string {
  const [year, m] = month.split("-");
  return `${Number(m)}/${year}`;
}

function Bar({ seconds, max }: { seconds: number; max: number }) {
  return (
    <span aria-hidden className="block h-2 rounded-full bg-paper">
      <span
        className="block h-2 rounded-full bg-accent"
        style={{ width: `${(seconds / max) * 100}%` }}
      />
    </span>
  );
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
  const tiles = [
    { label: "Tento měsíc", seconds: stats.month },
    { label: "Dnes", seconds: stats.today },
    { label: "Tento týden", seconds: stats.week },
    { label: "Minulý měsíc", seconds: stats.prev_month },
  ];
  // měsíce před prvním záznamem by byly jen prázdné řádky
  const firstMonth = stats.months.findIndex((m) => m.seconds > 0);
  const months = firstMonth < 0 ? [] : stats.months.slice(firstMonth).reverse();
  const maxMonth = Math.max(...months.map((m) => m.seconds), 1);
  const maxDay = Math.max(...stats.days.map((d) => d.seconds), 1);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-10 lg:px-8">
      <h1 className="font-display text-2xl font-semibold">
        {stats.label} – odpracované hodiny
      </h1>

      <dl className="panel grid grid-cols-2 gap-6 p-6 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label}>
            <dt className="text-sm text-ink-soft">{t.label}</dt>
            <dd className="mt-1 font-display text-3xl font-semibold tabular-nums lg:text-4xl">
              {fmtDuration(t.seconds)}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="panel p-6">
            <h2 className="text-sm font-medium">Po měsících</h2>
            {months.length === 0 ? (
              <p className="mt-4 text-sm text-ink-soft">Zatím žádné hodiny.</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {months.map((m) => (
                  <li
                    key={m.month}
                    className="grid grid-cols-[5rem_1fr_3.5rem] items-center gap-3 text-sm"
                  >
                    <span className="text-ink-soft tabular-nums">{monthLabel(m.month)}</span>
                    <Bar seconds={m.seconds} max={maxMonth} />
                    <span className="text-right tabular-nums">{fmtDuration(m.seconds)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel p-6">
            <h2 className="text-sm font-medium">Úkoly tento měsíc</h2>
            {stats.month_tasks.length === 0 ? (
              <p className="mt-4 text-sm text-ink-soft">Zatím žádné hodiny.</p>
            ) : (
              <ul className="mt-4 divide-y divide-line text-sm">
                {stats.month_tasks.map((t) => (
                  <li key={t.title} className="flex justify-between gap-4 py-1.5">
                    <span className="min-w-0 break-words">{t.title}</span>
                    <span className="shrink-0 tabular-nums">{fmtDuration(t.seconds)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="panel p-6">
          <h2 className="text-sm font-medium">Posledních 30 dní</h2>
          <ul className="mt-4 space-y-2">
            {stats.days.map((d) => (
              <li key={d.day}>
                <div className="grid grid-cols-[5rem_1fr_3rem] items-center gap-3 text-sm">
                  <span className="text-ink-soft">{dayLabel(d.day)}</span>
                  <Bar seconds={d.seconds} max={maxDay} />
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
      </div>

      <p className="text-xs text-ink-soft">
        Hodiny a minuty z Kronosu při načtení stránky. Právě běžící měření se
        započítá až po zastavení.
      </p>
    </main>
  );
}
