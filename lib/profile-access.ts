export const SELF_SERVICE_NAME_EMAIL = "bankingandfinance251@gmail.com";

export function canSelfEditProfileName(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === SELF_SERVICE_NAME_EMAIL;
}
