import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, Heart, Images, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/pixora/AppShell";
import { CATEGORY_IMAGES } from "@/components/pixora/showcase";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { generateImage, GenerateError } from "@/lib/generate-client";
import { CREDITS_PAUSED, DAILY_FREE_CREDITS, MAX_AVOID_CHARS, MAX_PROMPT_CHARS, moderatePrompt, outputSizeFor } from "@/lib/generation-rules";
import { ASPECT_RATIOS, CATEGORIES, findCategory, findStyle, type AspectRatioId, type CategoryId } from "@/lib/pixora-catalog";
import { aspectFromSize, BUCKET, creditsQuery, downloadImage, setSaved } from "@/lib/pixora-data";
import { cn } from "@/lib/utils";

type StudioSearch = { category?: CategoryId | undefined; style?: string | undefined; from?: string | undefined; use?: "original" | "result" | undefined };
export const Route = createFileRoute("/_authenticated/studio")({
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): StudioSearch => ({
    category: findCategory(typeof s["category"] === "string" ? s["category"] : undefined)?.id,
    style: typeof s["style"] === "string" ? s["style"] : undefined,
  }),
  head: () => ({ meta: [
    { title: "Portrait Generator Studio — Musafa AI" },
    { name: "description", content: "Generate fictional African retro and cultural portraits from styles and text prompts. No photo upload required." },
    { property: "og:title", content: "Portrait Generator Studio — Musafa AI" },
    { property: "og:description", content: "Create new portraits from text, choose an era, and save your results privately." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: Studio,
});
type Result = { generationId: string; resultPath: string; url: string; outputSize: string; ratio: number; saved: boolean; style: string };
function Studio() {
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const credits = useQuery(creditsQuery());
  const [categoryId, setCategoryId] = useState<CategoryId>(search.category ?? "portraits");
  const [styleId, setStyleId] = useState(findStyle(search.category ?? "portraits", search.style)?.style.id ?? findCategory(search.category ?? "portraits")?.styles[0]?.id ?? "vintage-70s");
  const [customPrompt, setCustomPrompt] = useState("");
  const [avoidPrompt, setAvoidPrompt] = useState("");
  const [aspect, setAspect] = useState<AspectRatioId>("1:1");
  const [consent, setConsent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const category = findCategory(categoryId);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);
  useEffect(() => {
    const next = findCategory(search.category ?? "portraits");
    const style = findStyle(next?.id, search.style)?.style ?? next?.styles[0];
    if (next && style) { setCategoryId(next.id); setStyleId(style.id); }
  }, [search.category, search.style]);
  const outOfCredits = !CREDITS_PAUSED && credits.data !== undefined && credits.data.credits < 1;
  const needsPrompt = categoryId === "custom" && !customPrompt.trim();
  const canGenerate = consent && !needsPrompt && !busy && !outOfCredits;
  function chooseCategory(id: CategoryId) {
    const first = findCategory(id)?.styles[0];
    if (!first) return;
    setCategoryId(id); setStyleId(first.id);
  }
  async function generate() {
    if (!canGenerate) return;
    const mod = moderatePrompt(`${customPrompt} ${avoidPrompt}`);
    if (!mod.ok) { setError({ message: mod.reason, retryable: false }); return; }
    setError(null); setBusy(true);
    const resolvedAspect = aspect === "original" ? "1:1" : aspect;
    try {
      const done = await generateImage({ category: categoryId, style: styleId, customPrompt, avoidPrompt, aspectRatio: resolvedAspect, consent });
      queryClient.setQueryData(creditsQuery().queryKey, (old) => ({ plan: old?.plan ?? "free", credits: done.credits }));
      void queryClient.invalidateQueries({ queryKey: ["generations"] });
      const { data, error: urlError } = await supabase.storage.from(BUCKET).createSignedUrl(done.resultPath, 3600);
      if (urlError || !data) throw new GenerateError("Your portrait was saved but couldn't be shown here. Open My Creations to find it.");
      const outputSize = outputSizeFor(resolvedAspect);
      setResult({ generationId: done.generationId, resultPath: done.resultPath, url: data.signedUrl, outputSize, ratio: aspectFromSize(outputSize), saved: false, style: styleId });
    } catch (e) {
      const err = e instanceof GenerateError ? e : new GenerateError("Something went wrong. Please try again.", "error", true);
      setError({ message: err.message, retryable: err.retryable });
      void queryClient.invalidateQueries({ queryKey: ["credits"] });
    } finally { setBusy(false); }
  }
  async function toggleSave() {
    if (!result || saving) return;
    setSaving(true);
    try {
      const next = !result.saved;
      await setSaved(result.generationId, next);
      setResult((r) => r ? { ...r, saved: next } : r);
      toast.success(next ? "Saved to your favourites." : "Removed from favourites.");
      void queryClient.invalidateQueries({ queryKey: ["generations"] });
    } catch { toast.error("Couldn't update save status."); }
    finally { setSaving(false); }
  }
  async function download() {
    if (!result) return;
    try { await downloadImage(result.url, `musafa-${result.style}-${result.generationId.slice(0, 8)}.png`, result.outputSize); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't download this portrait."); }
  }
  if (!category) return null;
  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Portrait Studio</h1><p className="mt-1 text-sm text-muted-foreground">New characters. Iconic eras. Your imagination.</p></div>
        <Button variant="outline" size="sm" asChild><Link to="/creations"><Images /> My Creations</Link></Button>
      </div>
      <div className="grid gap-8 lg:grid-cols-12">
        <section className="lg:col-span-7 xl:col-span-8" aria-label="Portrait preview">
          <div ref={resultRef} />
          <div className="relative flex min-h-[340px] items-center justify-center overflow-hidden rounded-3xl border border-border bg-card shadow-card sm:min-h-[460px]" aria-busy={busy}>
            {busy ? (
              <div role="status" className="px-6 py-20 text-center"><Loader2 className="mx-auto size-8 animate-spin text-primary" /><p className="mt-4 font-semibold">Creating your portrait…</p><div className="mx-auto mt-4 h-1.5 w-48 overflow-hidden rounded-full bg-secondary"><div className="h-full w-full bg-gradient-brand shimmer-bar" /></div></div>
            ) : result ? (
              <div className="w-full" style={{ aspectRatio: String(result.ratio) }}><img src={result.url} alt="Your generated fictional portrait" className="h-full w-full object-cover" /></div>
            ) : (
              <div className="flex flex-col items-center gap-4 p-8 text-center"><div className="flex size-16 items-center justify-center rounded-2xl bg-gradient-brand-soft"><Sparkles className="size-8 text-primary" /></div><h2 className="text-xl font-bold">African Retro Time Machine</h2><p className="max-w-sm text-sm text-muted-foreground">Fictional portraits inspired by African heritage, vintage decades, and future worlds.</p></div>
            )}
          </div>
          {result && !busy ? <div className="mt-4 space-y-3"><div className="grid grid-cols-2 gap-2 sm:grid-cols-3"><Button variant="hero" onClick={download}><Download /> Download</Button><Button variant="glass" onClick={generate} disabled={!canGenerate}><RefreshCw /> Regenerate</Button><Button variant="glass" onClick={toggleSave} disabled={saving} aria-pressed={result.saved}><Heart className={cn(result.saved && "fill-primary text-primary")} /> {result.saved ? "Saved" : "Save"}</Button></div><Button asChild variant="link" className="px-0"><Link to="/creations/$id" params={{ id: result.generationId }}><Images /> View in My Creations</Link></Button></div> : null}
          <p className="mt-4 text-sm text-muted-foreground">Portraits are created from text, not from your face or an uploaded photograph.</p>
        </section>
        <section className="space-y-6 lg:col-span-5 xl:col-span-4" aria-label="Portrait settings">
          <div><h2 className="text-sm font-semibold text-muted-foreground">Eras & Archetypes</h2><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{CATEGORIES.map((c) => <Button key={c.id} variant="outline" disabled={busy} onClick={() => chooseCategory(c.id)} aria-pressed={c.id === categoryId} className={cn("group h-auto flex-col whitespace-normal p-2 text-center", c.id === categoryId && "border-primary bg-accent")}><span className="mb-2 block aspect-square w-full overflow-hidden rounded-lg bg-secondary">{CATEGORY_IMAGES[c.id] ? <img src={CATEGORY_IMAGES[c.id]} alt="" className="h-full w-full object-cover" /> : <Sparkles className="m-auto size-8" />}</span><span className="line-clamp-2 min-h-8 text-xs leading-4">{c.label}</span></Button>)}</div></div>
          <div><h2 className="text-sm font-semibold">Styles in {category.label}</h2><p className="mt-1 text-xs text-muted-foreground">{category.tagline}</p><div className="mt-3 grid gap-2">{category.styles.map((s) => <Button key={s.id} variant="outline" disabled={busy} onClick={() => setStyleId(s.id)} aria-pressed={s.id === styleId} className={cn("h-auto items-start flex-col whitespace-normal p-3 text-left", s.id === styleId && "border-primary bg-accent")}><span className="text-sm font-semibold">{s.label}</span><span className="text-xs font-normal text-muted-foreground">{s.description}</span></Button>)}</div></div>
          <div className="space-y-3"><div><Label htmlFor="custom-prompt">{categoryId === "custom" ? "Describe your vision *" : "Character details (optional)"}</Label><Textarea id="custom-prompt" value={customPrompt} disabled={busy} maxLength={MAX_PROMPT_CHARS} onChange={(e) => setCustomPrompt(e.target.value)} placeholder="A smiling jazz musician in a patterned suit, warm evening light…" className="mt-2 min-h-20" /></div><div><Label htmlFor="avoid-prompt">Things to avoid (optional)</Label><Textarea id="avoid-prompt" value={avoidPrompt} disabled={busy} maxLength={MAX_AVOID_CHARS} onChange={(e) => setAvoidPrompt(e.target.value)} placeholder="Modern buildings, text, bright flash…" className="mt-2 min-h-14" /></div></div>
          <div><h2 className="text-sm font-semibold">Portrait framing</h2><div className="mt-3 grid grid-cols-5 gap-1.5">{ASPECT_RATIOS.map((a) => <Button key={a.id} variant="outline" disabled={busy} onClick={() => setAspect(a.id)} aria-pressed={a.id === aspect} className={cn("h-auto flex-col gap-0 px-1 py-2", a.id === aspect && "border-primary bg-accent")}><span className="text-xs">{a.label}</span><span className="text-[10px] font-normal text-muted-foreground">{a.hint}</span></Button>)}</div><p className="mt-2 text-xs text-muted-foreground">Non-square downloads are centre-cropped from the generated image.</p></div>
          <div className="flex items-start gap-3"><Checkbox id="consent" checked={consent} disabled={busy} onCheckedChange={(v) => setConsent(v === true)} /><Label htmlFor="consent" className="text-xs font-normal leading-relaxed text-muted-foreground">I agree to create respectful AI portraits and not use them to deceive or impersonate anyone.</Label></div>
          {error ? <div role="alert" className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"><AlertTriangle className="size-4 shrink-0 text-destructive" /><div><p>{error.message}</p>{error.retryable && canGenerate ? <Button variant="outline" size="sm" className="mt-2" onClick={generate}><RefreshCw /> Try again</Button> : null}</div></div> : null}
          {outOfCredits ? <p className="text-sm text-muted-foreground">Balances below {DAILY_FREE_CREDITS} are topped up at midnight Botswana time. <Link to="/pricing" className="text-primary underline">Buy more credits</Link>.</p> : null}
          <Button variant="hero" size="xl" className="w-full" disabled={!canGenerate} onClick={generate}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />}{busy ? "Generating…" : result ? "Generate another" : "Generate Portrait"}</Button>
        </section>
      </div>
    </AppShell>
  );
}
