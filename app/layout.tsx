import type { Metadata, Viewport } from "next";
import { Cairo, Tajawal } from "next/font/google";
import { Navbar } from "@/components/Navbar";
import { MobileNav } from "@/components/MobileNav";
import { Footer } from "@/components/Footer";
import { SessionProvider } from "@/components/auth/SessionProvider";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700", "800", "900"],
  variable: "--font-cairo",
  display: "swap",
});

const tajawal = Tajawal({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700", "800", "900"],
  variable: "--font-tajawal",
  display: "swap",
});

const SITE_TITLE = "Sawad Movies — أفلام ومسلسلات بجودة عالية";
const SITE_DESCRIPTION =
  "Sawad Movies: اكتشف أحدث الأفلام والمسلسلات العربية والأجنبية والأنمي، مع تجربة مشاهدة أنيقة وخيارات متعددة.";

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined,
  title: { default: SITE_TITLE, template: "%s | Sawad Movies" },
  description: SITE_DESCRIPTION,
  applicationName: "Sawad Movies",
  manifest: "/manifest.webmanifest",
  keywords: ["Sawad Movies", "أفلام", "مسلسلات", "أنمي", "مشاهدة أونلاين", "أفلام عربية", "مسلسلات تركية"],
  authors: [{ name: "Hasan Ali (sawad)" }],
  formatDetection: { email: false, address: false, telephone: false },
  appleWebApp: { capable: true, title: "Sawad Movies", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "Sawad Movies",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "ar_IQ",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Sawad Movies" }],
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: ["/og-image.png"] },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#08080a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${cairo.variable} ${tajawal.variable}`}>
      <body>
        <a href="#main" className="skip-link">تجاوز إلى المحتوى</a>
        <SessionProvider>
          <Navbar />
          <main id="main" className="min-h-[100dvh] pb-20 md:pb-0">{children}</main>
          <Footer />
          <MobileNav />
        </SessionProvider>
        <script
        dangerouslySetInnerHTML={{
          __html:
            "if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(function(){});});}",
        }}
      />
    </body>
    </html>
  );
}
