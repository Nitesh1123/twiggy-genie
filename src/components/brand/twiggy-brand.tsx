import Link from "next/link";

export function HandiMark({
  size = 38,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="48" height="48" rx="13" fill="#C8431A" />
      <path
        d="M24 6.5L26 12.2L31.7 14.2L26 16.2L24 21.9L22 16.2L16.3 14.2L22 12.2L24 6.5Z"
        fill="#FFF4EB"
      />
      <circle cx="34.5" cy="11.5" r="1.8" fill="#F4B75E" />
      <circle cx="13.5" cy="12.5" r="1.4" fill="#F4B75E" />
      <path
        d="M14.5 23.5H33.5C34.6 23.5 35.5 24.4 35.5 25.5C35.5 26.6 34.6 27.5 33.5 27.5H14.5C13.4 27.5 12.5 26.6 12.5 25.5C12.5 24.4 13.4 23.5 14.5 23.5Z"
        fill="#F4B75E"
      />
      <path
        d="M11 26.5C9.3 26.5 8 27.8 8 29.5C8 31.2 9.3 32.5 11 32.5H12.2"
        stroke="#FFF4EB"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M37 26.5C38.7 26.5 40 27.8 40 29.5C40 31.2 38.7 32.5 37 32.5H35.8"
        stroke="#FFF4EB"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M14 27.5H34C36.4 30.2 36.8 34.6 34.4 37.9C32.4 40.6 28.5 41.8 24 41.8C19.5 41.8 15.6 40.6 13.6 37.9C11.2 34.6 11.6 30.2 14 27.5Z"
        fill="#FFF4EB"
      />
      <path
        d="M17.8 33.2C19.6 35.2 21.8 36 24 36C26.2 36 28.4 35.2 30.2 33.2"
        stroke="#C8431A"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TwiggyWordmark({
  href = "/",
  size = "md",
  subtitle,
}: {
  href?: string | null;
  size?: "sm" | "md" | "lg";
  subtitle?: string;
}) {
  const iconSize = size === "sm" ? 30 : size === "lg" ? 44 : 36;
  const textClass =
    size === "sm"
      ? "text-[1.12rem]"
      : size === "lg"
        ? "text-[1.65rem]"
        : "text-[1.16rem] sm:text-[1.42rem]";

  const content = (
    <span className="inline-flex min-w-0 items-center gap-2 select-none sm:gap-2.5">
      <HandiMark
        size={iconSize}
        className="h-8 w-8 shrink-0 rounded-[9px] shadow-xs sm:h-[38px] sm:w-[38px] sm:rounded-[10px]"
      />
      <span className="flex flex-col leading-none">
        <span
          className={`inline-flex items-baseline gap-1 font-extrabold tracking-[-0.04em] text-[var(--ma-ink)] ${textClass}`}
        >
          <span>Twiggy</span>
          <em className="font-[family-name:var(--ma-display)] italic font-semibold tracking-[-0.03em] text-[var(--ma-primary)] not-italic-[false]">
            Genie
          </em>
        </span>
        {subtitle && (
          <span className="mt-1 text-[11px] font-medium tracking-[0.04em] uppercase text-[var(--ma-muted)]">
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );

  if (!href) return content;

  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center rounded-xl py-1 pr-1 focus-visible:outline-3 focus-visible:outline-[var(--ma-focus)] focus-visible:outline-offset-3"
    >
      {content}
    </Link>
  );
}
