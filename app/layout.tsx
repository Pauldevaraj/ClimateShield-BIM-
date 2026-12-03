import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { ErrorReporter } from "@/components/error-reporter";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "ClimateShield BIM — Climate Risk Screening Demonstration",
  description:
    "Proof-of-concept early climate-risk screening for Malaysian federal building projects. Synthetic data only.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.className}>
      <body className="min-h-screen antialiased">
        <ErrorReporter />
        {children}
      </body>
    </html>
  );
}
