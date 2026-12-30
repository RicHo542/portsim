import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updatePortfolio } from "../api";
import type { Portfolio } from "../types";
import { fmtMoney } from "../format";
import { usePortfolioOutlet } from "./PortfolioLayout";
import ProjectionPanel from "./dashboard/ProjectionPanel";
import { useUnsavedChangesWarning } from "../hooks/useUnsavedChangesWarning";
import { draftEqual, draftFromPortfolio, draftToPayload, type PortfolioDraft } from "./dashboard/draft";

interface SavedNotice {
  text: string;
  revision: number;
}

export default function SavingsTargetPage() {
  const { portfolio, openSettings } = usePortfolioOutlet();
  const queryClient = useQueryClient();
  const baseline = useMemo(() => draftFromPortfolio(portfolio), [portfolio]);
  const [draft, setDraft] = useState<PortfolioDraft>(baseline);
  const [savedNotice, setSavedNotice] = useState<SavedNotice | null>(null);

  // Reset the form when switching portfolio or when a new saved revision arrives.
  useEffect(() => {
    setDraft(draftFromPortfolio(portfolio));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portfolio.id, portfolio.revision]);

  const dirty = !draftEqual(draft, baseline);
  const unsavedDialog = useUnsavedChangesWarning(
    dirty,
    "Your unsaved growth assumptions will be lost if you leave this page.",
  );
  const update = (fn: (d: PortfolioDraft) => PortfolioDraft) => setDraft((prev) => fn(prev));

  const updateDerivedCaches = (updated: Portfolio) => {
    queryClient.setQueryData(["portfolio", updated.id], updated);
    void queryClient.invalidateQueries({ queryKey: ["portfolios"] });
    void queryClient.invalidateQueries({ queryKey: ["projection", updated.id] });
    void queryClient.invalidateQueries({ queryKey: ["projection-simulation", updated.id] });
    void queryClient.invalidateQueries({ queryKey: ["holding-overview", updated.id] });
    void queryClient.invalidateQueries({ queryKey: ["compare"] });
    void queryClient.invalidateQueries({ queryKey: ["performance", updated.id] });
    void queryClient.invalidateQueries({ queryKey: ["rebalance-check", updated.id] });
    void queryClient.invalidateQueries({ queryKey: ["simulation", updated.id] });
  };

  const overrideMutation = useMutation({
    // Holdings and target settings are untouched here; save the edited growth overrides with them.
    mutationFn: () => updatePortfolio(portfolio.id, draftToPayload(portfolio, draft)),
    onSuccess: (updated) => {
      updateDerivedCaches(updated);
      setSavedNotice({
        revision: updated.revision,
        text: `Growth assumptions saved as revision ${updated.revision}. The projection has been refreshed.`,
      });
    },
  });

  // "Save what-if to settings" stores the slider contribution and horizon together
  // with the current override draft, so the on-track preview matches saved settings.
  const saveWhatIfMutation = useMutation({
    mutationFn: (args: { monthly: number; years: number }) =>
      updatePortfolio(portfolio.id, {
        ...draftToPayload(portfolio, draft),
        monthlyContribution: args.monthly,
        targetYears: args.years,
      }),
    onSuccess: (updated) => {
      updateDerivedCaches(updated);
      setSavedNotice({
        revision: updated.revision,
        text: `Portfolio settings saved: ${fmtMoney(updated.monthlyContribution, updated.baseCurrency)}/month and ${updated.targetYears}-year horizon (revision ${updated.revision}).`,
      });
    },
  });

  const resetFeedback = () => {
    if (overrideMutation.error) overrideMutation.reset();
    if (saveWhatIfMutation.error) saveWhatIfMutation.reset();
    setSavedNotice(null);
  };

  const error = overrideMutation.error ?? saveWhatIfMutation.error;
  const saveError = error ? (error instanceof Error ? error.message : "Could not save the savings target.") : null;
  const pending = overrideMutation.isPending || saveWhatIfMutation.isPending;

  return (
    <>
      <ProjectionPanel
        portfolio={portfolio}
        draft={draft}
        update={(fn) => {
          resetFeedback();
          update(fn);
        }}
        dirty={dirty}
        onEditSettings={openSettings}
        onSave={() => {
          if (dirty && !pending) overrideMutation.mutate();
        }}
        onRevert={() => {
          setDraft(draftFromPortfolio(portfolio));
          resetFeedback();
        }}
        onSaveWhatIf={(monthly, years) => {
          if (!pending) saveWhatIfMutation.mutate({ monthly, years });
        }}
        savingWhatIf={saveWhatIfMutation.isPending}
        saving={overrideMutation.isPending}
        saveError={saveError}
        savedNotice={savedNotice && savedNotice.revision === portfolio.revision && !dirty ? savedNotice.text : null}
      />
      {unsavedDialog}
    </>
  );
}
