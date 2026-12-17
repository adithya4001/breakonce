import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BreakOnce | Self-Learning Incident Memory Agent",
  description:
    "Break once, fix forever. An incident response agent powered by Hindsight agent memory that recalls verified runbooks and blocks failed anti-patterns.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased min-h-screen bg-slate-950 text-slate-100">
        {children}
      </body>
    </html>
  );
}
