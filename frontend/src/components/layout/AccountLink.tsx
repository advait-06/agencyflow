import { Link } from "react-router-dom";
import { UserRound } from "lucide-react";
import { useCustomerSession } from "@/customer/session";

export function AccountLink() {
  const { status, profile } = useCustomerSession();
  if (status === "checking") return null;
  const signedIn = status === "signed-in" && profile;
  return (
    <Link
      to={signedIn ? "/account" : "/account/login"}
      className="flex shrink-0 items-center gap-2 rounded-md px-2 py-1 text-sm font-semibold hover:bg-header-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cta"
    >
      <UserRound className="h-5 w-5" aria-hidden="true" />
      <span className="hidden sm:inline">{signedIn ? `Hi, ${profile.owner_name.split(" ")[0]}` : "Sign in"}</span>
    </Link>
  );
}
