import { Img, Link, Text } from "react-email";

import { env } from "../../../env";

interface FooterProps {
  readonly origin: string;
  readonly supportLabel: string;
}

export const Footer = ({ origin, supportLabel }: FooterProps) => {
  const support = env.CONTACT_EMAIL?.trim();

  return (
    <>
      <Img
        src={`${origin}/images/logo.png`}
        alt="Wasil"
        height={45}
        className="mt-12"
      />
      {support && (
        <Text className="text-muted-foreground leading-normal">
          {supportLabel}{" "}
          <Link
            href={`mailto:${support}`}
            dir="ltr"
            className="text-muted-foreground"
          >
            {support}
          </Link>
        </Text>
      )}
      <Text className="text-muted-foreground max-w-[250px] leading-normal">
        <Link
          href={origin}
          className="text-muted-foreground"
          style={{ textDecoration: "underline" }}
        >
          {env.PRODUCT_NAME}
        </Link>
      </Text>
    </>
  );
};
