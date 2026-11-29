import { getMetadata } from "~/lib/metadata";
import { Hero } from "~/modules/marketing/home/hero";

export const generateMetadata = getMetadata({
  description: "marketing:product.description",
});

export default function HomePage() {
  return <Hero />;
}
