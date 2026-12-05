import type { Metadata } from "next";
import { Noto_Sans } from "next/font/google";
import { SecurityWatch } from "@/security/SecurityWatch";
import "./globals.css";

const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Zomato Demo",
  description: "Live building dashboard on IOsense",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${notoSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <SecurityWatch />
      </body>
    </html>
  );
}
