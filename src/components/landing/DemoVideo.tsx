import { SITE } from "@/lib/site";
import { Mock } from "./mocks";

/**
 * The landing page's demo (owner: "I'll have you integrate a demo video sometime later"). Set `SITE.demoVideo` to a
 * YouTube / Vimeo link or an .mp4 / .webm URL and it plays here; until then, three of the product mocks stand in.
 */
export function embedUrl(url: string): { kind: "iframe" | "video"; src: string } | null {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{6,})/);
  if (yt) return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0` };
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return { kind: "iframe", src: `https://player.vimeo.com/video/${vimeo[1]}?dnt=1` };
  if (/^https?:\/\/.+\.(mp4|webm)(\?.*)?$/i.test(url) || url.startsWith("/")) return { kind: "video", src: url };
  return null;
}

export function DemoVideo() {
  const v = embedUrl(SITE.demoVideo);
  if (v?.kind === "iframe")
    return (
      <div className="aspect-video overflow-hidden rounded-2xl border border-line bg-subtle">
        <iframe src={v.src} title={`${SITE.name} demo`} className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" loading="lazy" />
      </div>
    );
  if (v?.kind === "video")
    return (
      <video src={v.src} controls preload="metadata" className="aspect-video w-full rounded-2xl border border-line bg-subtle">
        <track kind="captions" />
      </video>
    );
  return (
    <div className="rounded-2xl border border-line bg-subtle p-4 sm:p-6">
      <div className="grid gap-4 md:grid-cols-3">
        {(["coverage", "draft", "followups"] as const).map((id) => (
          <div key={id} className="h-64 overflow-hidden rounded-xl bg-panel p-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
            <div className="origin-top scale-[0.9]">
              <Mock id={id} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-[13px] text-muted">A two-minute demo video is on its way. Until then, this is Coverage at a glance, with made-up bankers.</p>
    </div>
  );
}
