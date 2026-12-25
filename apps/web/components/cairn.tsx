import Link from "next/link";
import type { RecordSummary } from "@/lib/types";

const ROCKS = ["#c3c8c0", "#d2d6cf", "#b8beb6", "#dadcd5", "#c9cdc6"];
const SHAPES = [
  "31% 22% 12% 17% / 56% 48% 52% 44%",
  "20% 34% 18% 11% / 48% 58% 42% 52%",
  "26% 18% 14% 24% / 46% 58% 42% 54%",
  "17% 29% 23% 13% / 56% 50% 50% 44%",
  "33% 25% 19% 22% / 58% 54% 46% 42%",
];
const TILTS = [0, -0.7, 0.8, -0.5, 1.1];
const SHIFTS = [0, 10, -14, 8, -6];

const size = (r: RecordSummary) => (r.change ? r.change.additions + r.change.deletions : 0);

/** A stack of real records. The bigger the change, the wider the stone. */
export function Cairn({ records }: { records: RecordSummary[] }) {
  const stones = records.slice(0, 5).sort((a, b) => size(a) - size(b));
  if (!stones.length) {
    return (
      <div className="cairn">
        <div className="stone ghost" style={{ "--w": "88%", "--x": "0px", "--t": "0deg", "--i": 0, "--shape": SHAPES[0] } as React.CSSProperties}>
          <div>
            <b>The first stone is yours</b>
            <small>cairn share</small>
          </div>
        </div>
      </div>
    );
  }
  const least = Math.log1p(size(stones[0]!));
  const range = Math.log1p(size(stones.at(-1)!)) - least;
  return (
    <figure>
      <ol className="cairn" aria-label="Verified records, smallest change at the top">
        {stones.map((r, i) => {
          const fromGround = stones.length - 1 - i;
          // Keep a taper even when two changes are the same size, so the stack stands.
          const grown = range > 0 ? (Math.log1p(size(r)) - least) / range : 1;
          const width = 60 + 40 * (0.55 * (stones.length > 1 ? i / (stones.length - 1) : 1) + 0.45 * grown);
          return (
            <li
              key={r.id}
              className={`stone${i === 0 ? " cap" : ""}`}
              style={
                {
                  "--w": `${width.toFixed(1)}%`,
                  "--x": `${SHIFTS[fromGround % SHIFTS.length]}px`,
                  "--t": `${TILTS[fromGround % TILTS.length]}deg`,
                  "--i": fromGround,
                  "--rock": ROCKS[fromGround % ROCKS.length],
                  "--shape": SHAPES[fromGround % SHAPES.length],
                } as React.CSSProperties
              }
            >
              <Link href={`/records/${r.id}`} title={r.title}>
                <b>{r.title}</b>
                <small>{r.repoName}</small>
              </Link>
            </li>
          );
        })}
      </ol>
      <figcaption className="cairn-note small">
        {stones.length === 1 ? "A real record." : "Each stone is a real record. A bigger change makes a wider stone."}
      </figcaption>
    </figure>
  );
}
