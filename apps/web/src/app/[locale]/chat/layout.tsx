import { AppSegmentProviders } from "~/lib/providers/app-segment";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <AppSegmentProviders>
      <div className="contents" data-consent-placement="chat">
        {children}
      </div>
    </AppSegmentProviders>
  );
}
