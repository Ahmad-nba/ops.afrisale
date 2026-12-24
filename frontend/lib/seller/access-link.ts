const ACCESS_CREDENTIAL_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function captureAccessCredential(
  fragment: string,
  removeFragment: () => void,
): string | null {
  const raw = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  removeFragment();
  return ACCESS_CREDENTIAL_PATTERN.test(raw) ? raw : null;
}
