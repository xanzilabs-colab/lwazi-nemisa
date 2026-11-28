import type { Metadata, Viewport } from "next";
import { AppFrame } from "@/components/AppFrame";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lwazi | Study & Work Opportunities",
  description: "Lwazi helps young South Africans discover opportunities and prepare to apply safely.",
  manifest: "/manifest.webmanifest",
  applicationName: "Lwazi",
};

export const viewport: Viewport = { themeColor: "#0E2A5C" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <AppFrame>{children}</AppFrame>
      </body>
    </html>
  );
}
