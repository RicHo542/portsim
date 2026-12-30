import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Stack } from "@mui/material";
import { duplicatePortfolio, updatePortfolio } from "../api";
import { usePortfolioOutlet } from "./PortfolioLayout";
import AllocationEditor from "./dashboard/AllocationEditor";
import LiveExposurePreview from "./dashboard/LiveExposurePreview";
import { useUnsavedChangesWarning } from "../hooks/useUnsavedChangesWarning";
import { draftEqual, draftErrors, draftFromPortfolio, draftToPayload, type PortfolioDraft } from "./dashboard/draft";

export default function DashboardPage() {
  const { portfolio } = usePortfolioOutlet();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const baselineFromSaved = useMemo(() => draftFromPortfolio(portfolio), [portfolio]);
  const [draft, setDraft] = useState<PortfolioDraft>(baselineFromSaved);
  const [savedRevision, setSavedRevision] = useState<number | null>(null);

  // Reset the editor only when the saved revision changes.
  useEffect(() => {
    setDraft(draftFromPortfolio(portfolio));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portfolio.id, portfolio.revision]);

  const dirty = !draftEqual(draft, baselineFromSaved);
  const errors = draftErrors(draft);
  const unsavedDialog = useUnsavedChangesWarning(
    dirty,
    "Your unsaved allocation changes will be lost if you leave this page.",
  );

  const update = (fn: (d: PortfolioDraft) => PortfolioDraft) => setDraft((prev) => fn(prev));

  const saveMutation = useMutation({
    mutationFn: () => updatePortfolio(portfolio.id, draftToPayload(portfolio, draft)),
    onSuccess: (updated) => {
      queryClient.setQueryData(["portfolio", updated.id], updated);
      setSavedRevision(updated.revision);
      // Everything derived from the saved portfolio becomes stale.
      void queryClient.invalidateQueries({ queryKey: ["portfolios"] });
      void queryClient.invalidateQueries({ queryKey: ["performance", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["exposure", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["projection", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["policy", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["rebalance-check", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["simulation", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["compare"] });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: () => duplicatePortfolio(portfolio.id),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["portfolios"] });
      navigate(`/portfolios/${created.id}`);
    },
  });

  const saveError = saveMutation.error
    ? saveMutation.error instanceof Error
      ? saveMutation.error.message
      : "Could not save the portfolio."
    : duplicateMutation.error
      ? duplicateMutation.error instanceof Error
        ? duplicateMutation.error.message
        : "Could not duplicate the portfolio."
      : null;

  const handleSave = () => {
    if (errors.length > 0 || !dirty || saveMutation.isPending) return;
    saveMutation.mutate();
  };

  const handleRevert = () => {
    setDraft(draftFromPortfolio(portfolio));
    saveMutation.reset();
    duplicateMutation.reset();
  };

  return (
    <Stack spacing={3}>
      <AllocationEditor
        portfolioId={portfolio.id}
        draft={draft}
        dirty={dirty}
        preview={<LiveExposurePreview portfolioId={portfolio.id} holdings={draft.holdings} dirty={dirty} />}
        update={update}
        onSave={handleSave}
        onRevert={handleRevert}
        onDuplicate={() => duplicateMutation.mutate()}
        saving={saveMutation.isPending}
        duplicating={duplicateMutation.isPending}
        saveError={saveError}
        savedNotice={savedRevision && !dirty ? `Saved as revision ${savedRevision}. Charts and analysis are refreshed.` : null}
      />
      {unsavedDialog}
    </Stack>
  );
}
