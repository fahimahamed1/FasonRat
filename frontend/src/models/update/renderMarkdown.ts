export function renderMarkdown(md: string): string {
  if (!md) return '';

  const codeBlocks: string[] = [];
  let text = md.replace(/```([\s\S]*?)```/g, (_, code: string) => {
    const escaped = code.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    codeBlocks.push(
      `<pre class="my-1.5 rounded-md border border-hairline bg-muted/40 p-2 overflow-x-auto text-[11px] font-mono leading-relaxed"><code>${escaped}</code></pre>`,
    );
    return `@@CODEBLOCK${codeBlocks.length - 1}@@`;
  });

  text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  text = text
    .replace(/^### (.+)$/gm, '<h3 class="text-xs font-semibold mt-2 mb-1 text-foreground">$1</h3>')
    .replace(/^## (.+)$/gm, '<h2 class="text-sm font-semibold mt-2.5 mb-1 text-foreground">$1</h2>')
    .replace(/^# (.+)$/gm, '<h2 class="text-sm font-semibold mt-2.5 mb-1 text-foreground">$1</h2>');

  text = text.replace(/^---+$/gm, '<hr class="border-hairline my-2" />');

  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-medium text-foreground">$1</strong>');
  text = text.replace(/__([^_]+)__/g, '<strong class="font-medium text-foreground">$1</strong>');

  text = text.replace(/(?<!^)\*([^*\n]+)\*(?!\*)/gm, '<em>$1</em>');

  text = text.replace(
    /`([^`\n]+)`/g,
    '<code class="rounded bg-muted/50 px-1 py-0.5 text-[11px] font-mono text-foreground">$1</code>',
  );

  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, linkText: string, rawUrl: string) => {
    const url = rawUrl.trim();

    const isSafeUrl = /^(https?:\/\/|\/|#)/i.test(url);
    if (!isSafeUrl) {
      const safeText = linkText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return safeText;
    }

    const safeUrl = url.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="text-primary underline underline-offset-2 hover:text-primary/80">${linkText}</a>`;
  });

  text = text.replace(/(?:^(?:-|\*) .+$\n?)+/gm, (match) => {
    const items = match
      .trim()
      .split('\n')
      .map(
        (line) =>
          line.replace(/^(?:-|\*) /, '<li class="ml-4 list-disc text-muted-foreground">').replace(/<\/li>$/, '') +
          '</li>',
      )
      .join('');
    return `<ul class="space-y-0.5 my-1.5">${items}</ul>`;
  });

  text = text.replace(/(?<!>)\n(?!<)/g, '<br />');

  text = text.replace(/@@CODEBLOCK(\d+)@@/g, (_, i: string) => codeBlocks[parseInt(i, 10)]);

  return text;
}
