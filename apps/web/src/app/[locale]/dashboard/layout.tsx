import { AppSegmentProviders } from "~/lib/providers/app-segment";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AppSegmentProviders>{children}</AppSegmentProviders>;
}
