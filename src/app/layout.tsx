import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans, Quicksand } from "next/font/google";
import { SakuraBackdrop } from "@/components/SakuraBackdrop";
import "./globals.css";

const bodyFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  weight: ["400", "500", "600", "700"],
});

const displayFont = Quicksand({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["600", "700"],
});

const monoFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "PersonalLink",
  description: "Private bookmarks and clipboard",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FDF7FA" },
    { media: "(prefers-color-scheme: dark)", color: "#15101D" },
  ],
};

// Runs before paint to apply saved light/dark preference without a flash.
const themeInitScript = `try{var t=localStorage.getItem('pl_theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${bodyFont.variable} ${displayFont.variable} ${monoFont.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <SakuraBackdrop />
        <div className="app-shell">{children}</div>
      </body>
    </html>
  );
}
