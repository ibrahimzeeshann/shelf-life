type Usage = { id: string; member: string; item: string; quantity: number; unit: string; day: string };
export type MembersData = { monday: string; members: string[]; usage: Usage[] };

function dayLabel(date: string, month: "short" | "long") {
  return new Intl.DateTimeFormat("en-US", {
    weekday: month === "long" ? "long" : "short", month, day: "numeric", timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

export function Members({ data }: { data: MembersData }) {
  return (
    <section className="panel members">
      <h2>Members</h2>
      <ul aria-label="Household members">
        {data.members.map((name, index) => <li key={index}>{name}</li>)}
      </ul>
      <h2 id="weekly-usage">Since {dayLabel(data.monday, "long")}</h2>
      {data.usage.length ? (
        <div className="usage-scroll">
          <table aria-labelledby="weekly-usage">
            <thead><tr><th scope="col">Member</th><th scope="col">What they took</th><th scope="col">When</th></tr></thead>
            <tbody>{data.usage.map(row => (
              <tr key={row.id}>
                <td>{row.member}</td>
                <td>{row.item} · {row.quantity}{row.unit === "each" ? "" : " " + row.unit}</td>
                <td><time dateTime={row.day}>{dayLabel(row.day, "short")}</time></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p>No items taken this week.</p>}
    </section>
  );
}
