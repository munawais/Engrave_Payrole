import type { Metadata } from "next";
import "./globals.css";
import ClientReady from "./client-ready";

export const metadata: Metadata = {
  title: { default: "Engrave On Payrole · A better way to payday", template: "%s · Engrave On Payrole" },
  description: "A thoughtful workspace for your people, hours, and Canadian payroll. Make room for a better payday with Engrave On Payrole.",
  icons: { icon: { url: "/engrave-mark.svg", type: "image/svg+xml" } },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col"><ClientReady>{children}</ClientReady></body>
    </html>
  );
}