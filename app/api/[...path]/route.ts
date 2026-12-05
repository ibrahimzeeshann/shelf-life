import { connect } from "@/lib/db";

type Context = { params: Promise<{ path: string[] }> };
const fail = (error: string, status: number) =>
  Response.json({ error }, { status });
const itemFields = "id,name,quantity,unit,expiresOn:expires_on";
const isText = (v: unknown, max: number) =>
  typeof v === "string" && !!v.trim() && v.trim().length <= max;
const isAmount = (v: unknown) =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  v > 0 &&
  v < 100000000 &&
  Math.abs(v * 100 - Math.round(v * 100)) < 0.000001;
const isUUID = (v: string) =>
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
async function route(req: Request, ctx: Context) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return fail("Sign in first.", 401);
  try {
    const db = connect(token);
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser(token);
    if (authError || !user) return fail("Your session has expired.", 401);
    const path = (await ctx.params).path;
    const [resource, id, action] = path;
    const post = req.method === "POST";
    let body = {};
    if (post) {
      try {
        body = await req.json();
      } catch {
        return fail("Expected a JSON object.", 400);
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        return fail("Expected a JSON object.", 400);
    }
    const b = body as Record<string, unknown>;
    if (resource === "households" && path.length === 1 && !post) {
      const { data } = await db
        .from("households")
        .select("id,name")
        .order("name")
        .throwOnError();
      return Response.json({ households: data });
    }
    if (
      resource === "households" &&
      post &&
      (path.length === 1 || (path.length === 2 && id === "join"))
    ) {
      const join = id === "join";
      if (!isText(join ? b.inviteCode : b.name, 100))
        return fail("Enter a fridge name or invite code.", 400);
      const { data: fridge } = join
        ? await db.rpc("join_fridge", { code: b.inviteCode }).throwOnError()
        : await db.rpc("create_fridge", { fridge_name: b.name }).throwOnError();
      const { data } = await db
        .from("households")
        .select(join ? "id,name" : "id,name,inviteCode:invite_code")
        .eq("id", fridge)
        .single()
        .throwOnError();
      return Response.json(data, { status: join ? 200 : 201 });
    }
    if (!post && resource === "households" && path.length === 3 && isUUID(id) && action === "members") {
      const { data } = await db.rpc("fridge_members", { fridge: id }).throwOnError();
      return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (
      resource === "households" &&
      isUUID(id) &&
      (path.length === 2 || (path.length === 3 && action === "items"))
    ) {
      const { data: house } = await db
        .from("households")
        .select("id,name,inviteCode:invite_code")
        .eq("id", id)
        .maybeSingle()
        .throwOnError();
      if (!house) return fail("Fridge unavailable to this account.", 403);
      if (!post && !action) return Response.json(house);
      if (!post) {
        const { data } = await db
          .from("items")
          .select(itemFields)
          .eq("household_id", id)
          .gt("quantity", 0)
          .order("name")
          .throwOnError();
        return Response.json({ items: data });
      }
      if (action === "items") {
        if (
          !isText(b.name, 100) ||
          !isText(b.unit, 24) ||
          !isAmount(b.quantity)
        )
          return fail(
            "Check item name, unit and quantity (up to two decimal places).",
            400,
          );
        if (
          b.expiresOn != null &&
          (typeof b.expiresOn !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(b.expiresOn))
        )
          return fail("Use YYYY-MM-DD.", 400);
        const { data } = await db
          .from("items")
          .insert({
            household_id: id,
            name: String(b.name).trim(),
            unit: String(b.unit).trim(),
            quantity: b.quantity,
            expires_on: b.expiresOn ?? null,
            added_by: user.id,
          })
          .select(itemFields)
          .single()
          .throwOnError();
        return Response.json(data, { status: 201 });
      }
    }
    if (
      resource === "items" &&
      path.length === 3 &&
      isUUID(id) &&
      action === "use" &&
      post
    ) {
      if (
        !(b.useAll === true && b.amount === undefined) &&
        !(b.useAll === undefined && isAmount(b.amount))
      )
        return fail("Choose an amount or Use all.", 400);
      const { data } = await db
        .rpc("use_item", {
          item_id: id,
          amount: b.amount ?? null,
          use_all: b.useAll === true,
        })
        .throwOnError();
      return Response.json({ id, quantity: data });
    }
    return fail("Unknown route.", 404);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "P0001")
      return fail("Insufficient quantity. Refresh the inventory.", 409);
    if (code === "P0002") return fail("Item or invite code unavailable.", 404);
    if (code === "42501") return fail("Access denied.", 403);
    if (code?.startsWith("22") || code === "23514")
      return fail("Invalid date or value.", 400);
    return fail("Request failed. Check the database setup and try again.", 500);
  }
}
export { route as GET, route as POST };
