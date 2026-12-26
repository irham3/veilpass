"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react/MagnifyingGlass";
import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";

import { searchDocs } from "@/lib/docs/search";

/** For browsers without `closedby`: a click on the backdrop lands on the dialog itself, outside its box. */
function closeFromBackdrop(event: MouseEvent<HTMLDialogElement>) {
  const dialog = event.currentTarget;
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
  if (!inside) dialog.close();
}

/** Search over every section of the docs, opened by the button or Ctrl/Cmd+K. */
export function DocsSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const hits = searchDocs(query);

  function show() {
    if (dialog.current!.open) return;
    setOpen(true);
    dialog.current!.showModal();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      show();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function go(href: string) {
    dialog.current!.close();
    router.push(href);
  }

  return (
    <>
      <button type="button" className="find" onClick={show}><MagnifyingGlassIcon weight="bold" aria-hidden="true" />Search docs</button>
      <dialog ref={dialog} className="finder" aria-label="Search the docs" closedby="any" data-lenis-prevent onClick={closeFromBackdrop} onClose={() => { setOpen(false); setQuery(""); }}>
        {open ? (
          <Command shouldFilter={false} label="Search the docs">
            <div className="finder-top">
              <Command.Input autoFocus value={query} onValueChange={setQuery} placeholder="A word or an error code" />
              <button type="button" onClick={() => dialog.current!.close()}>Close</button>
            </div>
            <Command.List>
              {hits.map((hit) => (
                <Command.Item key={hit.href} value={hit.href} onSelect={() => go(hit.href)}><b>{hit.heading}</b><span>{hit.page}</span></Command.Item>
              ))}
            </Command.List>
            {query.trim() && hits.length === 0 ? <p className="finder-none" role="status">Nothing found. Try one word, such as origin or session.</p> : null}
          </Command>
        ) : null}
      </dialog>
    </>
  );
}
