import type { Metadata } from "next";
import "./globals.css";
import { FeedbackProvider } from "@/components/feedback-provider";
export const metadata: Metadata = { icons: { icon: "/waypoint-mark.webp", shortcut: "/waypoint-mark.webp", apple: "/waypoint-mark.webp" }, title: "Waypoint | Understand your business. Move it forward.", description: "Connect your business data, understand performance, and automate repetitive work with Waypoint." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body><FeedbackProvider>{children}</FeedbackProvider></body></html>; }
