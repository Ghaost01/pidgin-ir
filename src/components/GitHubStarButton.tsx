import { useEffect, useState } from "react";
import { ExternalLink, Star } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { GitHubMark } from "./GitHubMark";

interface GitHubStarButtonProps {
  owner: string;
  repo: string;
  repoLabel: string;
  starLabel: string;
}

function formatStars(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k`;
  }
  return String(count);
}

function getCacheKey(owner: string, repo: string) {
  return `pidginir:gh-stars:${owner}/${repo}`;
}

function readCachedStars(owner: string, repo: string): number | null {
  if (typeof window === "undefined") return null;
  try {
    const cached = window.sessionStorage?.getItem(getCacheKey(owner, repo));
    if (!cached) return null;
    const parsed = Number(cached);
    return Number.isNaN(parsed) ? null : parsed;
  } catch {
    return null;
  }
}

export function GitHubStarButton({
  owner,
  repo,
  repoLabel,
  starLabel,
}: GitHubStarButtonProps) {
  const [stars, setStars] = useState<number | null>(() =>
    readCachedStars(owner, repo),
  );

  useEffect(() => {
    const controller = new AbortController();

    fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { stargazers_count?: number } | null) => {
        if (typeof data?.stargazers_count === "number") {
          setStars(data.stargazers_count);
          try {
            window.sessionStorage?.setItem(
              getCacheKey(owner, repo),
              String(data.stargazers_count),
            );
          } catch {
            // Ignorar errores de almacenamiento
          }
        }
      })
      .catch(() => {
        // Mantener fallback silencioso
      });

    return () => controller.abort();
  }, [owner, repo]);

  const repoUrl = `https://github.com/${owner}/${repo}`;

  return (
    <div className="inline-flex h-9 items-center overflow-hidden rounded-md bg-background/70">
      <a
        href={repoUrl}
        target="_blank"
        rel="noreferrer"
        aria-label={repoLabel}
        title={repoLabel}
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          "h-9 gap-1.5 rounded-none px-2.5 text-xs font-medium",
        )}
      >
        <GitHubMark className="h-4 w-4" />
        <span className="hidden sm:inline">GitHub</span>
        <ExternalLink className="h-3 w-3 opacity-70" />
      </a>

      <Separator orientation="vertical" className="h-4" />

      <a
        href={`${repoUrl}/stargazers`}
        target="_blank"
        rel="noreferrer"
        aria-label={starLabel}
        title={starLabel}
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          "h-9 gap-1 rounded-none px-2.5 text-xs tabular-nums",
        )}
      >
        <Star className="h-3.5 w-3.5 text-amber-400" />
        <span>{stars !== null ? formatStars(stars) : "—"}</span>
      </a>
    </div>
  );
}
