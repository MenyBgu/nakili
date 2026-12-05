import type { Metadata, Viewport } from "next";
import { SiteFooter } from "@/components/site-footer";
import "./globals.css";

const description = "ניהול בית, קניות, סידורים וניקיון לכל בני הבית, בשבוע אחד ברור.";
const metadataBase = new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase,
  title: "ארגני-לי | ארגון ומשימות לבית",
  description,
  applicationName: "ארגני-לי",
  appleWebApp: {
    capable: true,
    title: "ארגני-לי",
    statusBarStyle: "default",
  },
  openGraph: {
    title: "ארגני-לי — הבית מסודר, בלי לזכור הכול",
    description,
    siteName: "ארגני-לי",
    locale: "he_IL",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ארגני-לי — הבית מסודר, בלי לזכור הכול",
    description,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f5f7f2",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="he" dir="rtl">
      <body>
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
