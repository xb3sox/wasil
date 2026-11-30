import { getSession } from "~/lib/auth/server";
import { SkipLink } from "~/modules/common/skip-link";
import { Footer } from "~/modules/marketing/layout/footer/footer";
import { Header } from "~/modules/marketing/layout/header/header";

export default async function MainLayout(props: { children: React.ReactNode }) {
  const session = await getSession();

  return (
    <>
      <SkipLink />
      <Header initialSession={session} />
      <main id="main" tabIndex={-1} className="w-full outline-none">
        {props.children}
      </main>
      <Footer />
    </>
  );
}
