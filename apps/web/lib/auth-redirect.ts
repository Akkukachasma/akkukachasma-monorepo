/**
 * Shared post-login redirect rules.
 *
 * Keeps `from` redirects safe (same-origin only) and role-aware so an admin
 * is never sent to a customer-only route (which `protect()` turns into a 404).
 */

const MANAGE_PREFIX = "/manage";
const CUSTOMER_PREFIXES = ["/customers", "/cart", "/checkout", "/wishlist"];

export function isManagePath(path: string): boolean {
  return path === MANAGE_PREFIX || path.startsWith(`${MANAGE_PREFIX}/`);
}

export function isCustomerPath(path: string): boolean {
  return CUSTOMER_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/** Decode and validate a `from` value. Returns null for unsafe/absolute URLs. */
export function safeInternalPath(
  from: string | null | undefined,
): string | null {
  if (!from) return null;
  try {
    const decoded = decodeURIComponent(from);
    if (
      !decoded.startsWith("/") ||
      decoded.startsWith("//") ||
      decoded.startsWith("/\\")
    ) {
      return null;
    }
    // Legacy /c/* routes map to the current customer routes.
    if (decoded.startsWith("/c/")) return decoded.slice(3);
    if (decoded === "/c") return "/";
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Resolve where to send a user after login.
 * - Honors `from` when it is safe and compatible with the user's role.
 * - Otherwise falls back to the role's home: /manage or /customers/account.
 */
export function resolvePostLoginPath(
  from: string | null | undefined,
  roles: string[],
): string {
  const isOperator = roles.includes("admin") || roles.includes("staff");
  const isCustomer = roles.includes("customer");
  const fallback = isOperator
    ? "/manage"
    : isCustomer
      ? "/customers/account"
      : "/";

  const target = safeInternalPath(from);
  if (!target) return fallback;

  if (isOperator && !isManagePath(target)) return fallback;
  if (isCustomer && !isCustomerPath(target)) return fallback;
  return target;
}
