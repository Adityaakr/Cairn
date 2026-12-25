"use client";

import { useState } from "react";
import { Cut, Tick } from "../icons";

export type Cell = boolean | string;
export interface Row {
  what: string;
  cells: [Cell, Cell, Cell];
}

function Value({ v }: { v: Cell }) {
  const yes = v === true || v === "Partial";
  return (
    <span className="cmp-v">
      <i className={yes ? "yes" : "no"}>{yes ? <Tick /> : <Cut />}</i>
      {typeof v === "string" ? v : <span className="sr">{v ? "Yes" : "No"}</span>}
    </span>
  );
}

/** Four columns on a wide screen. On a phone, tabs choose which one sits beside the rows. */
export function Compare({ names, rows }: { names: [string, string, string]; rows: Row[] }) {
  const [at, setAt] = useState(0);
  return (
    <div className="cmp-box" data-at={at}>
      <div className="cmp-tabs" role="group" aria-label="Compare with">
        {names.map((n, i) => (
          <button key={n} type="button" aria-pressed={at === i} onClick={() => setAt(i)}>
            {n}
          </button>
        ))}
      </div>
      <table className="cmp">
        <thead>
          <tr>
            <th scope="col" className="dots">
              What you get
            </th>
            {names.map((n) => (
              <th scope="col" key={n} className="dots">
                {n}
              </th>
            ))}
          </tr>
          <tr className="cmp-lines" aria-hidden="true">
            <td />
            <td />
            <td />
            <td />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.what}>
              <th scope="row">{r.what}</th>
              {r.cells.map((c, i) => (
                <td key={names[i]}>
                  <Value v={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
