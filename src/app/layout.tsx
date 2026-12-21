import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie · Indian Food Concierge",
  description:
    "Personalize Twiggy Genie with your diet, allergens, delivery city, and budget for safe, natural Indian food ordering.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh bg-[var(--ma-paper)] text-[var(--ma-ink)] antialiased selection:bg-[#FFE3D1] selection:text-[#1C1917]">
        {children}
      </body>
    </html>
  );
}
