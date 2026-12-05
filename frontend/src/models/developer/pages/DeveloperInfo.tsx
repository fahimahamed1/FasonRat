import { Card, CardContent } from '@/components/ui/card';
import { PROJECT_CONFIG } from '@/config/version';
import { Code2, ExternalLink, Send } from 'lucide-react';

export default function DeveloperInfoPage() {
  const { developer, repoUrl, license } = PROJECT_CONFIG;

  return (
    <div className="mx-auto max-w-2xl space-y-6 animate-in">
      {}
      <div className="space-y-1">
        <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
            <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
            <Code2 className="relative h-4.5 w-4.5 text-primary" />
          </div>
          Developer Info
        </h1>
        <p className="text-sm text-muted-foreground">About the developer behind this project.</p>
      </div>

      {}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            <div className="relative h-16 w-16 shrink-0">
              <div className="absolute inset-0 rounded-2xl bg-primary/20 blur-md" aria-hidden="true" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-hairline bg-card text-2xl font-bold text-primary">
                {developer.name.charAt(0)}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold">{developer.name}</p>
              <p className="text-sm text-muted-foreground">{developer.role}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{developer.bio}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {}
      {developer.socials && developer.socials.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Connect</p>
          <div className="grid grid-cols-1 gap-2">
            {developer.socials.map((social) => (
              <Card key={social.url} variant="interactive">
                <a href={social.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10">
                    <Send className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{social.label}</p>
                    <p className="truncate text-xs text-muted-foreground">{social.url.replace('https://', '')}</p>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </a>
              </Card>
            ))}
          </div>
        </div>
      )}

      {}
      <Card variant="interactive">
        <a href={repoUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10">
            <Code2 className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Repository</p>
            <p className="truncate text-xs text-muted-foreground">{repoUrl.replace('https://', '')}</p>
          </div>
          <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </a>
      </Card>

      {}
      <Card variant="inset">
        <CardContent className="flex items-center justify-between p-3">
          <span className="text-xs text-muted-foreground">License</span>
          <span className="text-sm font-medium">{license}</span>
        </CardContent>
      </Card>
    </div>
  );
}
