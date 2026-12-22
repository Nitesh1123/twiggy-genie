import { TwiggyWordmark } from "@/components/brand/twiggy-brand";

export default function Loading() {
  return (
    <div
      className="min-h-dvh bg-[var(--ma-paper)]"
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">Loading Twiggy Genie preferences…</span>
      <header className="border-b border-[var(--ma-border)] bg-[#FFFDF9]">
        <div className="wrap flex min-h-[72px] items-center justify-between gap-2">
          <TwiggyWordmark href={null} size="md" />
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden h-9 w-24 animate-pulse rounded-full bg-[#ECE5DA] sm:block" />
            <div className="h-10 w-20 animate-pulse rounded-full bg-[#DFD7CA] sm:w-24" />
          </div>
        </div>
      </header>

      <main className="wrap py-8 sm:py-10">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="h-10 w-full max-w-72 animate-pulse rounded-xl bg-[#EAE2D6]" />
            <div className="h-5 w-full max-w-96 animate-pulse rounded-lg bg-[#EFE8DE]" />
          </div>
          <div className="hidden h-28 w-64 shrink-0 animate-pulse rounded-2xl bg-[#F4ECE1] sm:block" />
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[1.05fr_1fr]">
          <div className="panel min-w-0 space-y-6">
            <div className="flex items-center justify-between gap-2">
              <div className="h-6 w-36 max-w-[60%] animate-pulse rounded-lg bg-[#EAE2D6] sm:w-44" />
              <div className="h-8 w-16 shrink-0 animate-pulse rounded-full bg-[#F2ECE3] sm:w-20" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-12 animate-pulse rounded-xl bg-[#F3EDE4]" />
              <div className="h-12 animate-pulse rounded-xl bg-[#F3EDE4]" />
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-xl bg-[#F3EDE4]"
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-10 w-20 animate-pulse rounded-full bg-[#F3EDE4]"
                />
              ))}
            </div>
            <div className="h-14 animate-pulse rounded-xl bg-[#EFE8DE]" />
            <div className="h-12 animate-pulse rounded-xl bg-[#E8C5B8]" />
          </div>

          <div className="min-w-0 space-y-4 rounded-[22px] border border-[#F3DCC7] bg-[var(--ma-tint)] p-4 sm:p-6">
            <div className="h-6 w-full max-w-56 animate-pulse rounded-lg bg-[#F0DFCE]" />
            <div className="flex gap-4 border-b border-[#EDD6C2] pb-3 sm:gap-6">
              <div className="h-5 w-20 animate-pulse rounded-md bg-[#EBD3BE] sm:w-24" />
              <div className="h-5 w-20 animate-pulse rounded-md bg-[#F2E3D4] sm:w-24" />
            </div>
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="flex min-w-0 items-center gap-3 rounded-2xl bg-white p-3 sm:gap-4 sm:p-3.5"
              >
                <div className="h-16 w-16 shrink-0 animate-pulse rounded-xl bg-[#EFE7DC] sm:h-20 sm:w-20" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-5 w-4/5 max-w-40 animate-pulse rounded-md bg-[#ECE4D8]" />
                  <div className="h-4 w-full max-w-52 animate-pulse rounded-md bg-[#F4EEE6]" />
                  <div className="h-4 w-3/5 max-w-36 animate-pulse rounded-md bg-[#F4EEE6]" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
