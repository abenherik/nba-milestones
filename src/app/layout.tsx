import type { Metadata } from "next";
import HeaderNav from "@/components/HeaderNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "NBA Milestones",
  description: "Track NBA player milestone progress and before-age leaderboards",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-50/40 font-sans antialiased text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
        <HeaderNav />
        <main className="mx-auto w-full max-w-6xl p-4">{children}</main>
      </body>
    </html>
  );
}
