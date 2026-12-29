import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/state/States";

export default function NotFoundPage() {
  return (
    <div className="py-8">
      <EmptyState
        title="Page not found"
        description="The page you are looking for does not exist."
        action={<Button asChild><Link to="/">Go to the marketplace</Link></Button>}
      />
    </div>
  );
}
