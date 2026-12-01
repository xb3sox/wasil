"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { memo } from "react";

import { useTranslation } from "@workspace/i18n";
import { toast } from "@workspace/ui-web/toast";

import {
  AvatarForm,
  AvatarFormErrorMessage,
  AvatarFormInput,
  AvatarFormPreview,
  AvatarFormRemoveButton,
} from "~/modules/common/avatar-form";
import {
  SettingsCard,
  SettingsCardContent,
  SettingsCardDescription,
  SettingsCardFooter,
  SettingsCardHeader,
  SettingsCardTitle,
} from "~/modules/common/layout/dashboard/settings-card";

import { user } from "../../lib/api";

import type { User } from "@workspace/auth";

interface EditAvatarProps {
  readonly user: User;
}

export const EditAvatar = memo<EditAvatarProps>((props) => {
  const { t } = useTranslation(["common", "auth"]);

  const router = useRouter();

  const updateUser = useMutation(user.mutations.update);

  return (
    <SettingsCard>
      <SettingsCardHeader>
        <SettingsCardTitle>{t("avatar")}</SettingsCardTitle>
        <SettingsCardDescription className="whitespace-pre-line">
          {t("account.avatar.description")}
        </SettingsCardDescription>
      </SettingsCardHeader>
      <SettingsCardContent>
        <AvatarForm
          id={props.user.id}
          scope="user"
          image={props.user.image}
          update={(image) => updateUser.mutateAsync({ image })}
        >
          <div className="relative w-fit">
            <AvatarFormInput
              onUpload={() => {
                toast.add({
                  title: t("account.avatar.update.success"),
                  type: "success",
                });
                router.refresh();
              }}
            >
              <AvatarFormPreview />
            </AvatarFormInput>

            <AvatarFormRemoveButton
              onRemove={() => {
                toast.add({
                  title: t("account.avatar.remove.success"),
                  type: "success",
                });
                router.refresh();
              }}
            />
          </div>
          <AvatarFormErrorMessage className="mt-1" />
        </AvatarForm>
      </SettingsCardContent>

      <SettingsCardFooter>{t("account.avatar.info")}</SettingsCardFooter>
    </SettingsCard>
  );
});

EditAvatar.displayName = "EditAvatar";
