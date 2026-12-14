import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Inter } from "next/font/google";
import AnalyticsChoice from '@/components/AnalyticsChoice';
import config from "@/config";
import { absoluteUrl, defaultOgImage, siteOrigin, siteUrl } from "@/lib/seo";

// If loading a variable font, you don't need to specify the font weight
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
});

export const metadata = {
  metadataBase: siteOrigin,
  applicationName: config.appName,
  creator: "William Purnell",
  publisher: "William Purnell",
  title: {
    default: config.appName,
    template: "%s",
  },
  description: config.appDescription,
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: config.appName,
    description: config.appDescription,
    url: siteUrl,
    siteName: config.appName,
    locale: "en_GB",
    type: "website",
    images: [
      {
        url: absoluteUrl(defaultOgImage),
        width: 1200,
        height: 630,
        alt: config.appName,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: config.appName,
    description: config.appDescription,
    images: [absoluteUrl(defaultOgImage)],
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={inter.className}>
      <body className="bg-background-dark text-slate-100 min-h-screen flex flex-col">
        <AnalyticsChoice />
        <Header />
        <div className="flex-grow">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
