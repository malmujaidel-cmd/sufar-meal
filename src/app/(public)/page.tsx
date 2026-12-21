import { MealPage } from "./meal-page";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <MealPage supplier={null} searchParams={await searchParams} />;
}
