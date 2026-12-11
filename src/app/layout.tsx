import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "RudraOmniverse Social AI — From Prompt to Published",
  description:
    "AI-native social media content studio with LangGraph claim validation, explicit approval workflow, and BullMQ scheduled publishing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${jetbrainsMono.variable} h-full antialiased dark`}>
      <head>
        <link
          href="https://api.fontshare.com/v2/css?f[]=clash-display@400,500,600,700&f[]=switzer@300,400,500,600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full bg-[#0b0b0d] text-[#ece9e1] font-sans selection:bg-[#ff4d00]/30 selection:text-[#f0ede6]">
        {children}
      </body>
    </html>
  );
}
