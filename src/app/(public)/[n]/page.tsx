import { notFound } from "next/navigation";
import { MealPage } from "../meal-page";

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ n: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { n } = await params;
  if (!/^[1-8]$/.test(n)) notFound();
  return <MealPage supplier={Number(n)} searchParams={await searchParams} />;
}
