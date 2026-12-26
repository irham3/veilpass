import { Journey } from "@/components/ticket/journey";

/** How it works, as the header links to it. */
export function Apps() {
  return (
    <section className="apps on-light" id="apps" aria-labelledby="apps-title">
      <h2 id="apps-title" data-reveal="title">One wallet check, <br />a different ticket for every app</h2>
      <Journey />
    </section>
  );
}
