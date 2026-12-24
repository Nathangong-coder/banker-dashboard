/** OpenAI's check that this site is ours (ChatGPT plugin submission): the token they show, as plain text. */
export const dynamic = "force-dynamic";
export function GET() {
  const token = process.env.OPENAI_APPS_CHALLENGE?.trim();
  if (!token) return new Response("Not set", { status: 404 });
  return new Response(token, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
