import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Sidebar } from "@/components/app/sidebar";
import { currentUser } from "@/lib/auth";
import { integrationModes } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: "Content Engine · HealthCare Direct",
  description: "AI content studio for HealthCare Direct (K) Ltd",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await currentUser();
  const modes = integrationModes();
  return (
    <html lang="en-GB" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <div className="flex min-h-screen">
          <Sidebar user={user} modes={modes.map((m) => ({ name: m.name, live: m.live, label: m.label }))} />
          <main className="min-w-0 flex-1">{children}</main>
        </div>
      </body>
    </html>
  );
}
