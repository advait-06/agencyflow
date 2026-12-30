import {TemplateEditor} from "@/admin/components/TemplateEditor"
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiRequest, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Store, ShieldCheck, ArrowLeft } from "lucide-react";

type Status = "pending" | "approved" | "rejected";
type Application = {
  id: string;
  shop: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  goods: string;
  submitted: string;
  status: Status;
  reason?: string;
};
const url = "/api/platform/";
const labels = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};
const input =
  "mt-1 block w-full rounded-lg border bg-white px-3 py-2.5 text-sm font-normal focus:ring-2 focus:ring-emerald-700";
function fields(names: string[]) {
  const titles: Record<string, string> = {
    shop: "Business name",
    contact: "Owner name",
    phone: "Mobile number",
    email: "Email",
    address: "Shop address in Mehkar",
    goods: "Agencies and products",
    password: "Password",
    confirm_password: "Confirm password",
    id: "Application reference",
  };
  return names.map((n) => (
    <label
      key={n}
      className={
        "text-sm font-medium " +
        (["address", "goods"].includes(n) ? "sm:col-span-2" : "")
      }
    >
      {titles[n]}
      <input
        className={input}
        name={n}
        required
        type={
          n.includes("password")
            ? "password"
            : n === "email"
              ? "email"
              : n === "phone"
                ? "tel"
                : "text"
        }
        minLength={n.includes("password") ? 12 : 2}
        maxLength={n === "shop" ? 60 : n.includes("password") ? 72 : 150}
        placeholder={
          n === "goods"
            ? "e.g. Edible oils, packaged grains"
            : n.includes("password")
              ? "At least 12 characters"
              : undefined
        }
      />
    </label>
  ));
}
export function Apply() {
  const [check, toggle] = useState(false);
  const [result, set] =
    useState<Pick<Application, "id" | "status" | "reason">>();
  const [error, warn] = useState(""),
    [busy, wait] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    warn("");
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      set(
        await apiRequest("POST", url + (check ? "status" : "register"), {
          body,
        }),
      );
    } catch (err) {
      warn(errorMessage(err));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Link to="/" className="flex items-center gap-2 text-sm">
        <ArrowLeft size={16} /> Mehkar Marketplace
      </Link>
      <section className="mt-5 overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="bg-emerald-950 p-6 text-white">
          <Store className="mb-4 text-amber-300" />
          <h1 className="text-2xl font-bold">
            {check ? "Check application status" : "Sell on Mehkar Marketplace"}
          </h1>
          <p className="mt-2 text-sm text-emerald-100">
            Your store opens only after the marketplace owner approves your
            application.
          </p>
        </div>
        <div className="p-6">
          {result ? (
            <div role="status" className="space-y-3">
              <h2 className="text-xl font-bold">{labels[result.status]}</h2>
              <p>
                {result.status === "approved"
                  ? "Your business is ready. Select it at seller sign in and use the email and password you registered with."
                  : result.status === "rejected"
                    ? result.reason
                    : "Save your reference and use it with your email to check the decision here."}
              </p>
              <p className="select-all break-all rounded-xl bg-secondary p-3 font-mono text-sm">
                {result.id}
              </p>
              {result.status === "approved" && (
                <a
                  className="block font-semibold text-primary"
                  href="/admin/login"
                >
                  Seller sign in →
                </a>
              )}
            </div>
          ) : (
            <form
              key={String(check)}
              className={"grid gap-4 " + (check ? "" : "sm:grid-cols-2")}
              onSubmit={send}
            >
              {fields(
                check
                  ? ["email", "id"]
                  : [
                      "shop",
                      "contact",
                      "phone",
                      "email",
                      "address",
                      "goods",
                      "password",
                      "confirm_password",
                    ],
              )}
              {!check && (
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Your business name and address become public after approval.
                  Use a unique password.
                </p>
              )}
              {error && (
                <p className="col-span-full text-red-700" role="alert">
                  {error}
                </p>
              )}
              <Button className="col-span-full" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : check
                    ? "Check status"
                    : "Submit for approval"}
              </Button>
            </form>
          )}
          <button
            className="mt-5 text-sm font-semibold text-emerald-800"
            onClick={() => {
              toggle(!check);
              set(undefined);
              warn("");
            }}
          >
            {check ? "New application" : "Check an existing application"}
          </button>
        </div>
      </section>
    </main>
  );
}

