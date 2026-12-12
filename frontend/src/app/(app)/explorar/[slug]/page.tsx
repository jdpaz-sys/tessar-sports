import type { Metadata } from "next";
import { Suspense } from "react";
import { FichaComplejo, FichaSkeleton } from "@/webapp/features/publico/FichaComplejo";

export const metadata: Metadata = {
  title: { absolute: "Complejo deportivo | Tessar Sports" },
};

type ComplejoPageProps = { params: Promise<{ slug: string }> };

async function Ficha({ params }: ComplejoPageProps) {
  const { slug } = await params;
  return <FichaComplejo key={slug} slug={slug} />;
}

export default function ComplejoPage({ params }: ComplejoPageProps) {
  return (
    <Suspense fallback={<FichaSkeleton />}>
      <Ficha params={params} />
    </Suspense>
  );
}
