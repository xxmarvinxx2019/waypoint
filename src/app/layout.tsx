import type { Metadata } from "next";
import "./globals.css";
import { FeedbackProvider } from "@/components/feedback-provider";

const siteTitle = "Waypoint | Business Management Software for Small Businesses";
const siteDescription =
  "Manage sales, inventory, purchasing, expenses, customers, and business performance in one connected workspace. Waypoint helps small businesses work with more clarity.";

export const metadata: Metadata = {
  title: {
    default: siteTitle,
    template: "%s | Waypoint",
  },
  description: siteDescription,
  applicationName: "Waypoint",
  keywords: [
    "business management software",
    "small business software",
    "inventory management software",
    "sales tracking software",
    "business analytics",
    "expense tracking for small business",
    "multi-branch business management",
    "business automation",
  ],
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "en_PH",
    siteName: "Waypoint",
    title: siteTitle,
    description: siteDescription,
  },
  twitter: {
    card: "summary",
    title: siteTitle,
    description: siteDescription,
  },
  icons: {
    icon: "/waypoint-mark.webp",
    shortcut: "/waypoint-mark.webp",
    apple: "/waypoint-mark.webp",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
