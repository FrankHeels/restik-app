import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope/wght.css";
import { Theme } from "./theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "Меню · Restik",
  description: "Справочник блюд ресторана",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  colorScheme: "light dark",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body>
        <Theme>{children}</Theme>
      </body>
    </html>
  );
}
