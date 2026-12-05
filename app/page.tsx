"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { Members, type MembersData } from "./members";
import { connect } from "@/lib/db";

type House = { id: string; name: string; inviteCode: string };
type Item = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  expiresOn: string | null;
};
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
}
function localDate(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
function dateLabel(date: string | null) {
  if (!date) return "No date";
  if (date === localDate(0)) return "Due today";
  return (
    (date < localDate(0) ? "Overdue · " : "Due ") +
    new Date(date + "T12:00:00").toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    })
  );
}
type Client = ReturnType<typeof connect>;
export default function Home() {
  const [client, setClient] = useState<Client | null>(null),
    [session, setSession] = useState<Session | null>(null);
  const [signup, setSignup] = useState(false),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      const db = connect();
      setClient(db);
      const { data } = db.auth.onAuthStateChange((_event, s) => setSession(s));
      return () => data.subscription.unsubscribe();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }, []);
  async function auth(e: FormEvent<HTMLFormElement>) {
    const f = fields(e);
    if (!client) return;
    setBusy(true);
    setMsg("");
    try {
      const credentials = {
        email: String(f.email),
        password: String(f.password),
      };
      const result = signup
        ? await client.auth.signUp({
            ...credentials,
            options: { data: { display_name: String(f.name).trim() } },
          })
        : await client.auth.signInWithPassword(credentials);
      if (result.error) throw result.error;
      if (signup && !result.data.session)
        setMsg("Check your email to confirm your account, then sign in.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header>
        <b className="brand">
          Shelf Life<span>.</span>
        </b>
        {session && client && (
          <button
            className="quiet"
            onClick={async () => {
              const { error } = await client.auth.signOut();
              setMsg(error?.message || "");
            }}
          >
            Sign out
          </button>
        )}
      </header>
      {session ? (
        <Kitchen key={session.user.id} session={session} />
      ) : (
        <main className="auth">
          <section>
            <p className="kicker">Shared grocery inventory</p>
            <h1>
              Your household
              <br />
              fridge.
            </h1>
            <p>
              See what’s at home, record what you use, and keep track of what
              expires next.
            </p>
          </section>
          <form className="panel" onSubmit={auth}>
            <h2>{signup ? "Create an account" : "Welcome back"}</h2>
            {signup && (
              <label>
                Display name
                <input name="name" required maxLength={100} />
              </label>
            )}
            <label>
              Email
              <input type="email" name="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                autoComplete={signup ? "new-password" : "current-password"}
                minLength={signup ? 6 : 1}
                required
              />
            </label>
            <button disabled={busy || !client}>
              {signup ? "Create account" : "Sign in"}
            </button>
            <button
              className="quiet"
              type="button"
              onClick={() => {
                setSignup(!signup);
                if (client) setMsg("");
              }}
            >
              {signup
                ? "Already registered? Sign in"
                : "New here? Create an account"}
            </button>
          </form>
        </main>
      )}
      {msg && (
        <p className="notice" role="status">
          {msg}
        </p>
      )}
    </>
  );
}
function Kitchen({ session }: { session: Session }) {
  const [members, setMembers] = useState<MembersData | null>(null);
  const [houses, setHouses] = useState<House[]>([]),
    [house, setHouse] = useState<House | null>(null),
    [items, setItems] = useState<Item[]>([]);
  const [q, search] = useState(""),
    [soon, setSoon] = useState(false),
    [adding, setAdding] = useState(false),
    [using, setUsing] = useState("");
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  async function api(url: string, body?: unknown) {
    const r = await fetch("/api/" + url, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    return data;
  }
  useEffect(() => {
    let current = true;
    api("households")
      .then((d) => {
        if (current) setHouses(d.households);
      })
      .catch((e) => {
        if (current) setMsg(e.message);
      });
    return () => {
      current = false;
    };
  }, [session.access_token]);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMsg("");
    try {
      await work();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function open(id: string) {
    const [h, stock] = await Promise.all([
      api("households/" + id),
      api("households/" + id + "/items"),
    ]);
    setMembers(null);
    setHouse(h);
    setItems(stock.items);
    setAdding(false);
    setUsing("");
    setSoon(false);
    search("");
  }
  async function reload(id: string) {
    setItems((await api("households/" + id + "/items")).items);
  }
  const visible = items.filter(
    (i) =>
      i.name.toLowerCase().includes(q.toLowerCase()) &&
      (!soon || (i.expiresOn && i.expiresOn <= localDate(3))),
  );
  if (soon) visible.sort((a, b) => a.expiresOn!.localeCompare(b.expiresOn!));
  return (
    <main>
      <fieldset disabled={busy}>
        <legend className="sr">Household inventory</legend>
        {!house ? (
          <>
            <p className="kicker">Shared kitchens</p>
            <h1>My fridges</h1>
            <div className="cards">
              {houses.map((h) => (
                <button
                  className="fridge"
                  key={h.id}
                  onClick={() => run(() => open(h.id))}
                >
                  {h.name}
                </button>
              ))}
            </div>
            <div className="columns">
              {["Create", "Join"].map((mode) => (
                <form
                  key={mode}
                  className="panel"
                  onSubmit={(e) => {
                    const f = fields(e);
                    run(async () => {
                      const h =
                        mode === "Create"
                          ? await api("households", { name: f.value })
                          : await api("households/join", {
                              inviteCode: f.value,
                            });
                      setHouses((await api("households")).households);
                      await open(h.id);
                    });
                  }}
                >
                  <h2>{mode} a fridge</h2>
                  <label>
                    {mode === "Create" ? "Fridge name" : "Invite code"}
                    <input
                      name="value"
                      required
                      maxLength={100}
                      placeholder={
                        mode === "Create"
                          ? "Apartment 204"
                          : "Enter your roommate’s code"
                      }
                    />
                  </label>
                  <button>{mode} fridge</button>
                </form>
              ))}
            </div>
          </>
        ) : (
          <>
            <button
              className="quiet"
              onClick={() => {
                setHouse(null);
                setMsg("");
              }}
            >
              All fridges
            </button>
            <h1>{house.name}</h1>
            <p>
              Invite code <strong>{house.inviteCode}</strong>
            </p>
            <nav className="fridge-views" aria-label="Fridge views">
              <button aria-pressed={!members} className={members ? "quiet" : ""}
                onClick={() => { setMembers(null); setMsg(""); }}>Inventory</button>
              <button aria-pressed={!!members} className={members ? "" : "quiet"}
                onClick={() => run(async () => {
                  setMembers(await api("households/" + house.id + "/members"));
                })}>Members</button>
            </nav>
            {members ? <Members data={members} /> : <>
            <div className="toolbar">
              <div className="switch">
                {["All items", "Use Soon"].map((v, i) => (
                  <button
                    className={soon === Boolean(i) ? "selected" : "quiet"}
                    key={v}
                    aria-pressed={soon === Boolean(i)}
                    onClick={() => setSoon(Boolean(i))}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <button onClick={() => setAdding(!adding)}>
                {adding ? "Close form" : "+ Add groceries"}
              </button>
            </div>
            {adding && (
              <form
                className="panel"
                onSubmit={(e) => {
                  const f = fields(e);
                  run(async () => {
                    await api("households/" + house.id + "/items", {
                      ...f,
                      quantity: Number(f.quantity),
                      expiresOn: f.expiresOn || null,
                    });
                    setAdding(false);
                    await reload(house.id);
                  });
                }}
              >
                <h2>Add groceries</h2>
                <label>
                  Item name
                  <input name="name" required maxLength={100} />
                </label>
                <div className="columns">
                  <label>
                    Quantity
                    <input
                      name="quantity"
                      type="number"
                      step=".01"
                      min=".01"
                      defaultValue="1"
                      required
                    />
                  </label>
                  <label>
                    Unit
                    <select name="unit">
                      {[
                        "each",
                        "carton",
                        "lb",
                        "oz",
                        "cup",
                        "g",
                        "kg",
                        "mL",
                        "L",
                      ].map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Expiration date (optional)
                  <input type="date" name="expiresOn" />
                </label>
                <button>Add item</button>
              </form>
            )}
            <div className="toolbar">
              <input
                aria-label="Search inventory"
                placeholder="Search groceries"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <button
                className="quiet"
                onClick={() => run(() => reload(house.id))}
              >
                Refresh
              </button>
            </div>
            {!visible.length && (
              <p className="empty">
                {q
                  ? "No matching groceries."
                  : soon
                    ? "Nothing due in the next three days or overdue."
                    : "Your fridge is empty. Add your first grocery."}
              </p>
            )}
            {visible.map((i) => (
              <article
              key={i.id}
              className={i.expiresOn && i.expiresOn <= localDate(3) ? "urgent" : undefined}>
                <div>
                  <h2>{i.name}</h2>
                  <span>
                    {i.quantity} {i.unit} · {dateLabel(i.expiresOn)}
                  </span>
                </div>
                {using !== i.id ? (
                  <button className="quiet" onClick={() => setUsing(i.id)}>
                    Record usage
                  </button>
                ) : (
                  <form
                    className="use"
                    onSubmit={(e) => {
                      const btn = (e.nativeEvent as SubmitEvent)
                        .submitter as HTMLButtonElement;
                      const f = fields(e);
                      run(async () => {
                        try {
                          await api(
                            "items/" + i.id + "/use",
                            btn.value === "all"
                              ? { useAll: true }
                              : { amount: Number(f.amount) },
                          );
                          setUsing("");
                        } finally {
                          await reload(house.id);
                        }
                      });
                    }}
                  >
                    <label>
                      Amount ({i.unit})
                      <input
                        type="number"
                        name="amount"
                        min=".01"
                        step=".01"
                        max={i.quantity}
                        defaultValue={Math.min(1, i.quantity)}
                        required
                      />
                    </label>
                    <button>Use</button>
                    <button value="all" formNoValidate className="quiet">
                      Use all
                    </button>
                    <button
                      type="button"
                      className="quiet"
                      onClick={() => setUsing("")}
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </article>
            ))}
            </>}
          </>
        )}
      </fieldset>
      {msg && (
        <p className="notice" role="alert">
          {msg}
        </p>
      )}
    </main>
  );
}
