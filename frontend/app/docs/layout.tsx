import { DocsSidebar } from "@/components/docs/docs-sidebar";
import { SmoothScroll } from "@/components/motion/smooth-scroll";

export default function DocsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-[100dvh] bg-ink-950 text-paper-50">
      <SmoothScroll />
      {/* A flex column on small screens: a sticky grid item could not leave its own row. */}
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 pb-16 sm:px-8 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14 lg:pt-10">
        <DocsSidebar />
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
