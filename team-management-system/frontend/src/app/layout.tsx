import type { Metadata, Viewport } from "next";
import { SessionProvider } from "@/components/session";
import { AppShell } from "@/components/shell";
import { ToastProvider } from "@/components/ui";
import "./globals.css";
import "./minimal-mode.css";
import { MINIMAL_HEAD_SCRIPT } from "@/lib/minimalModeScript";

export const metadata: Metadata = { title: "Team OS", description: "Team Management System" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Applies the saved/system theme before paint to avoid a flash.
const themeScript = `try{var t=localStorage.getItem('tms-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript + MINIMAL_HEAD_SCRIPT }} /></head>
      <body>
        <SessionProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
