import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "From the Gym",
  description: "Your gym keeps a diary about you.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
