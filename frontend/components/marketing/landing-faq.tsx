"use client";

import { PlusIcon } from "@phosphor-icons/react/Plus";
import { useState } from "react";

import { landingFaqItems } from "@/lib/seo";
import { cn } from "@/lib/utils";

export function LandingFaq() {
  const [open, setOpen] = useState(0);

  return (
    <div className="border-t border-paper-50/8">
      {landingFaqItems.map((item, index) => {
        const expanded = open === index;
        const panelId = `faq-panel-${index}`;

        return (
          <div key={item.question} className="border-b border-paper-50/8">
            <h3>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => setOpen(expanded ? -1 : index)}
                className="flex min-h-17 w-full items-center justify-between gap-6 py-4 text-left text-lg font-medium leading-[1.625rem] text-paper-50 transition-colors duration-150 ease-veil hover:text-paper-100"
              >
                {item.question}
                <PlusIcon
                  aria-hidden="true"
                  size={18}
                  className={cn("shrink-0 text-ink-400 transition-transform duration-300 ease-veil", expanded && "rotate-45")}
                />
              </button>
            </h3>
            <div
              id={panelId}
              inert={!expanded}
              className={cn(
                "grid transition-[grid-template-rows] duration-300 ease-veil",
                expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
              )}
            >
              <div className="overflow-hidden">
                <p className="pb-6 pr-12 text-base leading-[1.625rem] text-paper-200">{item.answer}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
