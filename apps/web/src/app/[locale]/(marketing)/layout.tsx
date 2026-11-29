import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { Footer } from "~/modules/marketing/layout/footer/footer";
import { Header } from "~/modules/marketing/layout/header/header";

export default async function MainLayout(props: { children: React.ReactNode }) {
  const [session, { t }] = await Promise.all([
    getSession(),
    getTranslation({ ns: "marketing" }),
  ]);

  return (
    <>
      <a
        href="#main"
        className="bg-primary text-primary-foreground focus-visible:outline-ring sr-only z-50 rounded-md px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid"
      >
        {t("skipToContent")}
      </a>
      <Header initialSession={session} />
      <main id="main" tabIndex={-1} className="w-full outline-none">
        {props.children}
      </main>
      <Footer />
    </>
  );
}
