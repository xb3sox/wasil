/**
 * The company identity shown in the marketing footer. It reuses the seller
 * variables that tax invoices use (`ZATCA_SELLER_*`) and the support inbox
 * (`CONTACT_EMAIL`), so the owner sets each fact once. Unset values are null
 * and the footer leaves them out.
 */
export interface CompanyEnv {
  ZATCA_SELLER_NAME_AR?: string;
  ZATCA_SELLER_NAME_EN?: string;
  ZATCA_SELLER_CR_NUMBER?: string;
  ZATCA_SELLER_VAT_NUMBER?: string;
  ZATCA_SELLER_ADDRESS_LINE_1?: string;
  ZATCA_SELLER_ADDRESS_LINE_2?: string;
  ZATCA_SELLER_CITY?: string;
  ZATCA_SELLER_POSTAL_CODE?: string;
  CONTACT_EMAIL?: string;
}

export interface CompanyIdentity {
  legalName: string | null;
  crNumber: string | null;
  vatNumber: string | null;
  address: string | null;
  supportEmail: string | null;
}

const clean = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

export const getCompanyIdentity = (
  source: CompanyEnv,
  locale: string,
): CompanyIdentity => {
  const nameAr = clean(source.ZATCA_SELLER_NAME_AR);
  const nameEn = clean(source.ZATCA_SELLER_NAME_EN);
  const cityLine = [
    clean(source.ZATCA_SELLER_CITY),
    clean(source.ZATCA_SELLER_POSTAL_CODE),
  ]
    .filter(Boolean)
    .join(" ");
  const addressParts = [
    clean(source.ZATCA_SELLER_ADDRESS_LINE_1),
    clean(source.ZATCA_SELLER_ADDRESS_LINE_2),
    cityLine || null,
  ].filter((part): part is string => part !== null);

  return {
    legalName: locale === "en" ? (nameEn ?? nameAr) : (nameAr ?? nameEn),
    crNumber: clean(source.ZATCA_SELLER_CR_NUMBER),
    vatNumber: clean(source.ZATCA_SELLER_VAT_NUMBER),
    address: addressParts.length
      ? addressParts.join(locale === "en" ? ", " : "، ")
      : null,
    supportEmail: clean(source.CONTACT_EMAIL),
  };
};
