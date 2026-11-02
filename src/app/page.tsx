import { cookies } from "next/headers";
import AppRoot from "@/components/app/app-root";

/**
 * Server component: the saved UI language is stored in a cookie (wasil_lang)
 * so SSR renders the correct lang/dir/strings on the first paint — the
 * previous localStorage-only restore produced an Arabic-RTL flash for every
 * saved-EN visitor and was undone by the provider's mount effect.
 */
export default async function Page() {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const initialLang: "ar" | "en" = saved === "en" ? "en" : "ar";
  return <AppRoot initialLang={initialLang} />;
}
