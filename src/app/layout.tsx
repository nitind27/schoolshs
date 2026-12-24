import type { Metadata, Viewport } from "next";
import { appFontVariables, geistSans, notoGujarati } from "@/lib/fonts";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";

export const viewport: Viewport = {
  themeColor: "#0f172a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  applicationName: "Codeat Education",
  title: {
    default: "Codeat Education",
    template: "%s · Codeat Education",
  },
  description:
    "Codeat Education — multi-school platform for scholarship, results, accounting, certificates and role-based portals",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Codeat Edu",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { url: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/pwa/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="gu" suppressHydrationWarning className={`${appFontVariables} h-full antialiased locale-gu`}>
      <body suppressHydrationWarning className={`${geistSans.className} ${notoGujarati.className} min-h-full`}>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var k="shs_locale_v3",e="shs_locale_explicit";localStorage.removeItem("shs_locale");localStorage.removeItem("shs_locale_v2");var explicit=localStorage.getItem(e)==="1";var stored=localStorage.getItem(k);var loc=(explicit&&(stored==="en"||stored==="gu"))?stored:"gu";if(!explicit){localStorage.setItem(k,"gu");loc="gu";}document.documentElement.lang=loc==="gu"?"gu":"en";document.documentElement.classList.add(loc==="gu"?"locale-gu":"locale-en");document.documentElement.classList.remove(loc==="gu"?"locale-en":"locale-gu");var theme=localStorage.getItem("shs_theme");var themes={forest:1,navy:1,royal:1,ocean:1,burgundy:1,copper:1,plum:1,jade:1};if(theme&&themes[theme])document.documentElement.setAttribute("data-theme",theme);}catch(err){}})();`,
          }}
        />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