type Review = { items: Application[]; available: number };
type Session = { csrf_token: string };
export function SuperAdmin() {
  const [session, set] = useState<Session | null>(),
    [data, show] = useState<Review>();
  const [filter, select] = useState<Status>("pending");
  const [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const [choice, choose] = useState<{ item: Application; status: Status }>();
  const [notice, announce] = useState("");
  const [reason, explain] = useState("");
  async function refresh() {
    try {
      show(await apiRequest<Review>("GET", url + "applications"));
    } catch (e) {
      warn(errorMessage(e));
    }
  }
  useEffect(() => {
    apiRequest<Session>("GET", url + "session")
      .then(set)
      .catch(() => set(null));
  }, []);
  useEffect(() => {
    if (session) void refresh();
  }, [session]);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    warn("");
    wait(true);
    try {
      set(
        await apiRequest<Session>("POST", url + "login", {
          body: Object.fromEntries(new FormData(e.currentTarget)),
        }),
      );
    } catch (e) {
      warn(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  async function decide() {
    if (!choice || !session) return;
    wait(true);
    warn("");
    try {
      await apiRequest("PATCH", url + "applications/" + choice.item.id, {
        csrf: session.csrf_token,
        body: { status: choice.status, reason },
      });
      announce(choice.item.shop + " · " + labels[choice.status]);
      choose(undefined);
      explain("");
      await refresh();
    } catch (e) {
      warn(errorMessage(e));
    } finally {
      wait(false);
    }
  }
  const entries = data?.items.filter((a) => a.status === filter);
  return (
    <div className="min-h-screen bg-[#f5f7f4]">
      <header className="bg-emerald-950 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-5">
          <Link to="/" className="flex items-center gap-2 font-bold">
            <ShieldCheck className="text-amber-300" /> Mehkar Marketplace
          </Link>
          {session && (
            <button
              className="text-sm"
              onClick={async () => {
                try {
                  await apiRequest("POST", url + "logout", {
                    csrf: session.csrf_token,
                  });
                  location.replace("/");
                } catch (e) {
                  warn(errorMessage(e));
                }
              }}
            >
              Sign out
            </button>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-9">
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-red-50 p-3 text-red-800"
          >
            {error}
          </p>
        )}
        {session === undefined ? (
          <p>Loading…</p>
        ) : !session ? (
          <form
            onSubmit={login}
            className="mx-auto mt-12 grid max-w-sm gap-4 rounded-2xl border bg-white p-7 shadow-sm"
          >
            <h1 className="text-2xl font-bold">Super admin sign in</h1>
            <p className="text-sm text-muted-foreground">
              Marketplace owner only
            </p>
            {fields(["email", "password"])}
            <Button disabled={busy}>Sign in</Button>
          </form>
        ) : (
          <>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">
              Super admin
            </p>
            <TemplateEditor csrf={session.csrf_token}/>
            <div className="mt-2 flex items-center justify-between">
              <h1 className="text-3xl font-bold tracking-tight">
                Wholesaler applications
              </h1>
              <Button variant="outline" onClick={() => void refresh()}>
                Refresh
              </Button>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Review each business before it can sell. {data?.available} unused
              seller databases available.
            </p>
            <div className="my-6 grid grid-cols-3 gap-3">
              {(Object.keys(labels) as Status[]).map((k) => (
                <button
                  key={k}
                  aria-pressed={filter === k}
                  onClick={() => {
                    select(k);
                    choose(undefined);
                    warn("");
                  }}
                  className={
                    "rounded-xl border p-4 text-left " +
                    (filter === k
                      ? "border-emerald-900 bg-emerald-900 text-white"
                      : "bg-white")
                  }
                >
                  <span className="text-sm">{labels[k]}</span>
                  <strong className="block text-3xl">
                    {data?.items.filter((a) => a.status === k).length ?? "–"}
                  </strong>
                </button>
              ))}
            </div>
            {notice && (
              <p role="status" className="mb-4 font-semibold text-emerald-800">
                {notice}
              </p>
            )}
            {entries?.length === 0 && (
              <p className="rounded-xl border bg-white p-8 text-center">
                No {filter} applications.
              </p>
            )}
            {entries?.map((a) => (
              <article
                key={a.id}
                className="mb-4 rounded-2xl border bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold">{a.shop}</h2>
                    <p className="text-sm text-slate-500">{a.address}</p>
                  </div>
                  <span className="text-xs text-slate-500">
                    Applied{" "}
                    {new Date(a.submitted).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                </div>
                <div className="my-4 grid gap-3 border-y py-4 text-sm sm:grid-cols-3">
                  {[
                    ["Owner", a.contact],
                    ["Phone", a.phone],
                    ["Email", a.email],
                  ].map(([title, v]) => (
                    <div key={title} className="break-words">
                      <p className="text-xs text-slate-500">{title}</p>
                      {v}
                    </div>
                  ))}
                </div>
                <p className="text-sm">{a.goods}</p>
                {a.reason && (
                  <p className="mt-2 text-sm text-red-800">{a.reason}</p>
                )}
                {filter === "pending" &&
                  (choice?.item.id === a.id ? (
                    <div className="mt-4 space-y-3 rounded-xl bg-secondary p-4">
                      {choice.status === "approved" ? (
                        <p>
                          Open a seller account for {a.shop} and list its name
                          and address publicly?
                        </p>
                      ) : (
                        <label>
                          Reason shown to the applicant
                          <input
                            className={input}
                            value={reason}
                            maxLength={240}
                            onChange={(e) => explain(e.target.value)}
                          />
                        </label>
                      )}
                      <div className="flex gap-2">
                        <Button
                          disabled={
                            busy ||
                            (choice.status === "rejected" &&
                              reason.trim().length < 2)
                          }
                          onClick={decide}
                        >
                          {choice.status === "approved"
                            ? "Confirm approval"
                            : "Confirm rejection"}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => choose(undefined)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex gap-3">
                      <Button
                        disabled={busy}
                        onClick={() => {
                          choose({ item: a, status: "approved" });
                          explain("");
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        disabled={busy}
                        variant="outline"
                        className="text-red-700"
                        onClick={() => {
                          choose({ item: a, status: "rejected" });
                          explain("");
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  ))}
              </article>
            ))}
          </>
        )}
      </main>
    </div>
  );
}
