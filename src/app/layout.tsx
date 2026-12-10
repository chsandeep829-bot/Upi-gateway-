import type { Metadata } from "next";
import "./globals.css";
import "./premium-theme.css";
import "./app-redesign.css";
import "./workspace-upgrades.css";

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export const metadata: Metadata = {
  title: "UPI Gateway — Premium Merchant Console",
  description: "A premium UPI merchant workspace for payment links, transaction operations, API integrations and reconciliation."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
