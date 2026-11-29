import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Dotolia — Тоглоомоо дараагийн түвшинд", description: "Монгол хэл дээрх Dota 2 esports сургалт, видео хичээл, гишүүнчлэл." };
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="mn"><body>{children}</body></html>}
