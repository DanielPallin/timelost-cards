import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Timelost Cards",
  description: "Collectible cards of historical & mythical legends and lore.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-black text-slate-100 antialiased">
        <header className="border-b border-slate-800 bg-slate-950 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
            <a href="/" className="text-xl font-bold tracking-wide text-amber-300 hover:text-amber-300">
              TIMELOST CARDS
            </a>
            <nav className="flex gap-6 text-sm text-slate-300">
              <a href="/" className="hover:text-white">Store</a>
              <a href="/admin/batch" className="hover:text-white">Batch Admin</a>
              <a href="/logs" className="hover:text-white">Logs</a> 
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}