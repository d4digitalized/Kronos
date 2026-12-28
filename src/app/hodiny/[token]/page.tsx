import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtDuration } from "@/lib/format";
import { hashToken } from "@/lib/mcp/auth";
import { createAdminClient } from "@/lib/supabase/admin";

// Veřejná stránka bez přihlášení: kdo má odkaz, vidí hodiny a názvy úkolů
// jednoho člověka. Co smí ven, určuje funkce public_hours_*
// (migrace 0056–0058). Měsíc se vybírá v adrese: ?m=YYYY-MM.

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
};

type MonthDetail = {
  tasks: TaskSum[];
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
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("cs-CZ", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Prague",
  });
}

function MonthArrow({
  href,
  label,
  children,
}: {
  href: string | null;
  label: string;
  children: string;
}) {
  if (!href) {
    return (
      <span aria-hidden className="btn-ghost opacity-30">
        {children}
      </span>
    );
  }
  return (
    <Link href={href} scroll={false} prefetch={false} aria-label={label} className="btn-ghost">
      {children}
    </Link>
  );
}

function Bar({ seconds, max }: { seconds: number; max: number }) {
  return (
    <span aria-hidden className="block h-2 rounded-full bg-ink/5">
      <span
        className="block h-2 rounded-full bg-accent"
        style={{ width: `${(seconds / max) * 100}%` }}
      />
    </span>
  );
}

export default async function PublicHoursPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ m?: string | string[] }>;
}) {
  const { token } = await params;
  const { m: wanted } = await searchParams;
  const admin = createAdminClient();
  const p_hash = hashToken(token);
  const { data, error } = await admin.rpc("public_hours_stats", { p_hash });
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

  // neznámý měsíc v adrese = aktuální
  const current = stats.months[stats.months.length - 1].month;
  const selected = months.find((m) => m.month === wanted)?.month ?? current;
  const index = months.findIndex((m) => m.month === selected);
  const monthHref = (month: string | undefined) =>
    month ? `/hodiny/${token}?m=${month}` : null;

  const detailRes = await admin.rpc("public_hours_month", {
    p_hash,
    p_month: `${selected}-01`,
  });
  if (detailRes.error || !detailRes.data) throw new Error("Hodiny se nepodařilo načíst.");
  const detail = detailRes.data as MonthDetail;
  const maxDay = Math.max(...detail.days.map((d) => d.seconds), 1);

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
              <ul className="-mx-2 mt-3 space-y-0.5">
                {months.map((m) => (
                  <li key={m.month}>
                    <Link
                      href={`/hodiny/${token}?m=${m.month}`}
                      scroll={false}
                      prefetch={false}
                      aria-current={m.month === selected ? "true" : undefined}
                      className={`grid grid-cols-[7rem_1fr_3.5rem] items-center gap-3 rounded-lg px-2 py-1.5 text-sm ${
                        m.month === selected ? "bg-accent-soft font-medium" : "hover:bg-paper"
                      }`}
                    >
                      <span>{monthLabel(m.month)}</span>
                      <Bar seconds={m.seconds} max={maxMonth} />
                      <span className="text-right tabular-nums">{fmtDuration(m.seconds)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel p-6">
            <h2 className="text-sm font-medium">Úkoly – {monthLabel(selected)}</h2>
            {detail.tasks.length === 0 ? (
              <p className="mt-4 text-sm text-ink-soft">Zatím žádné hodiny.</p>
            ) : (
              <ul className="mt-4 divide-y divide-line text-sm">
                {detail.tasks.map((t) => (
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
          <div className="-my-1.5 flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium">Dny – {monthLabel(selected)}</h2>
            <div className="-mr-3 flex">
              <MonthArrow href={monthHref(months[index + 1]?.month)} label="Předchozí měsíc">
                ←
              </MonthArrow>
              <MonthArrow
                href={index > 0 ? monthHref(months[index - 1].month) : null}
                label="Další měsíc"
              >
                →
              </MonthArrow>
            </div>
          </div>
          <ul className="mt-4 space-y-2">
            {detail.days.map((d) => (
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
