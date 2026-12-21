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
        <div className="wrap flex min-h-[72px] items-center justify-between">
          <TwiggyWordmark href={null} size="md" />
          <div className="flex items-center gap-3">
            <div className="h-9 w-24 animate-pulse rounded-full bg-[#ECE5DA]" />
            <div className="h-10 w-24 animate-pulse rounded-full bg-[#DFD7CA]" />
          </div>
        </div>
      </header>

      <main className="wrap py-8 sm:py-10">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-3">
            <div className="h-10 w-72 max-w-full animate-pulse rounded-xl bg-[#EAE2D6]" />
            <div className="h-5 w-96 max-w-full animate-pulse rounded-lg bg-[#EFE8DE]" />
          </div>
          <div className="hidden h-28 w-64 animate-pulse rounded-2xl bg-[#F4ECE1] sm:block" />
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[1.05fr_1fr]">
          <div className="panel space-y-6">
            <div className="flex items-center justify-between">
              <div className="h-6 w-44 animate-pulse rounded-lg bg-[#EAE2D6]" />
              <div className="h-8 w-20 animate-pulse rounded-full bg-[#F2ECE3]" />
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

          <div className="rounded-[22px] border border-[#F3DCC7] bg-[var(--ma-tint)] p-6 space-y-4">
            <div className="h-6 w-56 animate-pulse rounded-lg bg-[#F0DFCE]" />
            <div className="flex gap-6 border-b border-[#EDD6C2] pb-3">
              <div className="h-5 w-24 animate-pulse rounded-md bg-[#EBD3BE]" />
              <div className="h-5 w-24 animate-pulse rounded-md bg-[#F2E3D4]" />
            </div>
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-4 rounded-2xl bg-white p-3.5"
              >
                <div className="h-20 w-20 shrink-0 animate-pulse rounded-xl bg-[#EFE7DC]" />
                <div className="flex-1 space-y-2">
                  <div className="h-5 w-40 animate-pulse rounded-md bg-[#ECE4D8]" />
                  <div className="h-4 w-52 animate-pulse rounded-md bg-[#F4EEE6]" />
                  <div className="h-4 w-36 animate-pulse rounded-md bg-[#F4EEE6]" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
