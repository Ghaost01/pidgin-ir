import { GitHubMark } from "@/components/GitHubMark";
import { SITE_CONFIG } from "@/config/site";

type TranslateFn = (
  key: string,
  params?: Record<string, string | number>,
) => string;

interface SiteFooterProps {
  t: TranslateFn;
}

export function SiteFooter({ t }: SiteFooterProps) {
  const year = new Date().getFullYear();
  const repoUrl = `https://github.com/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepo}`;
  const profileUrl = `https://github.com/${SITE_CONFIG.githubOwner}`;

  return (
    <footer className="flex flex-col items-center justify-between gap-3 px-1 pt-2 pb-1 text-xs text-muted-foreground sm:flex-row">
      <p>{t("footer.copyright", { year, owner: SITE_CONFIG.githubOwner })}</p>

      <div className="flex items-center gap-4">
        <a
          href={profileUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={t("footer.githubProfile", {
            owner: SITE_CONFIG.githubOwner,
          })}
          className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
        >
          <GitHubMark className="h-3.5 w-3.5" />
          <span>{SITE_CONFIG.githubOwner}</span>
        </a>

        <a
          href={repoUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={t("header.githubRepo")}
          className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
        >
          <span>{SITE_CONFIG.githubRepo}</span>
        </a>
      </div>
    </footer>
  );
}
