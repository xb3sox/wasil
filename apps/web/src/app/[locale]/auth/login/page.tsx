import { toInternalPath } from "@workspace/shared/utils";

import { authConfig } from "~/config/auth";
import { getConfiguredSocialProviders } from "~/lib/auth/social-providers";
import { getMetadata } from "~/lib/metadata";
import { LoginFlow } from "~/modules/auth/login";

import env from "../../../../../env.config";

export const generateMetadata = getMetadata({
  title: "auth:login.title",
});

const Login = async ({
  searchParams,
}: {
  searchParams: Promise<{
    redirectTo?: string;
    invitationId?: string;
    email?: string;
  }>;
}) => {
  const { redirectTo, invitationId, email } = await searchParams;

  return (
    <LoginFlow
      redirectTo={toInternalPath(redirectTo)}
      invitationId={invitationId}
      email={email}
      socialProviders={getConfiguredSocialProviders(
        authConfig.providers.oAuth,
        env,
      )}
    />
  );
};

export default Login;
