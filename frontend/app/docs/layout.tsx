import { DocsSidebar } from "@/components/docs/docs-sidebar";
import { SmoothScroll } from "@/components/motion/smooth-scroll";

export default function DocsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="docs on-light">
      <SmoothScroll />
      <DocsSidebar />
      <main className="min-w-0">{children}</main>
    </div>
  );
}
