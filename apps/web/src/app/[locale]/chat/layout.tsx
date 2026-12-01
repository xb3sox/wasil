import { APP_NAMESPACES } from "~/lib/providers/namespaces";
import { SegmentTranslations } from "~/lib/providers/translations";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <SegmentTranslations namespaces={APP_NAMESPACES}>
      {children}
    </SegmentTranslations>
  );
}
