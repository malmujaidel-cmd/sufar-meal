import "./public.css";
import type { Metadata, Viewport } from "next";
import { publicContext } from "@/server/public";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { tr } = await publicContext();
  return { title: tr.t("وجبة إفطار صائم"), robots: { index: false, follow: false } };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f6b5c" };

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const { lang, tr } = await publicContext();
  return (
    <html lang={lang} dir={tr.rtl ? "rtl" : "ltr"}>
      <body>{children}</body>
    </html>
  );
}
