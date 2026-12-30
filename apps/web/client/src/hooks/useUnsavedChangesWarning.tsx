import { useEffect } from "react";
import { useBlocker } from "react-router-dom";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";

/**
 * Protects draft edits from accidental navigation. In-app route changes show a
 * confirmation dialog via React Router's blocker; reloads/tab closes use the
 * browser's beforeunload prompt.
 */
export function useUnsavedChangesWarning(dirty: boolean, message = "Your unsaved changes will be lost if you leave this page.") {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const stay = () => {
    if (blocker.state === "blocked") blocker.reset();
  };
  const leave = () => {
    if (blocker.state === "blocked") blocker.proceed();
  };

  return (
    <Dialog open={blocker.state === "blocked"} onClose={stay} maxWidth="xs" fullWidth>
      <DialogTitle>Discard unsaved changes?</DialogTitle>
      <DialogContent>
        <Typography color="text.secondary">{message}</Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={stay}>Stay on page</Button>
        <Button color="error" variant="contained" onClick={leave}>
          Discard &amp; leave
        </Button>
      </DialogActions>
    </Dialog>
  );
}
