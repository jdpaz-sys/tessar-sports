import type { Metadata } from "next";
import { DuenoShell } from "@/webapp/features/dueno/components/DuenoShell";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function DuenoLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <DuenoShell>{children}</DuenoShell>;
}
