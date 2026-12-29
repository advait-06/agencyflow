import { NavLink, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useCustomerSession } from "../session";
import { cn } from "@/lib/utils";

const LINKS = [
  { to: "/account", label: "Profile", end: true },
  { to: "/account/orders", label: "My orders", end: false },
  { to: "/account/password", label: "Change password", end: false },
];

export function AccountNav() {
  const { signOut, profile } = useCustomerSession();
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
      <nav aria-label="Account" className="flex flex-wrap gap-1">
        {LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) => cn("rounded-md px-3 py-1.5 text-sm font-medium hover:bg-secondary", isActive && "bg-secondary text-primary")}
          >
            {link.label}
          </NavLink>
        ))}
      </nav>
      <div className="flex items-center gap-3">
        {profile && <span className="text-sm text-muted-foreground">{profile.owner_name}</span>}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            signOut();
            navigate("/", { replace: true });
          }}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}
