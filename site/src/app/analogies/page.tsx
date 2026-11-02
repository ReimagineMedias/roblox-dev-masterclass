import type { Metadata } from "next";
import { getAnalogies } from "@/lib/content/data";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "The analogy cast",
  description:
    "The arena and the broadcast: the pictures Beacon Yard uses for servers, clients, replication and data, and exactly where each one breaks.",
  path: "/analogies/",
});

const SIDE = { server: "Server", client: "Client", data: "Stored data", shared: "Both sides" } as const;

export default function AnalogiesPage() {
  const cast = getAnalogies();
  return (
    <div className="page analogies-page">
      <header className="page-head">
        <h1>The arena and the broadcast</h1>
        <p className="intro">
          The server is the arena and its referee. Each player watches a broadcast at home and holds a controller. Every picture
          here is introduced, used, then broken on purpose, because knowing where an analogy fails is how you learn the real
          model.
        </p>
      </header>
      <ul className="cast">
        {cast.map((a) => (
          <li key={a.id} id={a.id} className="cast-card" data-side={a.side}>
            <p className={`side-chip side-${a.side}`}>{SIDE[a.side]}</p>
            <h2>{a.concept}</h2>
            <p className="cast-says">{a.says}</p>
            <table className="analogy-map">
              <thead>
                <tr>
                  <th scope="col">In the picture</th>
                  <th scope="col">In Roblox</th>
                </tr>
              </thead>
              <tbody>
                {a.maps.map((m) => (
                  <tr key={m.analogy}>
                    <td>{m.analogy}</td>
                    <td>{m.real}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="cast-break">
              <strong>Where it breaks.</strong> {a.breaksWhen}.
            </p>
            <p className="note">{a.trueModel}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
