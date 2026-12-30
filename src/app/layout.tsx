import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FitProof",
  description:
    "Checks a resume against a job post and backs every match with an exact quote.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
