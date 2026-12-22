import { Mark } from "@/components/ticket/paper";

export default function Loading() {
  return (
    <main className="waiting" aria-busy="true">
      <p className="sr-only" role="status">Loading</p>
      <Mark />
    </main>
  );
}
