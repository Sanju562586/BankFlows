import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BankFlow · Intelligent Banking & Saga Control Plane",
  description:
    "Event-driven banking platform with customer self-service onboarding, real-time Saga orchestration, Fraud Detection Radar, and Admin Control Plane.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="light">
      <body className="min-h-screen bg-[#f8fafc] text-slate-900 antialiased selection:bg-indigo-100 selection:text-indigo-900">
        {children}
      </body>
    </html>
  );
}
