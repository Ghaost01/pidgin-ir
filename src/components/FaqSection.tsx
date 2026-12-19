import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type TranslateFn = (
  key: string,
  params?: Record<string, string | number>,
) => string;

interface FaqSectionProps {
  t: TranslateFn;
  defaultOpen?: boolean;
}

const FAQ_KEYS = [
  { q: "faq.dataPrivacyQ", a: "faq.dataPrivacyA" },
  { q: "faq.freeToolQ", a: "faq.freeToolA" },
  { q: "faq.libraryFutureQ", a: "faq.libraryFutureA" },
  { q: "faq.licenseQ", a: "faq.licenseA" },
  { q: "faq.irHowItWorksQ", a: "faq.irHowItWorksA" },
] as const;

export function FaqSection({ t, defaultOpen = false }: FaqSectionProps) {
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);

  return (
    <section aria-labelledby="faq-heading">
      <Card className="border-0 bg-muted/20 shadow-none">
        <CardHeader className="py-3.5">
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls="faq-section-panel"
            onClick={() => setIsOpen((prev) => !prev)}
            className="flex w-full items-center gap-2.5 text-left"
          >
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                isOpen && "rotate-180",
              )}
            />
            <CardTitle id="faq-heading" className="text-base">
              {t("faq.title")}
            </CardTitle>
          </button>
        </CardHeader>

        {isOpen && (
          <CardContent id="faq-section-panel" className="space-y-2 pt-1">
            {FAQ_KEYS.map((item) => (
              <details
                key={item.q}
                className="group rounded-lg bg-background/70 transition-colors open:bg-background/90"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <span>{t(item.q)}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <div className="px-4 pb-3.5 text-xs leading-relaxed text-muted-foreground">
                  {t(item.a)}
                </div>
              </details>
            ))}
          </CardContent>
        )}
      </Card>
    </section>
  );
}
